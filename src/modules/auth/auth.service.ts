import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DomainError } from '../../common/errors';
import { Env } from '../../config/env';
import type { PasswordTokenPurpose } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { templates } from '../mail/mail.templates';
import { AccessClaims, StaffPrincipal } from './auth.types';
import { IssuedSession } from './cookies';
import { dummyHash, hashPassword, verifyPassword } from './password';
import { randomToken, sha256 } from './secrets';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const PASSWORD_TOKEN_MINUTES = 60;

const invalidCredentials = () =>
  new DomainError(
    'INVALID_CREDENTIALS',
    'That email and password do not match.',
    HttpStatus.UNAUTHORIZED,
  );
const invalidSession = () =>
  new DomainError(
    'UNAUTHENTICATED',
    'Your session has ended. Please sign in again.',
    HttpStatus.UNAUTHORIZED,
  );
const invalidLink = () =>
  new DomainError(
    'INVALID_TOKEN',
    'This link is invalid or has expired. Ask for a new one.',
    HttpStatus.BAD_REQUEST,
  );

export interface SessionResult {
  staff: StaffPrincipal;
  session: IssuedSession;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlMs: number;
  private readonly webOrigin: string;
  private readonly venueName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    config: ConfigService<Env, true>,
  ) {
    this.accessTtlSeconds = config.get('ACCESS_TOKEN_TTL_SECONDS', { infer: true });
    this.refreshTtlMs = config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * 86_400_000;
    this.webOrigin = config.get('WEB_ORIGIN', { infer: true });
    this.venueName = config.get('VENUE_NAME', { infer: true });
  }

  /**
   * Checks the password, with lockout after repeated failures. An unknown, inactive
   * or not-yet-activated account gets the same answer as a wrong password.
   */
  async login(email: string, password: string): Promise<SessionResult> {
    const user = await this.prisma.staffUser.findUnique({ where: { email } });
    if (!user?.active || !user.passwordHash) {
      await verifyPassword(await dummyHash(), password);
      throw invalidCredentials();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new DomainError(
        'ACCOUNT_LOCKED',
        `Too many failed sign-ins. Try again in ${LOCKOUT_MINUTES} minutes or reset your password.`,
        HttpStatus.LOCKED,
        { lockedUntil: user.lockedUntil.toISOString() },
      );
    }

    if (!(await verifyPassword(user.passwordHash, password))) {
      // One atomic statement, so concurrent failures are all counted.
      await this.prisma.$executeRaw`
        UPDATE staff_user SET
          failed_login_count = CASE WHEN failed_login_count + 1 >= ${MAX_FAILED_LOGINS}
            THEN 0 ELSE failed_login_count + 1 END,
          locked_until = CASE WHEN failed_login_count + 1 >= ${MAX_FAILED_LOGINS}
            THEN now() + make_interval(mins => ${LOCKOUT_MINUTES}) ELSE locked_until END
        WHERE id = ${user.id}::uuid`;
      throw invalidCredentials();
    }

    await this.prisma.staffUser.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    const staff = { id: user.id, email: user.email, name: user.name, role: user.role };
    const familyId = crypto.randomUUID();
    return { staff, session: await this.issueSession(staff, familyId) };
  }

  /**
   * Rotates a refresh token. Presenting a token that was already rotated or revoked
   * means it was copied: the whole family is revoked and everyone must sign in again.
   */
  async refresh(refreshToken: string | undefined): Promise<SessionResult> {
    if (!refreshToken) throw invalidSession();
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { staffUser: true },
    });
    if (!stored) throw invalidSession();

    if (stored.revokedAt || stored.replacedById) {
      await this.revokeFamily(stored.familyId);
      this.logger.warn({ staffUserId: stored.staffUserId }, 'Refresh token reuse detected');
      throw invalidSession();
    }
    const user = stored.staffUser;
    if (stored.expiresAt <= new Date() || !user.active) throw invalidSession();

    const staff = { id: user.id, email: user.email, name: user.name, role: user.role };
    const next = randomToken();
    const won = await this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          staffUserId: user.id,
          familyId: stored.familyId,
          tokenHash: sha256(next),
          expiresAt: new Date(Date.now() + this.refreshTtlMs),
        },
      });
      // Conditional: of two concurrent refreshes with the same token, only one wins.
      const { count } = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null, replacedById: null },
        data: { revokedAt: new Date(), replacedById: created.id },
      });
      if (count === 0) await tx.refreshToken.delete({ where: { id: created.id } });
      return count === 1;
    });
    if (!won) {
      await this.revokeFamily(stored.familyId);
      throw invalidSession();
    }
    return { staff, session: this.sessionFor(staff, next) };
  }

  /** Ends the sign-in this refresh token belongs to. Unknown tokens are ignored. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      select: { familyId: true },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  /** Always answers the same way, so it cannot be used to discover staff emails. */
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.staffUser.findUnique({ where: { email } });
    if (!user?.active) return;
    // A pending invite (no password yet) gets a fresh invite instead of a reset.
    const purpose: PasswordTokenPurpose = user.passwordHash ? 'RESET' : 'SET';
    // Not awaited: sending time must not reveal whether the account exists.
    void this.sendPasswordLink(user, purpose).catch((err: unknown) =>
      this.logger.error({ err }, 'Password email failed'),
    );
  }

  /** Creates a single-use link token (invite or reset) and emails it. */
  async sendPasswordLink(
    user: { id: string; email: string; name: string },
    purpose: PasswordTokenPurpose,
  ): Promise<void> {
    const token = randomToken();
    await this.prisma.$transaction([
      // Only the newest link of each kind works.
      this.prisma.passwordToken.deleteMany({
        where: { staffUserId: user.id, purpose, usedAt: null },
      }),
      this.prisma.passwordToken.create({
        data: {
          staffUserId: user.id,
          purpose,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + PASSWORD_TOKEN_MINUTES * 60_000),
        },
      }),
    ]);
    const data = {
      venueName: this.venueName,
      name: user.name,
      link: `${this.webOrigin}/admin/password?token=${encodeURIComponent(token)}`,
      expiresMinutes: PASSWORD_TOKEN_MINUTES,
    };
    await this.mail.send(
      user.email,
      purpose === 'SET' ? templates.staffInvite(data) : templates.passwordReset(data),
    );
  }

  /** Uses an invite or reset link: sets the password, clears lockout, ends every session. */
  async setPasswordWithToken(token: string, password: string): Promise<void> {
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const stored = await tx.passwordToken.findUnique({
        where: { tokenHash: sha256(token) },
        include: { staffUser: { select: { active: true } } },
      });
      if (!stored || stored.usedAt || stored.expiresAt <= new Date() || !stored.staffUser.active) {
        throw invalidLink();
      }
      const { count } = await tx.passwordToken.updateMany({
        where: { id: stored.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (count === 0) throw invalidLink();
      await tx.staffUser.update({
        where: { id: stored.staffUserId },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null },
      });
      await tx.refreshToken.updateMany({
        where: { staffUserId: stored.staffUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  async revokeAllForUser(staffUserId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { staffUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueSession(staff: StaffPrincipal, familyId: string): Promise<IssuedSession> {
    const refreshToken = randomToken();
    await this.prisma.refreshToken.create({
      data: {
        staffUserId: staff.id,
        familyId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
      },
    });
    return this.sessionFor(staff, refreshToken);
  }

  private sessionFor(staff: StaffPrincipal, refreshToken: string): IssuedSession {
    const claims: AccessClaims = { sub: staff.id, role: staff.role };
    return {
      accessToken: this.jwt.sign(claims),
      accessMaxAgeMs: this.accessTtlSeconds * 1000,
      refreshToken,
      refreshMaxAgeMs: this.refreshTtlMs,
      csrfToken: randomToken(),
    };
  }
}

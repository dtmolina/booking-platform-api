import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DomainError } from '../../common/errors';
import { Env } from '../../config/env';
import type { StaffRole } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessClaims, ROLES_KEY, StaffRequest } from './auth.types';
import { CSRF_COOKIE, CSRF_HEADER, cookieNames, readCookie } from './cookies';
import { safeEqual } from './secrets';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** 401 when a request carries no valid staff session. */
export const unauthenticated = () =>
  new DomainError('UNAUTHENTICATED', 'Please sign in to continue.', HttpStatus.UNAUTHORIZED);

/** Throws CSRF_FAILED unless the X-CSRF-Token header matches the vb_csrf cookie. */
export function assertCsrf(req: StaffRequest): void {
  const cookie = readCookie(req.cookies, CSRF_COOKIE);
  const header = req.headers[CSRF_HEADER];
  if (!cookie || typeof header !== 'string' || !safeEqual(cookie, header)) {
    throw new DomainError(
      'CSRF_FAILED',
      'Your session could not be verified. Refresh the page and try again.',
      HttpStatus.FORBIDDEN,
    );
  }
}

/**
 * Verifies the access-token cookie, reloads the staff member (so a deactivated
 * account loses access at once), checks the route's roles and, for writes, CSRF.
 */
@Injectable()
export class StaffAuthGuard implements CanActivate {
  private readonly accessCookie: string;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    config: ConfigService<Env, true>,
  ) {
    this.accessCookie = cookieNames(config.get('COOKIE_SECURE', { infer: true })).access;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StaffRequest>();
    const token = readCookie(req.cookies, this.accessCookie);
    if (!token) throw unauthenticated();

    let claims: AccessClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessClaims & object>(token);
    } catch {
      throw unauthenticated();
    }

    const user = await this.prisma.staffUser.findUnique({
      where: { id: claims.sub },
      select: { id: true, email: true, name: true, role: true, active: true },
    });
    if (!user?.active) throw unauthenticated();

    if (!SAFE_METHODS.has(req.method)) assertCsrf(req);

    const roles = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles?.length && !roles.includes(user.role)) {
      throw new DomainError(
        'FORBIDDEN',
        'Your role does not have access to this action.',
        HttpStatus.FORBIDDEN,
      );
    }

    req.staff = { id: user.id, email: user.email, name: user.name, role: user.role };
    return true;
  }
}

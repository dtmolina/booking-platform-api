import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { Env } from '../../config/env';
import { RenderedMail } from './mail.templates';

export interface SentMail extends RenderedMail {
  to: string;
}

/**
 * Sends transactional email. A failure is logged and swallowed: email must never
 * roll back or fail a booking that has already been saved.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter?: Transporter;
  private readonly from: string;
  /** Messages sent with the memory transport, for tests. */
  readonly outbox: SentMail[] = [];

  constructor(config: ConfigService<Env, true>) {
    this.from = config.get('MAIL_FROM', { infer: true });
    if (config.get('MAIL_TRANSPORT', { infer: true }) === 'smtp') {
      const user = config.get('SMTP_USER', { infer: true });
      this.transporter = createTransport({
        host: config.get('SMTP_HOST', { infer: true }),
        port: config.get('SMTP_PORT', { infer: true }),
        secure: config.get('SMTP_SECURE', { infer: true }),
        auth: user ? { user, pass: config.get('SMTP_PASS', { infer: true }) } : undefined,
      });
    }
  }

  async send(to: string, mail: RenderedMail): Promise<boolean> {
    if (!this.transporter) {
      this.outbox.push({ to, ...mail });
      return true;
    }
    try {
      await this.transporter.sendMail({ from: this.from, to, ...mail });
      return true;
    } catch (err) {
      this.logger.error({ err, subject: mail.subject }, 'Email could not be sent');
      return false;
    }
  }
}

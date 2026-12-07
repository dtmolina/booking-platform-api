/** Escapes text for safe inclusion in HTML email bodies. */
export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

/** Lines of plain text become paragraphs; every value is escaped. */
export function render(subject: string, lines: string[]): RenderedMail {
  const text = lines.join('\n\n');
  const html = [
    '<!doctype html><html><body style="margin:0;padding:24px;background:#F6F3EE;color:#1F1D1A;',
    "font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif;font-size:16px;line-height:1.5\">",
    '<div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #DDD6CA;padding:32px">',
    ...lines.map((l) => `<p style="margin:0 0 16px">${escapeHtml(l).replace(/\n/g, '<br>')}</p>`),
    '</div></body></html>',
  ].join('');
  return { subject, text, html };
}

export interface BookingMailData {
  venueName: string;
  firstName: string;
  reference: string;
  spaceName: string;
  dateLabel: string;
  sessionLabel: string;
  guests: number;
  totalLabel: string;
  depositLabel: string;
  statusUrl: string;
  reason?: string | null;
}

const summary = (d: BookingMailData) =>
  `Reference: ${d.reference}\n${d.spaceName}\n${d.dateLabel} · ${d.sessionLabel} · ${d.guests} guests\nEstimated total: ${d.totalLabel}`;

export const templates = {
  bookingReceived: (d: BookingMailData) =>
    render(`We received your booking request ${d.reference}`, [
      `Thank you, ${d.firstName}. Your date is with our events team.`,
      summary(d),
      'We review availability and your requests within 2 working days. Nothing is charged online; a 25% deposit is invoiced after we confirm.',
      `Check your booking at any time: ${d.statusUrl}`,
      d.venueName,
    ]),
  bookingConfirmed: (d: BookingMailData) =>
    render(`Your booking ${d.reference} is confirmed`, [
      `Good news, ${d.firstName}. Your booking is confirmed.`,
      summary(d),
      `A deposit of ${d.depositLabel} is due within 14 days. We will send payment details separately.`,
      `Check your booking at any time: ${d.statusUrl}`,
      d.venueName,
    ]),
  bookingDeclined: (d: BookingMailData) =>
    render(`About your booking request ${d.reference}`, [
      `Dear ${d.firstName}, we are sorry, but we cannot accept this booking request.`,
      ...(d.reason ? [`Reason: ${d.reason}`] : []),
      summary(d),
      'We would be glad to help you find another date.',
      d.venueName,
    ]),
  bookingCancelled: (d: BookingMailData) =>
    render(`Your booking ${d.reference} has been cancelled`, [
      `Dear ${d.firstName}, this booking is now cancelled.`,
      ...(d.reason ? [`Reason: ${d.reason}`] : []),
      summary(d),
      d.venueName,
    ]),
} as const;

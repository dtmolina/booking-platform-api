import { escapeHtml, templates } from './mail.templates';

const data = {
  venueName: 'Business Name',
  firstName: 'Alex <script>',
  reference: 'EV-7K4M2Q',
  spaceName: 'The Grand Hall',
  dateLabel: 'Sat 12 Jun 2027',
  sessionLabel: 'Full day',
  guests: 120,
  totalLabel: '$5,280.00',
  depositLabel: '$1,320.00',
  statusUrl: 'http://localhost:3000/booking-status?reference=EV-7K4M2Q',
};

describe('mail templates', () => {
  it('escapes user-supplied values in HTML', () => {
    const mail = templates.bookingReceived(data);
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('Alex &lt;script&gt;');
    expect(mail.text).toContain('Alex <script>');
  });

  it('includes the reference, summary and status link', () => {
    const mail = templates.bookingConfirmed(data);
    expect(mail.subject).toBe('Your booking EV-7K4M2Q is confirmed');
    expect(mail.text).toContain('The Grand Hall');
    expect(mail.text).toContain('$1,320.00');
    expect(mail.text).toContain(data.statusUrl);
  });

  it('shows a decline reason only when given', () => {
    expect(templates.bookingDeclined({ ...data, reason: 'Venue closed' }).text).toContain(
      'Reason: Venue closed',
    );
    expect(templates.bookingDeclined(data).text).not.toContain('Reason:');
  });

  it('escapes all five HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

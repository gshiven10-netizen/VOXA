/**
 * Generate and download an RFC 5545 .ics calendar invite for a confirmed booking.
 */
export function downloadBookingIcs(opts: {
  bookingNumber: string;
  title: string;
  description: string;
  scheduledAt: string;
  durationMins: number;
  url?: string;
}): void {
  const start = new Date(opts.scheduledAt);
  const end = new Date(start.getTime() + opts.durationMins * 60_000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VOXA//Consultation//EN',
    'BEGIN:VEVENT',
    `UID:${opts.bookingNumber}@voxa.life`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${escape(opts.title)}`,
    `DESCRIPTION:${escape(opts.description)}`,
    ...(opts.url ? [`URL:${opts.url}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `voxa-${opts.bookingNumber}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(opts: SendEmailOptions): Promise<{ delivered: boolean; mode: 'resend' | 'demo' }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV !== 'test') {
      console.info(`[mailer:demo] To=${opts.to} Subject="${opts.subject}"`);
    }
    return { delivered: false, mode: 'demo' };
  }

  const from = process.env.EMAIL_FROM || 'VOXA <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.warn('[mailer] Resend API error:', res.status, errText);
    return { delivered: false, mode: 'resend' };
  }

  return { delivered: true, mode: 'resend' };
}

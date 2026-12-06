import { Link } from 'react-router-dom';
import { PageHero } from '@/components/layout/PageHero';

const faqs = [
  {
    category: 'Getting started',
    items: [
      { q: 'Do I need to share my real name?', a: 'No. Members are matched under a first name or an anonymous display name. Your email is needed for the account itself but is never shown to listeners or other members.' },
      { q: 'Will I have to fill long forms about my mental health?', a: 'No. Onboarding asks what kind of conversation you are looking for and optional preferences (language, topics, budget). You are never asked for a diagnosis or medical history to access peer support.' },
      { q: 'Is VOXA free?', a: 'Peer support conversations are free. Professional consultations are paid, with the price shown up front before booking — typically ₹800–₹2,500 per session depending on the professional.' },
    ],
  },
  {
    category: 'Calls & sessions',
    items: [
      { q: 'How do calls work technically?', a: 'Calls connect inside the app over the internet using secure WebRTC. You need a working microphone. Your phone number is never shared, and calls are not recorded.' },
      { q: 'What happens if a call drops?', a: 'The app attempts to reconnect automatically and shows connection status. If it cannot recover, the session is marked appropriately in your history and you can start a new call.' },
      { q: 'Can I text instead of talking?', a: 'VOXA is voice-first by design. Text-based features may arrive later, but the core experience is talking.' },
    ],
  },
  {
    category: 'Trust & safety',
    items: [
      { q: 'Who are the peer listeners?', a: 'People who complete VOXA listener onboarding, including guidelines on what listeners can and cannot do. They are empathetic humans — not clinicians — and cannot diagnose or advise on medication.' },
      { q: 'How are therapists verified?', a: 'Professionals submit licence and council registration credentials. Our team reviews and verifies them before the professional can accept any booking. Verification status is shown on every profile.' },
      { q: 'What if someone behaves badly on a call?', a: 'End the call immediately, block the user, and file a report from your session history. Reports are reviewed by humans; serious cases are escalated as safety cases and can result in suspension or removal.' },
    ],
  },
  {
    category: 'Payments',
    items: [
      { q: 'How do I pay for professional sessions?', a: 'Payments happen in-app through our payment provider. Prices are shown before you confirm. You receive a receipt for every payment in your Payments page.' },
      { q: 'What is the cancellation policy?', a: 'You can cancel a booking before the session starts. Refunds are tracked transparently — see the refund status on your payment record. Professionals can also decline or reschedule with notice.' },
      { q: 'Does VOXA store my card details?', a: 'No. Card details are handled entirely by the payment provider. VOXA never sees or stores card numbers or CVV.' },
    ],
  },
  {
    category: 'Privacy',
    items: [
      { q: 'Is VOXA anonymous?', a: 'VOXA offers strong default privacy but not absolute anonymity: we process your account email, technical data, booking records, and safety-related information when needed. See the privacy policy for details.' },
      { q: 'Can I delete my account and data?', a: 'Yes. You can deactivate your account from settings and request full data deletion by contacting support. Some records may be retained where required for safety or legal obligations.' },
    ],
  },
];

export default function FaqPage() {
  return (
    <>
      <PageHero eyebrow="FAQ" title="Questions, answered honestly." />
      <section className="container-voxa section-pad">
        <div className="max-w-3xl space-y-10">
          {faqs.map((group) => (
            <div key={group.category}>
              <h2 className="font-display text-xl text-ink-900">{group.category}</h2>
              <div className="mt-4 space-y-3">
                {group.items.map((f) => (
                  <details key={f.q} className="group rounded-2xl border border-ink-900/8 bg-white px-5 py-4 shadow-soft">
                    <summary className="cursor-pointer list-none font-medium text-ink-900">
                      <span className="flex items-center justify-between gap-4">
                        {f.q}
                        <span className="text-ink-300 transition-transform group-open:rotate-45">+</span>
                      </span>
                    </summary>
                    <p className="mt-3 text-sm leading-relaxed text-ink-500">{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-10 text-sm text-ink-500">
          Still curious? <Link to="/contact" className="font-medium text-teal-700 hover:underline">Contact us</Link> — a human replies.
        </p>
      </section>
    </>
  );
}

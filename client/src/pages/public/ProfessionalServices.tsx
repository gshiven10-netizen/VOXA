import { Link } from 'react-router-dom';
import { BadgeCheck, ShieldCheck, CalendarCheck, Stethoscope, ArrowRight } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';

export default function ProfessionalServicesPage() {
  return (
    <>
      <PageHero
        eyebrow="Professional services"
        title="Licensed therapists, verified before you ever book."
        subtitle="Clinical consultations with verified psychologists — scheduled, structured, and priced transparently in rupees."
      />
      <section className="container-voxa section-pad">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
            <BadgeCheck size={24} className="text-teal-600" aria-hidden />
            <h2 className="mt-3 font-display text-lg text-ink-900">Real verification</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-500">
              Every professional submits licence and council registration details, which our team verifies before
              their profile goes live. Unverified professionals cannot accept bookings — full stop.
            </p>
          </div>
          <div className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
            <CalendarCheck size={24} className="text-teal-600" aria-hidden />
            <h2 className="mt-3 font-display text-lg text-ink-900">Scheduled sessions</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-500">
              Choose a slot that fits your week, typically 45-minute consultations. Reschedule or cancel with clear,
              fair policies — receipts for every payment, refunds tracked end to end.
            </p>
          </div>
          <div className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
            <ShieldCheck size={24} className="text-teal-600" aria-hidden />
            <h2 className="mt-3 font-display text-lg text-ink-900">Clear boundaries</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-500">
              Professionals practise within their qualifications and applicable regulations. VOXA does not claim to
              diagnose, treat, or cure any medical condition on any professional's behalf.
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start gap-6 rounded-2xl bg-ink-900 p-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl text-white">Are you a licensed professional?</h2>
            <p className="mt-2 max-w-lg text-sm text-white/70">
              Join VOXA to reach people actively looking for support. Submit your qualifications, get verified, set
              your schedule and rate — we handle payments and scheduling.
            </p>
          </div>
          <Link to="/register" className="shrink-0 inline-flex h-12 items-center gap-2 rounded-xl bg-teal-600 px-6 font-medium text-white hover:bg-teal-700">
            <Stethoscope size={18} /> Apply as a professional
          </Link>
        </div>

        <div className="mt-12 text-center">
          <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-600">
            Already registered? Browse the professional directory <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </>
  );
}

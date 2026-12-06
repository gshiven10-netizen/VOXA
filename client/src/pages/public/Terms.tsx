import { PageHero, ProseSection, LastUpdated } from '@/components/layout/PageHero';

export default function TermsPage() {
  return (
    <>
      <PageHero eyebrow="Legal" title="Terms of Service" subtitle="The agreement between you and VOXA. Written to be readable." />
      <LastUpdated date="10 October 2026" />
      <ProseSection title="1. What VOXA is">
        <p>
          VOXA is a platform that connects people seeking emotional support with (a) trained peer listeners, (b)
          consent-based community conversation partners, and (c) independent licensed mental-health professionals.
          VOXA itself is not a medical service, does not practise medicine, and does not employ the professionals
          listed on it.
        </p>
      </ProseSection>
      <ProseSection title="2. Eligibility">
        <p>You must be at least 18 years old to use VOXA. By creating an account you confirm you meet this requirement.</p>
      </ProseSection>
      <ProseSection title="3. Peer support is not therapy">
        <p>
          Peer listeners provide empathetic, non-clinical conversation. They do not diagnose conditions, recommend or
          manage medication, or provide psychotherapy. If you need clinical care, use the professional directory.
          Professionals on VOXA practise independently, within their own qualifications and applicable regulations, and
          are responsible for their clinical judgments.
        </p>
      </ProseSection>
      <ProseSection title="4. Not an emergency service">
        <p>
          VOXA is not an emergency service and cannot guarantee that a listener or professional will be available at
          any given moment. If you may be in immediate danger, call 112 (India) or a crisis helpline such as
          Tele-MANAS at 14416 immediately.
        </p>
      </ProseSection>
      <ProseSection title="5. Your conduct">
        <p>
          You agree to follow our <a href="/community-guidelines" className="text-teal-700 hover:underline">community guidelines</a>:
          no harassment, hate speech, sexual misconduct, impersonation, recording of calls without informed consent,
          or use of the platform for any unlawful purpose. Violations can result in suspension or removal.
        </p>
      </ProseSection>
      <ProseSection title="6. Payments, refunds and payouts">
        <p>
          Professional consultations are paid services billed through the platform. Prices are shown before booking.
          Cancellations are handled per the policy shown at booking time. Refunds are processed back to the original
          payment method. Professionals receive payouts for completed sessions net of a platform fee disclosed to them.
          Demo-mode payments in development builds are simulated and never move real money.
        </p>
      </ProseSection>
      <ProseSection title="7. Anonymity and its limits">
        <p>
          We display an anonymous name to other users by default, but VOXA is not an anonymous service: we process
          your account email, technical data, booking and payment records, and safety-related information as described
          in our privacy policy, and may disclose information where required by law or to prevent harm.
        </p>
      </ProseSection>
      <ProseSection title="8. Limitation of liability">
        <p>
          To the maximum extent permitted by law, VOXA is not liable for the content of conversations between users,
          the acts or omissions of peer listeners or professionals, or any indirect or consequential damages. Nothing
          in these terms limits liability that cannot be limited under applicable law.
        </p>
      </ProseSection>
      <ProseSection title="9. Changes and governing law">
        <p>
          We may update these terms; material changes will be notified in-app. These terms are governed by the laws of
          India, with exclusive jurisdiction in the courts of Bengaluru, unless applicable law provides otherwise.
        </p>
        <p className="text-sm text-ink-300">
          This document is a demonstration draft for the VOXA MVP and must be reviewed by qualified legal counsel
          before any commercial launch.
        </p>
      </ProseSection>
    </>
  );
}

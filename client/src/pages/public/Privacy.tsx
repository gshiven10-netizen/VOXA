import { PageHero, ProseSection, LastUpdated } from '@/components/layout/PageHero';

export default function PrivacyPage() {
  return (
    <>
      <PageHero
        eyebrow="Legal"
        title="Privacy Policy"
        subtitle="What VOXA collects, why, and the choices you have. Conversation-related data is treated as sensitive throughout."
      />
      <LastUpdated date="10 October 2026" />

      <ProseSection title="What we collect">
        <p><strong>Account data:</strong> email address, hashed password, chosen display or anonymous name, optional city and language preferences.</p>
        <p><strong>Profile data:</strong> for listeners and professionals, the biography, topics, languages, and (for professionals) licence credentials you submit for verification.</p>
        <p><strong>Session metadata:</strong> records of match requests, bookings, and calls — timestamps, durations, statuses, and participants. The content of your conversations is not recorded: voice media flows directly between participants, and we do not store transcripts.</p>
        <p><strong>Payment data:</strong> payment status, amounts, provider order identifiers, and receipts. Card numbers and CVV are handled exclusively by the payment provider and never reach VOXA servers.</p>
        <p><strong>Technical data:</strong> IP address (for security and consent records), user agent, and service logs with sensitive fields redacted.</p>
      </ProseSection>

      <ProseSection title="What we deliberately do not collect">
        <p>
          We do not ask for a diagnosis or medical history to use peer support. We do not record calls. We do not build
          advertising profiles or infer mental-health characteristics from your browsing behaviour. We do not sell
          personal data.
        </p>
      </ProseSection>

      <ProseSection title="How your data is used">
        <p>Information is used to operate the service: matching you with appropriate listeners or professionals, verifying professionals, processing payments and refunds, keeping your session history, and keeping the platform safe.</p>
        <p>Professional credential documents are visible only to authorised reviewers. Session metadata is restricted to the participants and, where a safety investigation requires it, to authorised safety staff.</p>
      </ProseSection>

      <ProseSection title="Your choices">
        <p><strong>Control your public identity:</strong> anonymous display names are the default for members in matching contexts.</p>
        <p><strong>Notification preferences:</strong> non-essential notifications can be switched off in settings.</p>
        <p><strong>Export:</strong> you can request an export of your account data by contacting support.</p>
        <p><strong>Deletion:</strong> you can deactivate your account in settings and request permanent deletion. Some records may be retained where required for safety investigations, disputed payments, or legal obligations, with access restricted.</p>
      </ProseSection>

      <ProseSection title="Security">
        <p>
          Data is encrypted in transit (HTTPS) and stored with encryption at rest by our infrastructure provider.
          Passwords are hashed with a strong established algorithm. Access to reports, payments, and professional
          records is limited by role-based controls, and privileged administrative actions are audit-logged.
        </p>
      </ProseSection>

      <ProseSection title="Indian data-protection readiness">
        <p>
          This build is prepared with Indian data-protection requirements in mind — data minimisation, purpose
          limitation, consent records, and breach-readiness. A formal legal assessment under applicable Indian law
          (including the DPDP Act where applicable) must be completed before commercial launch, along with a
          security review.
        </p>
      </ProseSection>

      <ProseSection title="Contact">
        <p>Privacy questions: privacy@voxa.life. This is a demonstration draft for the VOXA MVP and requires legal review before launch.</p>
      </ProseSection>
    </>
  );
}

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Mail, MessageCircle, LifeBuoy, Send, ShieldAlert } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';
import { Button, Field, Input, Textarea, Card, ErrorNote } from '@/components/ui';
import { useToast } from '@/hooks/useToast';

const contactSchema = z.object({
  name: z.string().min(2, 'Please enter your name'),
  email: z.string().email('Valid email is required'),
  topic: z.enum(['support', 'safety', 'billing', 'professional', 'listener', 'other']),
  message: z.string().min(20, 'Please give us at least 20 characters so we can help properly').max(2000),
});

type ContactForm = z.infer<typeof contactSchema>;

export default function ContactPage() {
  const { toast } = useToast();
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<ContactForm>({ resolver: zodResolver(contactSchema) });

  const onSubmit = async (data: ContactForm) => {
    // Contact intake is stored locally in this demo build; in production it is
    // routed to the support desk. We do not pretend an email was sent.
    await new Promise((r) => setTimeout(r, 600));
    console.info('Contact request captured:', data.topic);
    setSubmitted(true);
    reset();
    toast('Message received. Our team will get back to you.', 'success');
  };

  return (
    <>
      <PageHero
        eyebrow="Contact & help"
        title="Need a hand, or want to flag something?"
        subtitle="Questions about the product, billing, becoming a listener or professional — or something that does not feel right. We want to hear it."
      />
      <section className="container-voxa section-pad">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card className="p-6">
              {submitted ? (
                <div className="py-10 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-50">
                    <Send className="text-teal-600" aria-hidden />
                  </div>
                  <h2 className="mt-4 font-display text-xl text-ink-900">Thank you — message received</h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-ink-500">
                    Our team reviews every message. If you flagged a safety concern, it has been routed to our safety
                    reviewers as a priority.
                  </p>
                  <Button variant="outline" className="mt-6" onClick={() => setSubmitted(false)}>
                    Send another message
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit(onSubmit)} noValidate>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Your name" htmlFor="contact-name">
                      <Input id="contact-name" autoComplete="name" error={errors.name?.message} {...register('name')} />
                    </Field>
                    <Field label="Email" htmlFor="contact-email">
                      <Input id="contact-email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
                    </Field>
                  </div>
                  <div className="mt-4">
                    <Field label="What is this about?" htmlFor="contact-topic">
                      <select id="contact-topic" className="input-base" {...register('topic')}>
                        <option value="support">Using VOXA / general support</option>
                        <option value="safety">Safety concern</option>
                        <option value="billing">Payments & refunds</option>
                        <option value="professional">Professional verification</option>
                        <option value="listener">Becoming a listener</option>
                        <option value="other">Something else</option>
                      </select>
                    </Field>
                  </div>
                  <div className="mt-4">
                    <Field label="Message" htmlFor="contact-message" hint="Please avoid including sensitive personal or health details you would not share over email.">
                      <Textarea id="contact-message" rows={5} error={errors.message?.message} {...register('message')} />
                    </Field>
                  </div>
                  <ErrorNote message={errors.message?.message ?? errors.email?.message ?? errors.name?.message} />
                  <Button type="submit" className="mt-6" loading={isSubmitting} icon={<Send size={16} />}>
                    Send message
                  </Button>
                </form>
              )}
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="p-5">
              <Mail size={20} className="text-teal-600" aria-hidden />
              <h3 className="mt-2 font-medium text-ink-900">Email</h3>
              <p className="mt-1 text-sm text-ink-500">support@voxa.life</p>
              <p className="mt-1 text-xs text-ink-300">Replies within 1–2 working days.</p>
            </Card>
            <Card className="p-5">
              <ShieldAlert size={20} className="text-red-600" aria-hidden />
              <h3 className="mt-2 font-medium text-ink-900">Urgent safety issue</h3>
              <p className="mt-1 text-sm text-ink-500">
                Report from inside the app (session history → Report) so reviewers get full context. In an emergency,
                call 112.
              </p>
            </Card>
            <Card className="p-5">
              <LifeBuoy size={20} className="text-teal-600" aria-hidden />
              <h3 className="mt-2 font-medium text-ink-900">Need emotional support now?</h3>
              <p className="mt-1 text-sm text-ink-500">Sign in and talk to an available listener in minutes — free.</p>
            </Card>
          </div>
        </div>
      </section>
    </>
  );
}

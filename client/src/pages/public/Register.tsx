import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AudioWaveform, Ear, Stethoscope, User } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button, Field, Input, Textarea, ErrorNote } from '@/components/ui';
import { cn } from '@/lib/utils';

const registerSchema = z
  .object({
    displayName: z.string().min(2, 'Name must be at least 2 characters'),
    email: z.string().email('Valid email is required'),
    password: z.string().min(8, 'Use at least 8 characters'),
    confirmPassword: z.string(),
    role: z.enum(['MEMBER', 'LISTENER', 'THERAPIST']),
    preferredLanguage: z.string(),
    city: z.string().optional(),
    bio: z.string().max(500).optional(),
    listenerTopics: z.string().optional(),
    professionalTitle: z.string().optional(),
    licenseNumber: z.string().optional(),
    consultationFee: z.union([z.number(), z.nan()]).optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((d) => d.role !== 'THERAPIST' || !!d.licenseNumber, {
    message: 'Licence / council registration number is required to apply',
    path: ['licenseNumber'],
  });

type RegisterForm = z.infer<typeof registerSchema>;

const roleOptions = [
  {
    value: 'MEMBER' as const,
    icon: User,
    label: 'I want support',
    desc: 'Talk to listeners or book professionals',
  },
  {
    value: 'LISTENER' as const,
    icon: Ear,
    label: 'I want to listen',
    desc: 'Apply as a trained peer listener',
  },
  {
    value: 'THERAPIST' as const,
    icon: Stethoscope,
    label: 'I am a professional',
    desc: 'Apply as a verified therapist',
  },
];

export default function RegisterPage() {
  const { user, loading, register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  if (!loading && user) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />;
  }

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'MEMBER', preferredLanguage: 'English' },
  });

  const role = watch('role');

  const onSubmit = async (data: RegisterForm) => {
    setServerError(null);
    try {
      const user = await registerUser({
        email: data.email,
        password: data.password,
        displayName: data.displayName,
        role: data.role,
        preferredLanguage: data.preferredLanguage,
        city: data.city,
        bio: data.bio,
        listenerTopics:
          data.role === 'LISTENER'
            ? (data.listenerTopics ?? '').split(',').map((t) => t.trim()).filter(Boolean)
            : undefined,
        professionalTitle: data.role === 'THERAPIST' ? data.professionalTitle || 'Clinical Psychologist' : undefined,
        licenseNumber: data.role === 'THERAPIST' ? data.licenseNumber : undefined,
        consultationFee:
          data.role === 'THERAPIST' && data.consultationFee && !Number.isNaN(data.consultationFee)
            ? data.consultationFee
            : undefined,
      });
      navigate(user.role === 'MEMBER' ? '/onboarding' : '/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof Error && 'details' in err) {
        const details = (err as { details?: { field: string; message: string }[] }).details ?? [];
        for (const d of details) setError(d.field as keyof RegisterForm, { message: d.message });
      }
      setServerError(err instanceof Error ? err.message : 'Could not create your account.');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-start justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-soft">
            <AudioWaveform size={24} aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl text-ink-900">Create your VOXA account</h1>
          <p className="mt-1 text-sm text-ink-500">Takes about a minute. No mental-health questionnaires.</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
          <ErrorNote message={serverError} />

          <fieldset className="mt-2">
            <legend className="label-base">What brings you to VOXA?</legend>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {roleOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setValue('role', opt.value)}
                  aria-pressed={role === opt.value}
                  className={cn(
                    'rounded-xl border p-3 text-left transition-all',
                    role === opt.value
                      ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
                      : 'border-ink-900/12 bg-white hover:border-teal-500/40'
                  )}
                >
                  <opt.icon size={18} className={role === opt.value ? 'text-teal-700' : 'text-ink-300'} aria-hidden />
                  <p className="mt-1.5 text-sm font-medium text-ink-900">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-500">{opt.desc}</p>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Display name" htmlFor="reg-name" hint="Visible to others. First name is fine.">
              <Input id="reg-name" autoComplete="name" error={errors.displayName?.message} {...register('displayName')} />
            </Field>
            <Field label="Email" htmlFor="reg-email">
              <Input id="reg-email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
            </Field>
            <Field label="Password" htmlFor="reg-password">
              <Input id="reg-password" type="password" autoComplete="new-password" error={errors.password?.message} {...register('password')} />
            </Field>
            <Field label="Confirm password" htmlFor="reg-confirm">
              <Input id="reg-confirm" type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
            </Field>
          </div>

          {role === 'LISTENER' && (
            <div className="mt-4 space-y-4 rounded-xl bg-cream-100 p-4">
              <Field label="Topics you can support" htmlFor="reg-topics" hint="Comma separated — e.g. College stress, Loneliness, Heartbreak">
                <Input id="reg-topics" placeholder="College stress, Loneliness" {...register('listenerTopics')} />
              </Field>
              <Field label="A little about you" htmlFor="reg-listener-bio">
                <Textarea id="reg-listener-bio" rows={3} placeholder="Why do you want to listen?" {...register('bio')} />
              </Field>
              <p className="text-xs text-ink-500">
                In this development build your listener profile is approved automatically and appears in member
                discovery right away. In production every application is reviewed by our team first. Listeners are
                not clinicians and cannot diagnose or treat.
              </p>
            </div>
          )}

          {role === 'THERAPIST' && (
            <div className="mt-4 space-y-4 rounded-xl bg-cream-100 p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Professional title" htmlFor="reg-title">
                  <Input id="reg-title" placeholder="Clinical Psychologist" {...register('professionalTitle')} />
                </Field>
                <Field label="Licence / council no." htmlFor="reg-license" hint="Verified by our team before bookings open">
                  <Input id="reg-license" error={errors.licenseNumber?.message} {...register('licenseNumber')} />
                </Field>
              </div>
              <Field label="Session fee (₹, optional for now)" htmlFor="reg-fee">
                <Input id="reg-fee" type="number" min={0} placeholder="1200" {...register('consultationFee', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })} />
              </Field>
              <p className="text-xs text-ink-500">
                Credentials are reviewed before verification. Until verified, you cannot accept bookings — profiles
                never appear as “verified therapist” prematurely.
              </p>
            </div>
          )}

          <Button type="submit" className="mt-6 w-full" loading={isSubmitting}>
            Create account
          </Button>
          <p className="mt-4 text-center text-xs text-ink-500">
            By joining you agree to our{' '}
            <Link to="/terms" className="text-teal-700 hover:underline">Terms</Link>,{' '}
            <Link to="/privacy" className="text-teal-700 hover:underline">Privacy Policy</Link> and{' '}
            <Link to="/community-guidelines" className="text-teal-700 hover:underline">Community Guidelines</Link>.
          </p>
          <p className="mt-3 text-center text-sm">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-teal-700 hover:text-teal-600">Sign in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}

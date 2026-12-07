import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MailCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, Field, Input, ErrorNote } from '@/components/ui';

const forgotSchema = z.object({
  email: z.string().email('Valid email is required'),
});

type ForgotForm = z.infer<typeof forgotSchema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [demoToken, setDemoToken] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotForm>({ resolver: zodResolver(forgotSchema) });

  const onSubmit = async (data: ForgotForm) => {
    setServerError(null);
    try {
      // Always reports success regardless of account existence, so the
      // endpoint cannot be used to enumerate registered emails.
      const res = await api<{ demoResetToken?: string }>('/api/v1/auth/forgot-password', { method: 'POST', body: data });
      setDemoToken(res.demoResetToken ?? null);
      setSent(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        {sent ? (
          <div className="rounded-2xl border border-ink-900/8 bg-white p-8 text-center shadow-soft">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-50">
              <MailCheck className="text-teal-600" aria-hidden />
            </span>
            <h1 className="mt-4 font-display text-2xl text-ink-900">Check your inbox</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-500">
              If an account exists for that email, a reset link is on its way. The link expires in 30 minutes.
            </p>
            {demoToken && (
              <Link
                to={`/reset-password?token=${encodeURIComponent(demoToken)}`}
                className="mt-4 inline-flex rounded-xl bg-teal-50 px-4 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-100"
              >
                Open demo reset link →
              </Link>
            )}
            <Link to="/login" className="mt-6 inline-flex text-sm font-medium text-teal-700 hover:text-teal-600">
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
            <h1 className="font-display text-2xl text-ink-900">Reset your password</h1>
            <p className="mt-1.5 text-sm text-ink-500">Enter your account email and we will send a reset link.</p>
            <ErrorNote message={serverError} />
            <div className="mt-5">
              <Field label="Email" htmlFor="forgot-email">
                <Input id="forgot-email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
              </Field>
            </div>
            <Button type="submit" className="mt-6 w-full" loading={isSubmitting}>
              Send reset link
            </Button>
            <p className="mt-4 text-center text-sm">
              <Link to="/login" className="text-ink-500 hover:text-teal-700">Back to sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

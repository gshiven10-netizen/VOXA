import { Link, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { api } from '@/lib/api';
import { Button, ErrorNote, Field, Input } from '@/components/ui';

const schema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters').max(72),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type FormData = z.infer<typeof schema>;

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setServerError(null);
    if (!token) {
      setServerError('Reset token is missing. Request a new reset link.');
      return;
    }
    try {
      await api('/api/v1/auth/reset-password', {
        method: 'POST',
        body: { token, password: data.password },
      });
      setDone(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not reset password.');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        {done ? (
          <div className="rounded-2xl border border-ink-900/8 bg-white p-8 text-center shadow-soft">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-50">
              <CheckCircle2 className="text-teal-600" aria-hidden />
            </span>
            <h1 className="mt-4 font-display text-2xl text-ink-900">Password updated</h1>
            <p className="mt-2 text-sm text-ink-500">You can now sign in with your new password.</p>
            <Link to="/login">
              <Button className="mt-6 w-full">Go to sign in</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
            <div className="mb-4 flex items-center gap-2">
              <KeyRound size={20} className="text-teal-600" />
              <h1 className="font-display text-2xl text-ink-900">Choose a new password</h1>
            </div>
            {serverError && <ErrorNote message={serverError} />}
            <div className="mt-4 space-y-4">
              <Field label="New password" htmlFor="rp-pass">
                <Input id="rp-pass" type="password" {...register('password')} error={errors.password?.message} />
              </Field>
              <Field label="Confirm password" htmlFor="rp-confirm">
                <Input id="rp-confirm" type="password" {...register('confirmPassword')} error={errors.confirmPassword?.message} />
              </Field>
              <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
                Update password
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

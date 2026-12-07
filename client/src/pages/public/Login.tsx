import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AudioWaveform } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button, Field, Input, ErrorNote } from '@/components/ui';
import { Logo } from '@/components/layout/PublicLayout';

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  if (!loading && user) {
    const dest = (location.state as { from?: string } | null)?.from || (user.role === 'ADMIN' ? '/admin' : '/dashboard');
    return <Navigate to={dest} replace />;
  }

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (data: LoginForm) => {
    setServerError(null);
    try {
      const user = await login(data.email, data.password);
      const from = (location.state as { from?: string } | null)?.from;
      if (from) {
        navigate(from, { replace: true });
      } else if (user.role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not sign in.');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-soft">
            <AudioWaveform size={24} aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl text-ink-900">Welcome back</h1>
          <p className="mt-1 text-sm text-ink-500">Sign in to continue your conversations.</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
          <ErrorNote message={serverError} />
          <div className="mt-2 space-y-4">
            <Field label="Email" htmlFor="login-email">
              <Input id="login-email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
            </Field>
            <Field label="Password" htmlFor="login-password">
              <Input id="login-password" type="password" autoComplete="current-password" placeholder="••••••••" error={errors.password?.message} {...register('password')} />
            </Field>
          </div>
          <Button type="submit" className="mt-6 w-full" loading={isSubmitting}>
            Sign in
          </Button>
          <div className="mt-4 flex items-center justify-between text-sm">
            <Link to="/forgot-password" className="text-ink-500 hover:text-teal-700">
              Forgot password?
            </Link>
            <Link to="/register" className="font-medium text-teal-700 hover:text-teal-600">
              Create account
            </Link>
          </div>
        </form>

        <div className="mt-6 rounded-2xl bg-cream-100 p-4 text-xs leading-relaxed text-ink-500">
          <p className="font-semibold text-ink-700">Demo accounts (seeded)</p>
          <p className="mt-1">
            member@voxa.life · listener.tanvi@voxa.life · therapist.ananya@voxa.life · admin@voxa.life
            <br />
            Password for all: <code className="rounded bg-white px-1 py-0.5">Password@123</code>
          </p>
        </div>
      </div>
    </div>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, SERVER_PROBLEM } from '@/lib/api/errors';
import { email } from '@/lib/forms';
import { useAuthStore } from '@/lib/stores/auth.store';

const schema = z.object({ email, password: z.string().min(1, 'Enter your password') });
type FormValues = z.infer<typeof schema>;

/** The page someone wanted before signing in. Only our own pages: anyone can make a link. */
function wantedPage(): string {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  return /^\/(inbox|numbers|team|settings)([/?]|$)/.test(next) ? next : '/inbox';
}

export default function LoginPage(): JSX.Element {
  const router = useRouter();
  const { setSession, ended } = useAuthStore();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const { errors } = form.formState;

  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: (data) => {
      setSession(data.user, data.tokens);
      router.replace(wantedPage());
    },
  });
  const problem =
    login.error &&
    (apiErrorStatus(login.error) === 401
      ? 'That email or password is not right.'
      : apiErrorMessage(login.error, 'Unibox cannot be reached. Check your internet connection.', SERVER_PROBLEM));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          {ended === 'expired' ? 'You were signed out. Sign in again to continue.' : 'Open your team inbox'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" noValidate onSubmit={form.handleSubmit((v) => login.mutate(v))}>
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...form.register('email')}
          />
          <Field
            id="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...form.register('password')}
          />
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={login.isPending}>
            {login.isPending ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            No account?{' '}
            <Link className="text-primary underline underline-offset-4" href="/signup">
              Create a workspace
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

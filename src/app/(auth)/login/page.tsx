'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi, configApi, type PublicConfig } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, SERVER_PROBLEM } from '@/lib/api/errors';
import { email, rememberedEmail, rememberEmail } from '@/lib/forms';
import { useFocusOnMount } from '@/lib/hooks/use-focus-on-mount';
import { useAuthStore } from '@/lib/stores/auth.store';
import { APP_NAME } from '@/lib/brand';

const schema = z.object({ email, password: z.string().min(1, 'Enter your password') });
type FormValues = z.infer<typeof schema>;

const WHY_HERE = {
  expired: 'You were signed out. Sign in again to continue.',
  'workspace-deleted': 'Your workspace was deleted.',
  'workspace-closed':
    'The owner deleted the workspace you were in. If you had no other one, your account is deleted too.',
  'account-deleted': 'Your account was deleted.',
  'signed-out': null,
};

/** The page someone wanted before signing in. Only our own pages: anyone can make a link. */
function wantedPage(): string {
  const next = new URLSearchParams(window.location.search).get('next') ?? '';
  return /^\/(inbox|numbers|team|settings)([/?#]|$)/.test(next) ? next : '/inbox';
}

export default function LoginPage(): JSX.Element {
  const router = useRouter();
  const { setSession, ended } = useAuthStore();
  const { data: config } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: rememberedEmail() },
  });
  const { errors } = form.formState;

  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: (data) => {
      setSession(data.user, data.tokens);
      router.replace(wantedPage());
    },
  });
  const message = useFocusOnMount<HTMLDivElement>(
    ended === 'workspace-deleted' || ended === 'workspace-closed' || ended === 'account-deleted',
  );
  const problem =
    login.error &&
    (apiErrorStatus(login.error) === 401
      ? 'That email or password is not right.'
      : apiErrorMessage(login.error, `${APP_NAME} cannot be reached. Check your internet connection.`, SERVER_PROBLEM));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription ref={message} tabIndex={-1} className="outline-none">
          {(ended && WHY_HERE[ended]) ?? 'Open your team inbox'}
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
          {/* Shown at once: waiting for the answer would move the button below while people reach for it. */}
          {config?.passwordReset?.enabled !== false && (
            <p className="text-right text-sm">
              <Link
                className="text-primary underline underline-offset-4"
                href="/forgot-password"
                onClick={() => rememberEmail(form.getValues('email'))}
              >
                Forgot password?
              </Link>
            </p>
          )}
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" busy={login.isPending}>
            {login.isPending ? 'Signing in…' : 'Sign in'}
          </Button>
          {/* Empty until the answer is there, but as high as with it, so nothing above moves. */}
          <p className="min-h-5 text-center text-sm text-muted-foreground">{config && <NoAccount config={config} />}</p>
        </form>
      </CardContent>
    </Card>
  );
}

function NoAccount({ config }: { config: PublicConfig }): JSX.Element {
  const { enabled, earlyAccessUrl } = config.publicSignup ?? { enabled: false, earlyAccessUrl: null };
  const link = 'text-primary underline underline-offset-4';
  if (enabled) {
    return (
      <>
        No account?{' '}
        <Link className={link} href="/signup">
          Create a workspace
        </Link>
      </>
    );
  }
  if (!earlyAccessUrl) return <>New accounts are by invitation for now.</>;
  return (
    <>
      No account?{' '}
      <a className={link} href={earlyAccessUrl}>
        Ask for early access
      </a>
    </>
  );
}

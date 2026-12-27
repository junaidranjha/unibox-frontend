'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi, configApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem, SERVER_PROBLEM } from '@/lib/api/errors';
import { email, newPassword, required } from '@/lib/forms';
import { useFocusOnMount } from '@/lib/hooks/use-focus-on-mount';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { useAuthStore } from '@/lib/stores/auth.store';
import { APP_NAME } from '@/lib/brand';

const schema = z.object({
  name: required('Enter your name'),
  organizationName: required('Give your workspace a name, such as your company'),
  email,
  password: newPassword,
});
type FormValues = z.infer<typeof schema>;

export default function SignupPage(): JSX.Element {
  // Somebody who signs in or out in another tab clears what this page waits for. Drawing it again asks again.
  useAuthStore((s) => s.user?.id);
  const config = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  // What was wrong before "Try again". The card stays while it asks again, and so does the keyboard's place.
  const [before, setBefore] = useState('');
  if (config.isPending && !before) return <p className="soft text-center text-sm">One moment…</p>;
  if (!config.data) {
    const problem = config.error ? loadProblem(config.error) : before;
    const tryAgain = (): void => {
      setBefore(problem);
      void config.refetch();
    };
    return (
      <Card>
        <CardHeader>
          <CardTitle>This page did not load</CardTitle>
          <CardDescription role="alert">{problem}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="lg" className="w-full" busy={config.isFetching} onClick={tryAgain}>
            {config.isFetching ? 'Trying again…' : 'Try again'}
          </Button>
        </CardContent>
      </Card>
    );
  }
  const { enabled, earlyAccessUrl } = config.data.publicSignup ?? { enabled: false, earlyAccessUrl: null };
  return enabled ? <CreateWorkspace takesFocus={!!before} /> : <NotOpenYet earlyAccessUrl={earlyAccessUrl} takesFocus={!!before} />;
}

/** Takes the keyboard when the button that led here is gone. */
function Title({ takesFocus, children }: { takesFocus: boolean; children: React.ReactNode }): JSX.Element {
  const ref = useFocusOnMount<HTMLDivElement>(takesFocus);
  return (
    <CardTitle ref={ref} role="heading" aria-level={2} tabIndex={-1} className="leading-tight outline-none">
      {children}
    </CardTitle>
  );
}

/** Until launch only invited people get in. */
function NotOpenYet({ earlyAccessUrl, takesFocus }: { earlyAccessUrl: string | null; takesFocus: boolean }): JSX.Element {
  return (
    <Card>
      <CardHeader>
        <Title takesFocus={takesFocus}>{APP_NAME} is not open yet</Title>
        <CardDescription>
          {earlyAccessUrl
            ? 'Leave your email on our website, and we write to you when you can start.'
            : 'New accounts are by invitation for now.'}{' '}
          If you were invited, use the link you were sent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {earlyAccessUrl && (
          <Button asChild size="lg" className="w-full">
            <a href={earlyAccessUrl}>Ask for early access</a>
          </Button>
        )}
        <ToSignIn />
      </CardContent>
    </Card>
  );
}

const ToSignIn = (): JSX.Element => (
  <p className="text-center text-sm text-muted-foreground">
    Already have an account?{' '}
    <Link className="text-primary underline underline-offset-4" href="/login">
      Sign in
    </Link>
  </p>
);

function CreateWorkspace({ takesFocus }: { takesFocus: boolean }): JSX.Element {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const { errors } = form.formState;

  const signup = useMutation({
    mutationFn: authApi.signup,
    onSuccess: (data) => {
      setSession(data.user, data.tokens);
      toast.success(`Welcome, ${data.user.name}`);
      router.replace('/inbox');
    },
  });
  const submit = useSubmitOnce(signup);

  return (
    <Card>
      <CardHeader>
        <Title takesFocus={takesFocus}>Create your workspace</Title>
        <CardDescription>You will be its owner and can invite your team.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" noValidate onSubmit={form.handleSubmit(submit)}>
          <Field
            id="name"
            label="Your name"
            autoComplete="name"
            error={errors.name?.message}
            {...form.register('name')}
          />
          <Field
            id="org"
            label="Workspace name"
            autoComplete="organization"
            error={errors.organizationName?.message}
            {...form.register('organizationName')}
          />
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
            autoComplete="new-password"
            hint="At least 8 characters"
            error={errors.password?.message}
            {...form.register('password')}
          />
          {signup.error && (
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(signup.error, `${APP_NAME} cannot be reached. Check your internet connection.`, SERVER_PROBLEM)}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" busy={signup.isPending}>
            {signup.isPending ? 'Creating…' : 'Create workspace'}
          </Button>
          <ToSignIn />
        </form>
      </CardContent>
    </Card>
  );
}

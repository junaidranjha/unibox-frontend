'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi, configApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, loadProblem, SERVER_PROBLEM } from '@/lib/api/errors';
import { newPassword, rememberEmail, required } from '@/lib/forms';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { InvitePreview } from '@/types/api';
import { APP_NAME } from '@/lib/brand';

export default function AcceptInvitePage(): JSX.Element {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense>
      <Invitation />
    </Suspense>
  );
}

function Invitation(): JSX.Element {
  const token = useSearchParams().get('token') ?? '';
  const invite = useQuery({
    queryKey: ['invite', token],
    queryFn: () => authApi.previewInvite(token),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });

  if (invite.data) return <Join token={token} invite={invite.data} />;
  if (token && invite.isPending) return <p className="soft text-center text-sm">Checking your invite…</p>;

  const status = apiErrorStatus(invite.error) ?? 0;
  const tooManyTries = status === 429;
  const invalid = !token || (status >= 400 && status < 500 && !tooManyTries);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{invalid ? 'This invite cannot be used' : 'Your invite did not load'}</CardTitle>
        <CardDescription role="alert">
          {invalid || tooManyTries
            ? apiErrorMessage(invite.error, 'The link is not complete. Copy all of it, or ask for a new one.', SERVER_PROBLEM)
            : loadProblem(invite.error)}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {invalid ? (
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        ) : (
          <Button variant="outline" size="lg" className="w-full" onClick={() => void invite.refetch()}>
            Try again
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function Join({ token, invite }: { token: string; invite: InvitePreview }): JSX.Element {
  const { hasAccount } = invite;
  const router = useRouter();
  const { user, setSession } = useAuthStore();
  const { data: config } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  // Joining signs them out here, for example on a shared computer.
  const someoneElse = user && user.email.toLowerCase() !== invite.email.toLowerCase() ? user : null;
  const schema = z.object({
    name: hasAccount ? z.string() : required('Enter your name'),
    password: hasAccount ? z.string().min(1, 'Enter your password') : newPassword,
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', password: '' },
  });
  const { errors } = form.formState;

  const join = useMutation({
    mutationFn: (v: z.infer<typeof schema>) =>
      // An existing account keeps its own name; the server only needs something here.
      authApi.acceptInvite({ token, password: v.password, name: v.name || invite.email }),
    onSuccess: (data) => {
      setSession(data.user, data.tokens);
      toast.success(`Welcome to ${data.user.organizationName}`);
      router.replace('/inbox');
    },
  });
  const submit = useSubmitOnce(join);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="break-words leading-tight">Join {invite.organizationName}</CardTitle>
        <CardDescription className="break-words">
          {invite.invitedByName} invited <b className="font-semibold">{invite.email}</b>.{' '}
          {hasAccount
            ? `You already have an ${APP_NAME} account with this email. Enter its password.`
            : 'Choose a password to sign in with.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" noValidate onSubmit={form.handleSubmit(submit)}>
          {/* So that password managers save the right account. */}
          <input type="email" autoComplete="username" value={invite.email} readOnly hidden />
          {!hasAccount && (
            <Field
              id="name"
              label="Your name"
              autoComplete="name"
              error={errors.name?.message}
              {...form.register('name')}
            />
          )}
          <Field
            id="password"
            label={hasAccount ? 'Your password' : 'Choose a password'}
            type="password"
            autoComplete={hasAccount ? 'current-password' : 'new-password'}
            hint={hasAccount ? undefined : 'At least 8 characters'}
            error={errors.password?.message}
            {...form.register('password')}
          />
          {hasAccount && config?.passwordReset?.enabled !== false && (
            <p className="text-right text-sm">
              <Link
                className="text-primary underline underline-offset-4"
                href="/forgot-password"
                onClick={() => rememberEmail(invite.email)}
              >
                Forgot password?
              </Link>
            </p>
          )}
          {someoneElse && (
            <p className="break-words rounded-xl bg-[var(--fill)] p-3.5 text-pretty text-[13px]">
              <b className="font-semibold">{someoneElse.name}</b> ({someoneElse.email}) is signed in here. If you
              join, they are signed out in this browser. To avoid that, open the link in another browser.
            </p>
          )}
          {join.error && (
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(join.error, `${APP_NAME} cannot be reached. Check your internet connection.`, SERVER_PROBLEM)}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full min-w-0" busy={join.isPending}>
            <span className="cut">{join.isPending ? 'Joining…' : `Join ${invite.organizationName}`}</span>
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, StepHeader } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, loadProblem, SERVER_PROBLEM } from '@/lib/api/errors';
import { newPassword, rememberEmail } from '@/lib/forms';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { useAuthStore } from '@/lib/stores/auth.store';
import { APP_NAME } from '@/lib/brand';

export default function ResetPasswordPage(): JSX.Element {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense>
      <ResetPassword />
    </Suspense>
  );
}

function ResetPassword(): JSX.Element {
  const token = useSearchParams().get('token') ?? '';
  const link = useQuery({
    queryKey: ['reset', token],
    queryFn: async () => {
      const preview = await authApi.previewReset(token);
      rememberEmail(preview.email); // for signing in afterwards
      return preview;
    },
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });
  // A lost answer says nothing about whether the password was changed.
  const [unanswered, setUnanswered] = useState(false);
  const save = useMutation({
    mutationFn: (password: string) => authApi.resetPassword({ token, password }),
    onSuccess: () => {
      // This browser may still hold a session of theirs, which has just ended.
      const { user, clear } = useAuthStore.getState();
      if (user?.email === link.data?.email) clear();
    },
    onError: (err) => {
      if (!apiErrorStatus(err)) setUnanswered(true);
    },
  });
  const submit = useSubmitOnce(save);

  if (save.isSuccess) {
    return (
      <Card>
        <StepHeader title="Your password is changed">
          Every device was signed out. Sign in with your new password.
        </StepHeader>
        <CardContent>
          <Button asChild size="lg" className="w-full">
            <Link href="/login">Sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  // The link can also run out while the new password is being typed.
  const error = save.error ?? link.error;
  const dead = !token || apiErrorStatus(error) === 400;
  if (dead && unanswered) {
    return (
      <Card>
        <StepHeader title="Your password may already be changed">
          The link was used, but the answer did not reach you. Try signing in with your new password.
        </StepHeader>
        <CardContent className="space-y-3">
          <Button asChild size="lg" className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
          <p className="text-center text-sm">
            <Link className="text-primary underline underline-offset-4" href="/forgot-password">
              Ask for a new link
            </Link>
          </p>
        </CardContent>
      </Card>
    );
  }
  if (dead) {
    return (
      <Card>
        <StepHeader title="This link cannot be used">
          {apiErrorMessage(error, 'The link is not complete. Open it from the email again, or ask for a new one.')}
        </StepHeader>
        <CardContent>
          <Button asChild size="lg" className="w-full">
            <Link href="/forgot-password">Ask for a new link</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (link.data) {
    return <NewPassword email={link.data.email} error={save.error} pending={save.isPending} onSave={submit} />;
  }
  if (link.isPending) return <p className="soft text-center text-sm">Checking your link…</p>;
  return (
    <Card>
      <StepHeader title="Your link did not load">
        {apiErrorStatus(error) === 429 ? apiErrorMessage(error, SERVER_PROBLEM) : loadProblem(error)}
      </StepHeader>
      <CardContent>
        <Button variant="outline" size="lg" className="w-full" onClick={() => void link.refetch()}>
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}

const schema = z.object({ password: newPassword });

function NewPassword({
  email,
  error,
  pending,
  onSave,
}: {
  email: string;
  error: Error | null;
  pending: boolean;
  onSave: (password: string) => void;
}): JSX.Element {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { password: '' },
  });
  return (
    <Card>
      <StepHeader title="Choose a new password">
        For <b className="font-semibold">{email}</b>. Every device will be signed out.
      </StepHeader>
      <CardContent>
        <form className="space-y-3" noValidate onSubmit={form.handleSubmit((v) => onSave(v.password))}>
          {/* So that password managers save the right account. */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <Field
            id="password"
            label="New password"
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters"
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(
                error,
                `No answer from ${APP_NAME}. Your password may already be changed. Try signing in with the new one, or save again.`,
                SERVER_PROBLEM,
              )}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? 'Saving…' : 'Save password'}
          </Button>
          {error && !apiErrorStatus(error) && (
            <p className="text-center text-sm">
              <Link className="text-primary underline underline-offset-4" href="/login">
                Go to sign in
              </Link>
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

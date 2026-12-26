'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, StepHeader } from '@/components/ui/card';
import { authApi } from '@/lib/api/endpoints';
import { apiErrorMessage, apiErrorStatus, loadProblem, SERVER_PROBLEM } from '@/lib/api/errors';
import { APP_NAME } from '@/lib/brand';

export default function ConfirmEmailPage(): JSX.Element {
  // useSearchParams needs a Suspense boundary for the production build.
  return (
    <Suspense>
      <ConfirmEmail />
    </Suspense>
  );
}

/**
 * Opened from the email, perhaps on a device where nobody is signed in. Mail filters open links too, so only
 * the button confirms the address.
 */
function ConfirmEmail(): JSX.Element {
  const token = useSearchParams().get('token') ?? '';
  const link = useQuery({
    queryKey: ['confirm-email', token],
    queryFn: () => authApi.previewEmail(token),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  });
  const confirm = useMutation({ mutationFn: () => authApi.confirmEmail(token) });
  // Each step is a card of its own, so that the keyboard goes to its title.
  const email = <b className="font-semibold [overflow-wrap:anywhere]">{link.data?.email}</b>;

  if (confirm.isSuccess || link.data?.isConfirmed) {
    return (
      <Card key="done">
        <StepHeader title="Your address is confirmed">
          We can now email {email} when customers wait and you are away.
        </StepHeader>
        <CardContent>
          <Button asChild size="lg" className="w-full">
            <Link href="/inbox">Open {APP_NAME}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  // It can also run out, or be replaced, while this page is open.
  const error = confirm.error ?? link.error;
  if (!token || apiErrorStatus(error) === 400) {
    return (
      <Card key="dead">
        <StepHeader title="This link cannot be used">
          {token
            ? apiErrorMessage(error, 'It is too old.')
            : 'The link is not complete. Open it from the email again.'}{' '}
          Settings shows if your address is confirmed, and can send a new link.
        </StepHeader>
        <CardContent>
          <Button asChild size="lg" className="w-full">
            <Link href="/settings">Open Settings</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (link.data) {
    return (
      <Card key="ask">
        <StepHeader title="Is this your address?">
          <span className="mb-1.5 block text-foreground">{email}</span>
          We email it when customers wait and you are away. Owners and admins also hear when a number stops working.
        </StepHeader>
        <CardContent className="space-y-3">
          {confirm.error && (
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(confirm.error, `No answer from ${APP_NAME}. Try again.`, SERVER_PROBLEM)}
            </p>
          )}
          <Button size="lg" className="w-full" busy={confirm.isPending} onClick={() => confirm.mutate()}>
            {confirm.isPending ? 'Confirming…' : 'Yes, confirm it'}
          </Button>
          <p className="soft text-center text-xs">Not yours? Close this page, and nothing happens.</p>
        </CardContent>
      </Card>
    );
  }
  if (link.isPending) {
    return (
      <p className="soft text-center text-sm" role="status">
        Checking your link…
      </p>
    );
  }
  return (
    <Card key="failed">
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

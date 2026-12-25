'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StepHeader } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi } from '@/lib/api/endpoints';
import { apiErrorMessage, SERVER_PROBLEM } from '@/lib/api/errors';
import { email, rememberedEmail, rememberEmail } from '@/lib/forms';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { APP_NAME } from '@/lib/brand';

const schema = z.object({ email });
type FormValues = z.infer<typeof schema>;

export default function ForgotPasswordPage(): JSX.Element {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: rememberedEmail() },
  });
  const { errors } = form.formState;
  const send = useMutation({
    mutationFn: ({ email }: FormValues) => authApi.forgotPassword(email),
    onSuccess: (_, { email }) => rememberEmail(email), // for signing in afterwards
  });
  const submit = useSubmitOnce(send);

  function startAgain(): void {
    send.reset();
    setTimeout(() => form.setFocus('email')); // once the form is back
  }

  // The same for every email, so this page does not tell strangers who has an account.
  if (send.isSuccess) {
    return (
      <Card>
        <StepHeader title="Check your email">
          If <b className="font-semibold">{send.variables.email}</b> has an {APP_NAME} account, we sent it a
          link to choose a new password. The link works once, for one hour.
        </StepHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Nothing after a few minutes? Look in your spam folder, or check the address.
          </p>
          <Button variant="outline" size="lg" className="w-full" onClick={startAgain}>
            Change address or send again
          </Button>
          <BackToSignIn />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Forgot your password?</CardTitle>
        <CardDescription>We email you a link to choose a new one.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-3" noValidate onSubmit={form.handleSubmit(submit)}>
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...form.register('email')}
          />
          {send.error && (
            <p role="alert" className="text-sm text-destructive">
              {apiErrorMessage(send.error, `${APP_NAME} cannot be reached. Check your internet connection.`, SERVER_PROBLEM)}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={send.isPending}>
            {send.isPending ? 'Sending…' : 'Send link'}
          </Button>
          <BackToSignIn />
        </form>
      </CardContent>
    </Card>
  );
}

const BackToSignIn = (): JSX.Element => (
  <p className="text-center text-sm">
    <Link className="text-primary underline underline-offset-4" href="/login">
      Back to sign in
    </Link>
  </p>
);

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { authApi } from '@/lib/api/endpoints';
import { apiErrorMessage, SERVER_PROBLEM } from '@/lib/api/errors';
import { email, newPassword, required } from '@/lib/forms';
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
        <CardTitle>Create your workspace</CardTitle>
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
          <Button type="submit" size="lg" className="w-full" disabled={signup.isPending}>
            {signup.isPending ? 'Creating…' : 'Create workspace'}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link className="text-primary underline underline-offset-4" href="/login">
              Sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

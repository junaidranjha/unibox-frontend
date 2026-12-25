'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { invitesApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { email } from '@/lib/forms';
import type { CreatedInvite } from '@/types/api';

const schema = z.object({ email, role: z.enum(['ADMIN', 'AGENT']) });
type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InviteDialog({ open, onOpenChange }: Props): JSX.Element {
  const [created, setCreated] = useState<CreatedInvite | null>(null);

  function change(next: boolean): void {
    onOpenChange(next);
    if (!next) setCreated(null);
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        // The link is shown only once: a stray click beside the dialog must not lose it.
        onInteractOutside={(e) => created && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{created ? 'Send them this link' : 'Invite someone'}</DialogTitle>
          <DialogDescription>
            {created
              ? `Unibox does not send it for you. Only ${created.email} can use it, until ${new Date(created.expiresAt).toLocaleDateString()}.`
              : 'You get a link to send to them.'}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <InviteLink url={created.acceptUrl} onDone={() => change(false)} />
        ) : (
          <InviteForm onCreated={setCreated} onCancel={() => change(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({
  onCreated,
  onCancel,
}: {
  onCreated: (invite: CreatedInvite) => void;
  onCancel: () => void;
}): JSX.Element {
  const qc = useQueryClient();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { role: 'AGENT' } });
  const { errors } = form.formState;

  const create = useMutation({
    mutationFn: (v: FormValues) => invitesApi.create(v),
    onSuccess: (invite) => {
      void qc.invalidateQueries({ queryKey: ['invites'] });
      onCreated(invite);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'The invite was not created. Try again.')),
  });

  return (
    <form noValidate className="space-y-3" onSubmit={form.handleSubmit((v) => create.mutate(v))}>
      <Field id="email" label="Email" type="email" error={errors.email?.message} {...form.register('email')} />
      <div className="space-y-1.5">
        <Label htmlFor="role">Role</Label>
        <select
          id="role"
          className="h-9 w-full rounded-md border bg-background px-3 text-sm"
          {...form.register('role')}
        >
          <option value="AGENT">Agent: only the numbers you give them</option>
          <option value="ADMIN">Admin: all numbers, team and settings</option>
        </select>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          Create invite
        </Button>
      </DialogFooter>
    </form>
  );
}

function InviteLink({ url, onDone }: { url: string; onDone: () => void }): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  // The second click of a double-click lands on this screen, where the first one was "Create".
  const [shownAt] = useState(() => Date.now());

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      input.current?.select();
      toast.error('The browser did not allow copying. The link is selected: copy it yourself.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input
          ref={input}
          readOnly
          aria-label="Invite link"
          value={url}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button variant="outline" onClick={() => void copy()}>
          <Copy className="h-4 w-4" /> Copy
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={() => Date.now() - shownAt > 600 && onDone()}>Done</Button>
      </DialogFooter>
    </div>
  );
}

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
import { Problem } from '@/components/ui/problem';
import { Select } from '@/components/ui/select';
import { invitesApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { email } from '@/lib/forms';
import { useFocusOnMount } from '@/lib/hooks/use-focus-on-mount';
import type { CreatedInvite } from '@/types/api';
import { APP_NAME } from '@/lib/brand';

const schema = z.object({ email, role: z.enum(['ADMIN', 'AGENT']) });
type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InviteDialog({ open, onOpenChange }: Props): JSX.Element {
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const title = useFocusOnMount<HTMLHeadingElement>(!!created);

  function change(next: boolean): void {
    onOpenChange(next);
    if (!next) setCreated(null);
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        // The link is shown only once: a stray key, or click beside the dialog, must not lose it.
        onInteractOutside={(e) => created && e.preventDefault()}
        onEscapeKeyDown={(e) => created && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {created ? 'Send them this link' : 'Invite someone'}
          </DialogTitle>
          <DialogDescription>
            {created
              ? `${APP_NAME} does not send it for you. Only ${created.email} can use it, until ${new Date(created.expiresAt).toLocaleDateString()}.`
              : 'You get a link to send to them.'}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <InviteLink invite={created} onDone={() => change(false)} />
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
  });

  return (
    <form
      noValidate
      className="space-y-3"
      onChange={() => create.isError && create.reset()} // it was about what was typed before
      onSubmit={form.handleSubmit((v) => create.mutate(v))}
    >
      <Field id="email" label="Email" type="email" error={errors.email?.message} {...form.register('email')} />
      <div className="space-y-1.5">
        <Label htmlFor="role">Role</Label>
        <Select id="role" {...form.register('role')}>
          <option value="AGENT">Agent: only the numbers you give them</option>
          <option value="ADMIN">Admin: all numbers, team and settings</option>
        </Select>
      </div>
      {create.error && <Problem>{apiErrorMessage(create.error, 'The invite was not created. Try again.')}</Problem>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" busy={create.isPending}>
          Create invite
        </Button>
      </DialogFooter>
    </form>
  );
}

function InviteLink({ invite, onDone }: { invite: CreatedInvite; onDone: () => void }): JSX.Element {
  const { acceptUrl: url, role } = invite;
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
      <div className="flex items-center gap-2">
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
      {role === 'AGENT' && (
        <p className="text-pretty text-[13px]">
          <b className="font-semibold">Next:</b> once they have joined, open Numbers. Press “…” next to a number, then
          “Choose who can use it”. Until then their inbox is empty.
        </p>
      )}
      <DialogFooter>
        <Button onClick={() => Date.now() - shownAt > 600 && onDone()}>Done</Button>
      </DialogFooter>
    </div>
  );
}

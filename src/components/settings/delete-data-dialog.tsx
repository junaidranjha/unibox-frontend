'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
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
import { meApi, workspaceApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { isSameName } from '@/lib/forms';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { SessionUser } from '@/types/api';
import { APP_NAME } from '@/lib/brand';

/** Deletes the workspace for its owner, and their own account for everybody else. */
export function DeleteDataDialog({ user, onClose }: { user: SessionUser; onClose: () => void }): JSX.Element {
  const clear = useAuthStore((s) => s.clear);
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const owner = user.role === 'OWNER';
  const phrase = user.organizationName.trim();
  const ready = !!password && (!owner || isSameName(typed, phrase));

  const remove = useMutation({
    mutationFn: () => (owner ? workspaceApi.delete(password) : meApi.delete(password)),
    // Without a user, AuthGate opens the sign-in page, which says what happened.
    onSuccess: () => clear(owner ? 'workspace-deleted' : 'account-deleted'),
  });
  const submit = useSubmitOnce(remove);

  return (
    <Dialog open onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{owner ? `Delete ${user.organizationName}?` : 'Delete your account?'}</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2.5">
              {owner ? (
                <>
                  <p>
                    This permanently deletes every number, chat, file, note, label and saved reply, for
                    your whole team. It cannot be undone.
                  </p>
                  <p>
                    Everyone is signed out, and accounts that belong to no other workspace are deleted.
                    Nothing is deleted in WhatsApp itself.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    You leave {user.organizationName} and any other workspace you belong to, and can no
                    longer sign in. Chats assigned to you become unassigned. It cannot be undone.
                  </p>
                  <p>Messages and notes you wrote stay with your team, under your name.</p>
                </>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) submit();
          }}
        >
          {/* A password manager can fill in the password by itself, so that alone is not enough. */}
          {owner && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-workspace" className="block leading-snug">
                Type <strong>{phrase}</strong> to confirm
              </Label>
              <Input
                id="confirm-workspace"
                autoComplete="off"
                readOnly={remove.isPending}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
          )}
          {/* So that password managers fill in the right one. */}
          <input type="email" autoComplete="username" value={user.email} readOnly hidden />
          <Field
            id="confirm-password"
            label="Your password"
            type="password"
            autoComplete="current-password"
            readOnly={remove.isPending}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              remove.reset();
            }}
            error={
              remove.error
                ? apiErrorMessage(remove.error, `No answer from ${APP_NAME}, so it may or may not be deleted. Reload the page: if you are signed out, it was.`, 'It was not deleted. Try again.')
                : undefined
            }
          />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={!ready} busy={remove.isPending}>
              {remove.isPending ? 'Deleting…' : owner ? 'Delete workspace' : 'Delete account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

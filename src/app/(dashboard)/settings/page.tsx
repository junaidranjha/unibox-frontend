'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApprovedSection } from '@/components/approved/approved-section';
import { HiddenFirstSteps } from '@/components/inbox/first-steps';
import { AlertSettings } from '@/components/settings/alerts';
import { DeleteDataDialog } from '@/components/settings/delete-data-dialog';
import { PageBody, Section, SectionRow } from '@/components/dashboard/section';
import { Topbar } from '@/components/dashboard/topbar';
import { isManager } from '@/components/inbox/conversation-menu';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconButton } from '@/components/ui/icon-button';
import { labelsApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem } from '@/lib/api/errors';
import { ROLE_NAMES } from '@/lib/format';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Label, SessionUser } from '@/types/api';

const THEMES = [
  ['system', 'Same as computer'],
  ['light', 'Light'],
  ['dark', 'Dark'],
] as const;

export default function SettingsPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const { theme, setTheme } = useTheme();
  // The saved choice is only known in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <>
      <Topbar title="Settings" />
      <PageBody>
        <Section title="Appearance">
          <SectionRow className="flex-wrap justify-between">
            <span id="theme">Light or dark</span>
            <div className="segments" role="group" aria-labelledby="theme">
              {THEMES.map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mounted && theme === value}
                  onClick={() => setTheme(value)}
                >
                  {name}
                </button>
              ))}
            </div>
          </SectionRow>
        </Section>
        <AlertSettings />
        <HiddenFirstSteps />
        <Section title="Workspace">
          <SectionRow className="justify-between">
            <span className="soft">Name</span>
            <span className="cut" title={user?.organizationName}>
              {user?.organizationName}
            </span>
          </SectionRow>
          <SectionRow className="justify-between">
            <span className="soft">Your role</span>
            <span>{user && ROLE_NAMES[user.role]}</span>
          </SectionRow>
        </Section>
        {isManager(user) && <ApprovedSection />}
        <Labels canDelete={isManager(user)} />
        {user && <DeleteData user={user} />}
      </PageBody>
    </>
  );
}

/** The owner deletes the workspace, because it cannot go on without one. Everybody else, their account. */
function DeleteData({ user }: { user: SessionUser }): JSX.Element {
  const [open, setOpen] = useState(false);
  const owner = user.role === 'OWNER';
  return (
    <>
      <Section title={owner ? 'Delete workspace' : 'Delete your account'}>
        <SectionRow className="flex-wrap justify-between gap-y-2.5">
          <span className="soft min-w-0 flex-1 basis-72 text-pretty">
            {owner
              ? 'Permanently deletes every number, chat and file, for your whole team.'
              : 'You leave the workspace and can no longer sign in. The chats stay with your team.'}
          </span>
          <Button variant="outline" className="text-destructive" onClick={() => setOpen(true)}>
            {owner ? 'Delete workspace…' : 'Delete account…'}
          </Button>
        </SectionRow>
      </Section>
      {open && <DeleteDataDialog user={user} onClose={() => setOpen(false)} />}
    </>
  );
}

function Labels({ canDelete }: { canDelete: boolean }): JSX.Element {
  const qc = useQueryClient();
  const labels = useQuery({ queryKey: ['labels'], queryFn: labelsApi.list });
  const [deleting, setDeleting] = useState<Label | null>(null);
  const remove = useMutation({
    mutationFn: (label: Label) => labelsApi.remove(label.id),
    onSuccess: () => {
      for (const key of ['labels', 'conversations', 'conversation']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
      setDeleting(null);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'The label was not deleted. Try again.')),
  });

  return (
    <>
      <Section title="Labels" description="Add labels to a chat from its details in the inbox.">
        {labels.data?.map((label) => (
          <SectionRow key={label.id}>
            <span className="cut flex-1" title={label.name}>
              {label.name}
            </span>
            {canDelete && (
              <IconButton label={`Delete ${label.name}`} onClick={() => setDeleting(label)}>
                <Trash2 className="h-4 w-4" />
              </IconButton>
            )}
          </SectionRow>
        ))}
        {labels.isError && !labels.data && (
          <SectionRow role="alert">
            <span className="flex-1">Labels did not load. {loadProblem(labels.error)}</span>
            <Button variant="outline" onClick={() => void labels.refetch()}>
              Try again
            </Button>
          </SectionRow>
        )}
        {labels.isPending && <SectionRow className="soft">Loading…</SectionRow>}
        {labels.data?.length === 0 && <SectionRow className="soft">No labels yet.</SectionRow>}
      </Section>
      {deleting && (
        <ConfirmDialog
          title={`Delete the label “${deleting.name}”?`}
          description="It is taken off every chat, for your whole team. The chats stay."
          action="Delete label"
          pending={remove.isPending}
          onConfirm={() => remove.mutate(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}

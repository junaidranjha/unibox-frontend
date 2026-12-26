'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageBody, Section, SectionRow } from '@/components/dashboard/section';
import { Topbar } from '@/components/dashboard/topbar';
import { isManager } from '@/components/inbox/conversation-menu';
import { InviteDialog } from '@/components/team/invite-dialog';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { IconButton } from '@/components/ui/icon-button';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { invitesApi, membersApi } from '@/lib/api/endpoints';
import { apiErrorMessage, loadProblem } from '@/lib/api/errors';
import { ROLE_NAMES } from '@/lib/format';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useAuthStore } from '@/lib/stores/auth.store';
import type { Member, Role } from '@/types/api';

const INVITES_STOP =
  'If they invited people who have not joined yet, those invite links will stop working. You can invite those people again.';

export default function TeamPage(): JSX.Element {
  const user = useAuthStore((s) => s.user);
  const canManage = isManager(user);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [demoting, setDemoting] = useState<Member | null>(null);

  const qc = useQueryClient();
  const members = useQuery({ queryKey: ['members'], queryFn: membersApi.list });
  const invites = useQuery({ queryKey: ['invites'], queryFn: invitesApi.list, enabled: canManage });
  const numbers = useNumbers();
  const hasNumber = (m: Member): boolean => !!numbers.data?.some((n) => n.assignedUserIds.includes(m.userId));
  const pending = invites.data?.filter((i) => i.status === 'PENDING') ?? [];
  // The backend cancels what a former admin sent. The list does not say who sent an invite.
  const invitesMayStop = (m: Member) => m.role === 'ADMIN' && (!invites.data || pending.length > 0);

  const updateRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => membersApi.updateRole(id, role),
    onSuccess: () => {
      toast.success('Role changed');
      setDemoting(null);
      void qc.invalidateQueries({ queryKey: ['invites'] });
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'The role was not changed. Try again.')),
    onSettled: () => qc.invalidateQueries({ queryKey: ['members'] }),
  });
  const permit = useMutation({
    mutationFn: ({ id, canHandOver }: { id: string; canHandOver: boolean }) =>
      membersApi.updatePermissions(id, { canHandOver }),
    onError: (err) => toast.error(apiErrorMessage(err, 'This was not changed. Try again.')),
    onSettled: () => qc.invalidateQueries({ queryKey: ['members'] }),
  });
  const remove = useMutation({
    mutationFn: (m: Member) => membersApi.remove(m.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['members'] });
      void qc.invalidateQueries({ queryKey: ['invites'] });
      setRemoving(null);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'They were not removed. Try again.')),
  });
  const cancelInvite = useMutation({
    mutationFn: invitesApi.revoke,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invites'] }),
    onError: (err) => toast.error(apiErrorMessage(err, 'The invite was not cancelled. Try again.')),
  });

  return (
    <>
      <Topbar title="Team" />
      <PageBody>
        <Section
          title="People"
          description="Agents see the numbers they are given, and any chat given to them. Owners and admins see everything."
          footnote={
            canManage &&
            members.data?.some((m) => m.role === 'AGENT') &&
            'An agent who can hand chats to teammates may give them to anyone in the team, even someone without that number.'
          }
          action={
            canManage && (
              <Button onClick={() => setInviteOpen(true)}>
                <Plus className="h-4 w-4" /> Invite someone
              </Button>
            )
          }
        >
          {members.isPending &&
            [0, 1, 2].map((i) => (
              <SectionRow key={i}>
                <Skeleton className="h-6 w-full" />
              </SectionRow>
            ))}
          {members.isError && !members.data && (
            <SectionRow role="alert">
              <span className="flex-1">Your team did not load. {loadProblem(members.error)}</span>
              <Button variant="outline" onClick={() => void members.refetch()}>
                Try again
              </Button>
            </SectionRow>
          )}
          {members.data?.map((m) => {
            const editable = canManage && m.role !== 'OWNER' && m.userId !== user?.id;
            const changing = permit.isPending && permit.variables.id === m.id;
            return (
              <SectionRow key={m.id}>
                <PersonAvatar name={m.name} size="s" />
                <div className="min-w-0 flex-1">
                  <div className="cut font-semibold" title={m.name}>
                    {m.name}
                    {m.userId === user?.id && <span className="soft font-normal"> (you)</span>}
                  </div>
                  <div className="soft cut text-xs">{m.email}</div>
                  {canManage && m.role === 'AGENT' && !!numbers.data?.length && !hasNumber(m) && (
                    <div className="mt-0.5 text-pretty text-xs">
                      <p>Has no number yet. In Numbers, press “…” next to one, then “Choose who can use it”.</p>
                      <Link
                        href="/numbers"
                        className="mt-0.5 inline-flex items-center font-medium text-primary underline underline-offset-2 touch:mt-0 touch:min-h-10"
                      >
                        Open Numbers
                      </Link>
                    </div>
                  )}
                  {editable && m.role === 'AGENT' && (
                    <label className="mt-0.5 flex min-h-6 w-fit items-center gap-2 text-xs max-[760px]:min-h-10">
                      <input
                        type="checkbox"
                        className="h-4 w-4 flex-none"
                        checked={changing ? permit.variables.canHandOver : m.canHandOver}
                        // Not disabled while saving, which would take the keyboard away from it.
                        onChange={(e) =>
                          !permit.isPending && permit.mutate({ id: m.id, canHandOver: e.target.checked })
                        }
                      />
                      Can hand chats to teammates
                      <span className="sr-only">: {m.name}</span>
                    </label>
                  )}
                </div>
                {editable ? (
                  <>
                    <Select
                      aria-label={`Role of ${m.name}`}
                      value={m.role}
                      onChange={(e) => {
                        const role = e.target.value as Role;
                        if (role === 'AGENT' && invitesMayStop(m)) setDemoting(m);
                        else updateRole.mutate({ id: m.id, role });
                      }}
                      className="h-[30px] pl-2.5 pr-7 text-[13px] sm:text-[13px]"
                    >
                      <option value="ADMIN">{ROLE_NAMES.ADMIN}</option>
                      <option value="AGENT">{ROLE_NAMES.AGENT}</option>
                    </Select>
                    <IconButton label={`Remove ${m.name}`} onClick={() => setRemoving(m)}>
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </>
                ) : (
                  <span className="soft text-xs">{ROLE_NAMES[m.role]}</span>
                )}
              </SectionRow>
            );
          })}
        </Section>

        {invites.isError && !invites.data && (
          <Section title="Waiting to join">
            <SectionRow role="alert">
              <span className="flex-1">Open invites did not load. {loadProblem(invites.error)}</span>
              <Button variant="outline" onClick={() => void invites.refetch()}>
                Try again
              </Button>
            </SectionRow>
          </Section>
        )}
        {pending.length > 0 && (
          <Section title="Waiting to join" description="To get a new link, invite the same person again.">
            {pending.map((i) => (
              <SectionRow key={i.id}>
                <div className="min-w-0 flex-1">
                  <div className="cut font-medium">{i.email}</div>
                  <div className="soft text-xs">
                    {ROLE_NAMES[i.role]}, link works until {new Date(i.expiresAt).toLocaleDateString()}
                  </div>
                </div>
                <Button
                  variant="outline"
                  busy={cancelInvite.isPending}
                  onClick={() => cancelInvite.mutate(i.id)}
                >
                  Cancel invite
                </Button>
              </SectionRow>
            ))}
          </Section>
        )}
      </PageBody>

      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      {demoting && (
        <ConfirmDialog
          title={`Make ${demoting.name} an agent?`}
          description={INVITES_STOP}
          action="Make agent"
          harmless
          pending={updateRole.isPending}
          onConfirm={() => updateRole.mutate({ id: demoting.id, role: 'AGENT' })}
          onClose={() => setDemoting(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          description={
            'They can no longer open this workspace. Their messages and notes stay. Their chats become unassigned.' +
            (invitesMayStop(removing) ? ` ${INVITES_STOP}` : '')
          }
          action={`Remove ${removing.name}`}
          pending={remove.isPending}
          onConfirm={() => remove.mutate(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}

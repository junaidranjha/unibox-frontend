'use client';

import Link from 'next/link';
import { Section, SectionRow } from '@/components/dashboard/section';
import { Button } from '@/components/ui/button';
import { loadProblem } from '@/lib/api/errors';
import { APPROVED_PAGE, needingYou } from '@/lib/approved';
import { plural } from '@/lib/format';
import { useApproved, useApprovedOn } from '@/lib/hooks/use-approved';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import type { ApprovedMessage } from '@/types/api';

/** In Settings, for owners and admins with a number that can have them. */
export function ApprovedSection(): JSX.Element | null {
  const hasNumber = !!useNumbers().data?.some((n) => n.provider === 'META' && n.wabaId);
  const isOn = !!useApprovedOn() && hasNumber;
  const { data, error, refetch } = useApproved(isOn);
  if (!isOn) return null;
  const messages = data?.accounts.flatMap((a) => a.messages);
  const bad = data ? needingYou(data) : 0;
  return (
    <Section
      title="Approved messages"
      description="For customers who last wrote more than 24 hours ago, and for new chats."
    >
      {error && !data ? (
        <SectionRow role="alert">
          <span className="flex-1">Approved messages did not load. {loadProblem(error)}</span>
          <Button variant="outline" onClick={() => void refetch()}>
            Try again
          </Button>
        </SectionRow>
      ) : (
        <SectionRow className="justify-between">
          <span>
            {messages ? countWords(messages) : <span className="soft">Loading…</span>}
            {bad > 0 && (
              <>
                , <span className="font-medium text-[var(--bad)]">{bad === 1 ? '1 needs you' : `${bad} need you`}</span>
              </>
            )}
          </span>
          <Button asChild variant="outline">
            <Link href={APPROVED_PAGE} aria-label="Open approved messages">
              Open
            </Link>
          </Button>
        </SectionRow>
      )}
    </Section>
  );
}

/** Nobody should take the prepared ones for finished. */
function countWords(messages: ApprovedMessage[]): string {
  const { length } = messages;
  if (length === 0) return 'None yet';
  if (messages.every((m) => m.state === 'draft')) return `${length} prepared, not sent to WhatsApp yet`;
  const all = plural(length, 'message');
  if (messages.some((m) => ['ready', 'turns', 'ends'].includes(m.state))) return all;
  const wereReady = messages.some((m) => ['paused', 'off', 'archived', 'gone'].includes(m.state));
  return `${all}, ${length === 1 ? 'not' : 'none'} ready ${wereReady ? 'now' : 'yet'}`;
}

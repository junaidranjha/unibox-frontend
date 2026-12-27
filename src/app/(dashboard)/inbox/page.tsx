'use client';

import { useEffect } from 'react';
import { ConversationList } from '@/components/inbox/conversation-list';
import { FirstSteps } from '@/components/inbox/first-steps';
import { HandOverDialog } from '@/components/inbox/hand-over-dialog';
import { MessageThread } from '@/components/inbox/message-thread';
import { NumberStrip } from '@/components/inbox/number-strip';
import { PersonPicker } from '@/components/inbox/person-picker';
import { ReminderDialog } from '@/components/inbox/reminder-dialog';
import { useBackToList } from '@/lib/hooks/use-back-to-list';
import { useFirstSteps } from '@/lib/hooks/use-first-steps';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { DETAILS_OVERLAY, useUiStore } from '@/lib/stores/ui.store';

/** `/inbox?chat=…`, from an email. The address does not keep it: a reload should show what is open by then. */
function useChatFromLink(): void {
  useEffect(() => {
    const chat = new URLSearchParams(window.location.search).get('chat');
    if (chat === null) return;
    window.history.replaceState(window.history.state, '', '/inbox');
    if (/^[\w-]+$/.test(chat)) useInboxStore.getState().setSelected(chat);
  }, []);
}

export default function InboxPage(): JSX.Element {
  const openId = useInboxStore((s) => s.selectedConversationId);
  const { fitWindow, stepsOpen, setStepsOpen } = useUiStore();
  const continues = useInboxStore((s) => (openId ? s.continues[openId] : undefined));
  const noNumbers = useNumbers().data?.length === 0;
  useChatFromLink();
  const { state } = useFirstSteps();
  const hasSteps = state === 'OPEN';
  // Not known yet: the shape of the steps, rather than something that is replaced a moment later.
  const isWaiting = noNumbers && state === undefined;
  const coversList = !openId && (isWaiting || (hasSteps && (stepsOpen || noNumbers)));
  // Without a number there is no list to go back to.
  useBackToList(openId, coversList && !noNumbers);
  useEffect(() => {
    if (openId) setStepsOpen(false);
  }, [openId, setStepsOpen]);
  // They cover the list on a phone, and stay there when a number comes: people see it ticked.
  useEffect(() => {
    if (hasSteps && noNumbers) setStepsOpen(true);
  }, [hasSteps, noNumbers, setStepsOpen]);

  useEffect(() => {
    const narrow = matchMedia(DETAILS_OVERLAY);
    const fit = (): void => fitWindow('details');
    fit();
    narrow.addEventListener('change', fit);
    return () => narrow.removeEventListener('change', fit);
  }, [fitWindow]);

  return (
    <>
      <NumberStrip />
      <div className="inbox relative flex min-h-0 flex-1" data-open={openId || coversList ? '' : undefined}>
        <ConversationList />
        {openId ? (
          <MessageThread key={continues ?? openId} conversationId={openId} />
        ) : hasSteps || isWaiting ? (
          <FirstSteps />
        ) : (
          <section className="chat items-center justify-center">
            {!noNumbers && state !== undefined && (
              <div className="nothing">
                <b className="!text-[17px]">Choose a chat</b>
                Pick one from the list to read and reply.
              </div>
            )}
          </section>
        )}
        <PersonPicker />
        <HandOverDialog />
        <ReminderDialog />
      </div>
    </>
  );
}

'use client';

import { useEffect } from 'react';
import { ConversationList } from '@/components/inbox/conversation-list';
import { HandOverDialog } from '@/components/inbox/hand-over-dialog';
import { MessageThread } from '@/components/inbox/message-thread';
import { NumberStrip } from '@/components/inbox/number-strip';
import { PersonPicker } from '@/components/inbox/person-picker';
import { useBackToList } from '@/lib/hooks/use-back-to-list';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { DETAILS_OVERLAY, useUiStore } from '@/lib/stores/ui.store';

export default function InboxPage(): JSX.Element {
  const openId = useInboxStore((s) => s.selectedConversationId);
  const fitWindow = useUiStore((s) => s.fitWindow);
  const noNumbers = useNumbers().data?.length === 0;
  useBackToList(openId);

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
      <div className="inbox relative flex min-h-0 flex-1" data-open={openId ? '' : undefined}>
        <ConversationList />
        {openId ? (
          <MessageThread key={openId} conversationId={openId} />
        ) : (
          <section className="chat items-center justify-center">
            {!noNumbers && (
              <div className="nothing">
                <b className="!text-[17px]">Choose a chat</b>
                Pick one from the list to read and reply.
              </div>
            )}
          </section>
        )}
        <PersonPicker />
        <HandOverDialog />
      </div>
    </>
  );
}

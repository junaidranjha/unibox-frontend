'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Check, CheckCheck, Clock, Phone, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { conversationsApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorStatus } from '@/lib/api/errors';
import { resolveMediaUrl } from '@/lib/api/media';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn, formatPhone, initials, numberLabel } from '@/lib/utils';
import type { Message, MessageStatus } from '@/types/api';
import { AssignmentControl } from './assignment-control';
import { Composer } from './composer';
import { hasMedia, MessageMedia } from './message-media';

export function MessageThread({ conversationId }: { conversationId: string }): JSX.Element {
  const qc = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  const mediaRefetch = useRef<Promise<unknown> | null>(null);

  const conv = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => conversationsApi.get(conversationId),
  });

  const messages = useQuery({
    queryKey: ['messages', conversationId],
    queryFn: () => conversationsApi.listMessages(conversationId, { limit: 50 }),
  });

  // Loaded and kept up to date by ConversationList; staleTime avoids a second request from here.
  const numbers = useQuery({
    queryKey: ['whatsapp-numbers'],
    queryFn: numbersApi.list,
    staleTime: Infinity,
  });

  const markRead = useMutation({
    mutationFn: () => conversationsApi.markRead(conversationId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
  });

  const resolve = useMutation({
    mutationFn: () =>
      conversationsApi.updateStatus(
        conversationId,
        conv.data?.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED',
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conversation', conversationId] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  useEffect(() => {
    if (conv.data && conv.data.unreadCount > 0) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.data?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages.data?.length]);

  /** Signed media links expire. Refetch for new ones, at most once while this thread is open. */
  async function getNewMediaUrl(messageId: string, failedUrl: string): Promise<string | null> {
    const latest = (): string | null => {
      const url = qc
        .getQueryData<Message[]>(['messages', conversationId])
        ?.find((m) => m.id === messageId)?.mediaUrl;
      const resolved = url ? resolveMediaUrl(url) : null;
      return resolved === failedUrl ? null : resolved;
    };
    const known = latest();
    if (known) return known;
    mediaRefetch.current ??= messages.refetch();
    await mediaRefetch.current;
    return latest();
  }

  if (conv.isLoading) {
    return <Skeleton className="m-6 h-10 w-40" />;
  }
  // A failed refetch keeps the old data, which must not stay on screen once access is lost.
  const lostAccess = [403, 404].includes(apiErrorStatus(conv.error) ?? 0);
  if (!conv.data || lostAccess) {
    return <div className="p-6 text-sm text-muted-foreground">Conversation not found.</div>;
  }

  const name =
    conv.data.contact.name ?? conv.data.contact.profileName ?? formatPhone(conv.data.contact.waId);
  const number = numbers.data?.find((n) => n.id === conv.data.whatsappNumberId);

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <div className="flex items-center gap-3">
          <Avatar>
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
          <div>
            <div className="text-sm font-semibold">{name}</div>
            <div className="text-xs text-muted-foreground">{formatPhone(conv.data.contact.waId)}</div>
            {number && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Phone className="h-3 w-3 shrink-0" />
                Your number: {numberLabel(number)}
              </div>
            )}
          </div>
          {conv.data.assignment && (
            <Badge variant="muted" className="ml-2">
              Assigned to {conv.data.assignment.userName}
            </Badge>
          )}
          {conv.data.status === 'RESOLVED' && <Badge variant="success">Resolved</Badge>}
        </div>
        <div className="flex items-center gap-2">
          <AssignmentControl conversation={conv.data} />
          <Button size="sm" variant="outline" onClick={() => resolve.mutate()}>
            {conv.data.status === 'RESOLVED' ? 'Reopen' : 'Resolve'}
          </Button>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-6">
        {messages.isLoading &&
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-1/2" />)}
        {messages.data?.map((m) => (
          <MessageBubble key={m.id} message={m} getNewMediaUrl={getNewMediaUrl} />
        ))}
      </div>

      <Composer
        conversationId={conversationId}
        disabled={conv.data.status === 'RESOLVED'}
      />
    </section>
  );
}

function MessageBubble({
  message,
  getNewMediaUrl,
}: {
  message: Message;
  getNewMediaUrl: (messageId: string, failedUrl: string) => Promise<string | null>;
}): JSX.Element {
  const outbound = message.direction === 'OUTBOUND';
  return (
    <div className={cn('flex', outbound ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[70%] rounded-2xl px-4 py-2 text-sm shadow-sm',
          outbound ? 'bg-primary text-primary-foreground' : 'bg-card',
        )}
      >
        {hasMedia(message) && <MessageMedia message={message} getNewUrl={getNewMediaUrl} />}
        {message.text ? (
          message.text
        ) : hasMedia(message) ? null : (
          <em className="text-xs opacity-70">{message.label ?? 'Unsupported message'}</em>
        )}
        <div
          className={cn(
            'mt-1 flex items-center gap-1 text-[10px]',
            outbound ? 'text-primary-foreground/80' : 'text-muted-foreground',
          )}
        >
          <span>{format(new Date(message.createdAt), 'HH:mm')}</span>
          {outbound && <StatusIcon status={message.status} />}
        </div>
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: MessageStatus }): JSX.Element {
  switch (status) {
    case 'PENDING':
      return <Clock className="h-3 w-3" />;
    case 'SENT':
      return <Check className="h-3 w-3" />;
    case 'DELIVERED':
      return <CheckCheck className="h-3 w-3" />;
    case 'READ':
      return <CheckCheck className="h-3 w-3 text-sky-200" />;
    case 'FAILED':
      return <X className="h-3 w-3 text-destructive" />;
  }
}

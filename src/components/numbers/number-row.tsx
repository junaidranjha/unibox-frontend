'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { SectionRow } from '@/components/dashboard/section';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { NumberName, SimMark } from '@/components/ui/number-mark';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { membersApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { plural } from '@/lib/format';
import { useAutoMessagesOn } from '@/lib/hooks/use-auto-messages';
import { useFreeReplies } from '@/lib/hooks/use-free-replies';
import { useNumberName } from '@/lib/hooks/use-inbox-data';
import { useMedia } from '@/lib/hooks/use-media';
import { useCanFix, useReader } from '@/lib/hooks/use-number-problems';
import { useNow } from '@/lib/hooks/use-now';
import { freeLine } from '@/lib/free-replies';
import {
  doubtLine,
  fixLabel,
  gapLine,
  isDoubted,
  isShutOut,
  isWorking,
  lastMessage,
  outageOf,
  shutOutWords,
  sinceLine,
  stateLabel,
  testLabel,
  whoActs,
  whyLost,
} from '@/lib/number-problems';
import { importLine, whyUnlinked } from '@/lib/phone-app';
import { ONE_COLUMN, useUiStore } from '@/lib/stores/ui.store';
import { cn, formatPhone } from '@/lib/utils';
import { openText } from '@/lib/working-hours';
import { NUMBER_COLORS, type NumberColor, type WhatsAppNumber } from '@/types/api';
import { ProgressBar } from './connect-phone-app-dialog';

const KIND = { META: 'Meta', THREESIXTYDIALOG: '360dialog', UNOFFICIAL: 'QR code' } as const;
const COLOR_NAMES: Record<NumberColor, string> = {
  BLUE: 'Blue',
  PURPLE: 'Purple',
  ORANGE: 'Orange',
  PINK: 'Pink',
  CYAN: 'Cyan',
  BROWN: 'Brown',
  INDIGO: 'Indigo',
  SLATE: 'Slate',
};

export type NumberDialog = 'reconnect' | 'rename' | 'people' | 'import' | 'disconnect' | 'turn-off' | 'remove';

export function NumberRow({
  number: n,
  canManage,
  onOpen,
}: {
  number: WhatsAppNumber;
  canManage: boolean;
  onOpen: (dialog: NumberDialog) => void;
}): JSX.Element {
  const qc = useQueryClient();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const linked = n.provider === 'UNOFFICIAL';
  const { phoneApp } = n;
  const reconnectable = useCanFix()(n);
  const reader = useReader()(n);
  const outage = outageOf(n);
  const next = reconnectable ? 'Press Reconnect to try again.' : canManage ? undefined : 'Ask an admin to reconnect it.';
  const name = useNumberName(n);
  const now = useNow();
  const copying = phoneApp && n.isConnected ? importLine(phoneApp, now) : null;
  const missing = n.gap && n.isConnected && n.isActive ? gapLine(n.gap, n, reader) : null;
  // Owners and admins can always use it, so only agents are counted.
  const members = useQuery({ queryKey: ['members'], queryFn: membersApi.list, enabled: canManage });
  const agents = members.data?.filter((m) => m.role === 'AGENT' && n.assignedUserIds.includes(m.userId)).length;

  const update = useMutation({
    mutationFn: (body: { color?: NumberColor; isActive?: boolean }) => numbersApi.update(n.id, body),
    onSuccess: (saved) =>
      qc.setQueryData<WhatsAppNumber[]>(['whatsapp-numbers'], (all) =>
        all?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)),
      ),
    onError: (err) => toast.error(apiErrorMessage(err, 'That was not saved. Try again.')),
    onSettled: () => qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] }),
  });
  const importChats = useMutation({
    mutationFn: () => numbersApi.syncHistory(n.id),
    onSuccess: () => {
      toast.success('Older chats are being added. This can take a few minutes.');
      [5, 20, 45, 90].forEach((s) =>
        setTimeout(() => void qc.invalidateQueries({ queryKey: ['conversations'] }), s * 1000),
      );
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Older chats could not be added. Try again.')),
  });

  const setTesting = useUiStore((s) => s.setTesting);
  const setFreeOf = useUiStore((s) => s.setFreeOf);
  const freeReplies = useFreeReplies();
  const isPhone = useMedia(ONE_COLUMN);
  const free = n.isActive ? freeReplies.of(n) : null;
  const test = testLabel(n, reader);
  const doubt = doubtLine(n, reader);
  const buttons = (reconnectable || test) && (
    <>
      {reconnectable && (
        <Button variant="outline" onClick={() => onOpen('reconnect')}>
          {fixLabel(n)}
        </Button>
      )}
      {test && (
        <Button variant="outline" onClick={() => setTesting(n.id)}>
          {test}
        </Button>
      )}
    </>
  );

  // Only numbers for which we send them ourselves.
  const sendsHere = useAutoMessagesOn() && !linked && !phoneApp && n.hours;
  const autos = sendsHere
    ? [sendsHere.welcome.isOn && 'welcome', sendsHere.isOn && sendsHere.away.isOn && 'away'].filter(Boolean)
    : [];
  const autoText = autos.length > 0 && `, ${autos.join(' and ')} message on`;

  const hoursPage = `/numbers/${n.id}/hours`;
  const mark = <SimMark detailed className="!h-6 !w-5" />;
  return (
    <SectionRow data-color={n.color}>
      {canManage ? (
        <Popover open={asking} onOpenChange={setAsking}>
          <PopoverTrigger asChild>
            <IconButton
              label={`Colour of ${name}: ${COLOR_NAMES[n.color]}`}
              className="touch-target max-sm:-mt-1 max-sm:self-start !text-[var(--n)]"
            >
              {mark}
            </IconButton>
          </PopoverTrigger>
          <PopoverContent align="start" className="!min-w-0">
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="Colour">
              {NUMBER_COLORS.map((color) => (
                <PopoverClose asChild key={color}>
                  <IconButton
                    label={COLOR_NAMES[color]}
                    data-color={color}
                    aria-pressed={n.color === color}
                    className="!h-10 !w-10 !text-[var(--n)]"
                    onClick={() => color !== n.color && update.mutate({ color })}
                  >
                    {mark}
                  </IconButton>
                </PopoverClose>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      ) : (
        <span className="flex w-7 justify-center text-[var(--n)] max-sm:self-start">{mark}</span>
      )}

      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">
          <NumberName number={n} phoneShown="always" />
        </div>
        <NumberState number={n} className="my-0.5 flex sm:hidden" />
        <div className="soft flex flex-wrap gap-x-2 text-xs">
          <span className="digits whitespace-nowrap">{formatPhone(n.displayPhone)}</span>
          <span>{phoneApp ? 'Also on the phone' : KIND[n.provider]}</span>
          {canManage && (
            <span>
              {agents === undefined ? '' : agents === 0 ? 'Owners and admins only' : plural(agents, 'agent')}
            </span>
          )}
        </div>
        {outage && (
          <p className="mt-0.5 text-pretty text-xs">
            {/* What is said about a test has its own time. */}
            {!isDoubted(outage) && <b className="font-semibold">{sinceLine(outage, now)} </b>}
            {whyLost(n, outage, reader)} Your chats are safe here. {whoActs(n, outage, reader)}
          </p>
        )}
        {missing && <p className="mt-0.5 text-pretty text-xs">{missing}</p>}
        {!outage && isShutOut(n, reader) && (
          <p className="mt-0.5 text-pretty text-xs">Its chats stay here. {shutOutWords(reader)}</p>
        )}
        {!outage && phoneApp && n.isActive && !n.isConnected && (
          <p className="mt-0.5 text-pretty text-xs">{whyUnlinked(phoneApp, next)}</p>
        )}
        {!outage && n.provider === 'META' && !phoneApp && n.isActive && !n.isConnected && (
          <p className="mt-0.5 text-pretty text-xs">
            {n.metaLink === 'TOKEN_REFUSED' ? (
              <>
                Meta no longer accepts the access token, so nobody can reply from here.{' '}
                {canManage ? 'Press Reconnect to paste a new one.' : 'Ask an admin to reconnect it.'}
              </>
            ) : (
              <>
                Its messages do not arrive here yet.{' '}
                {canManage ? 'Press Reconnect to see what is left to do.' : 'Ask an admin to reconnect it.'}
              </>
            )}
          </p>
        )}
        {copying && (
          <div className="mt-1 text-xs">
            {/* While it brings the missed messages, the line above says so. */}
            {!(missing && copying.busy) && (
              <p className={cn('digits text-pretty', copying.problem && 'font-medium text-[var(--bad)]')}>
                {copying.text}
              </p>
            )}
            {phoneApp?.historyState === 'RUNNING' && <ProgressBar value={phoneApp.progress} />}
            {canManage && !copying.busy && copying.hint && (
              <Button variant="outline" className="mt-2" onClick={() => onOpen('import')}>
                See what to do
              </Button>
            )}
          </div>
        )}
        <div className="facts">
          {doubt ? (
            <p className="digits text-pretty font-medium">{doubt}</p>
          ) : (
            n.isConnected && lastMessage(n, now) && <p className="soft digits">{lastMessage(n, now)}</p>
          )}
          {free === undefined || free?.state === 'UNKNOWN' ? (
            (free || freeReplies.isFailed) && <p className="soft">Free replies: not counted right now</p>
          ) : free ? (
            <button
              type="button"
              className={cn('fact digits', free.state === 'FINE' && 'phone-hidden')}
              data-strong={free.state === 'LOW' || free.state === 'ENDING' || free.state === 'OUT' ? '' : undefined}
              data-bad={free.state === 'REFUSED' ? '' : undefined}
              onClick={() => setFreeOf(n.id)}
            >
              <span className="sr-only">{name}, </span>
              <span>{freeLine(free, isPhone)}</span>
              <ChevronRight aria-hidden="true" />
            </button>
          ) : null}
          {n.hours !== undefined && (
            <Link href={hoursPage} className={cn('fact', !n.hours?.isOn && !autoText && 'phone-hidden')}>
              <span className="sr-only">{name}, </span>
              <span>
                Working hours: {openText(n.hours, now)}
                {autoText}
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          )}
        </div>
        {buttons && <div className="mt-2 flex flex-wrap gap-2 sm:hidden">{buttons}</div>}
      </div>

      <NumberState number={n} className="hidden sm:flex" />
      {buttons && <div className="hidden flex-none gap-2 sm:flex">{buttons}</div>}
      {canManage && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              label={`More for ${name}`}
              data-menu-of={n.id}
              className="touch-target max-sm:-mt-1 max-sm:self-start"
            >
              <Ellipsis className="h-4 w-4" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpen('people')}>Choose who can use it…</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpen('rename')}>Rename…</DropdownMenuItem>
            {n.hours !== undefined && (
              <DropdownMenuItem onSelect={() => router.push(hoursPage)}>Hours and messages…</DropdownMenuItem>
            )}
            {free && <DropdownMenuItem onSelect={() => setFreeOf(n.id)}>Free replies…</DropdownMenuItem>}
            {linked && n.isActive && n.isConnected && (
              <DropdownMenuItem onSelect={() => importChats.mutate()}>Add older chats</DropdownMenuItem>
            )}
            {phoneApp && (
              <DropdownMenuItem onSelect={() => onOpen('import')}>Older chats and names…</DropdownMenuItem>
            )}
            {phoneApp && n.isConnected && (
              <DropdownMenuItem onSelect={() => onOpen('disconnect')}>Disconnect…</DropdownMenuItem>
            )}
            <DropdownMenuItem
              onSelect={() => (n.isActive ? onOpen('turn-off') : update.mutate({ isActive: true }))}
            >
              {n.isActive ? 'Turn off…' : 'Turn on'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem danger onSelect={() => onOpen('remove')}>
              Delete number and chats…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </SectionRow>
  );
}

function NumberState({ number: n, className }: { number: WhatsAppNumber; className: string }): JSX.Element {
  const [text, color] = !n.isActive
    ? ['Turned off', 'var(--soft)']
    : isWorking(n)
      ? ['Connected', 'var(--brand)']
      : [stateLabel(n), 'var(--bad)'];
  return (
    <span className={cn('items-center gap-1.5 whitespace-nowrap text-xs font-medium', className)} style={{ color }}>
      <span className="h-[7px] w-[7px] rounded-full bg-current" aria-hidden="true" />
      {text}
    </span>
  );
}

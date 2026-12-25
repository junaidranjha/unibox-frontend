'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ellipsis } from 'lucide-react';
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
import { SimMark } from '@/components/ui/number-mark';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { membersApi, numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { plural } from '@/lib/format';
import { cn, formatPhone } from '@/lib/utils';
import { NUMBER_COLORS, type NumberColor, type WhatsAppNumber } from '@/types/api';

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

export type NumberDialog = 'reconnect' | 'rename' | 'people' | 'turn-off' | 'remove';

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
  const [asking, setAsking] = useState(false);
  const linked = n.provider === 'UNOFFICIAL';
  // Owners and admins can always use it, so only agents are counted.
  const members = useQuery({ queryKey: ['members'], queryFn: membersApi.list, enabled: canManage });
  const agents = members.data?.filter((m) => m.role === 'AGENT' && n.assignedUserIds.includes(m.userId)).length;

  const update = useMutation({
    mutationFn: (body: { color?: NumberColor; isActive?: boolean }) => numbersApi.update(n.id, body),
    onSuccess: (saved) =>
      qc.setQueryData<WhatsAppNumber[]>(['whatsapp-numbers'], (all) =>
        all?.map((x) => (x.id === saved.id ? saved : x)),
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

  const mark = <SimMark detailed className="!h-6 !w-5" />;
  return (
    <SectionRow data-color={n.color}>
      {canManage ? (
        <Popover open={asking} onOpenChange={setAsking}>
          <PopoverTrigger asChild>
            <IconButton label={`Colour of ${n.displayName}: ${COLOR_NAMES[n.color]}`} className="!text-[var(--n)]">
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
        <span className="flex w-7 justify-center text-[var(--n)]">{mark}</span>
      )}

      <div className="min-w-0 flex-1">
        <div className="cut text-sm font-semibold" title={n.displayName}>
          {n.displayName}
        </div>
        <NumberState number={n} className="my-0.5 flex sm:hidden" />
        <div className="soft flex flex-wrap gap-x-2 text-xs">
          <span className="digits whitespace-nowrap">{formatPhone(n.displayPhone)}</span>
          <span>{KIND[n.provider]}</span>
          {canManage && (
            <span>
              {agents === undefined ? '' : agents === 0 ? 'Owners and admins only' : plural(agents, 'agent')}
            </span>
          )}
        </div>
      </div>

      <NumberState number={n} className="hidden sm:flex" />
      {canManage && linked && n.isActive && !n.isConnected && (
        <Button size="sm" onClick={() => onOpen('reconnect')}>
          Connect
        </Button>
      )}
      {canManage && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={`More for ${n.displayName}`}>
              <Ellipsis className="h-4 w-4" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpen('people')}>Choose who can use it…</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpen('rename')}>Rename…</DropdownMenuItem>
            {linked && n.isActive && n.isConnected && (
              <DropdownMenuItem onSelect={() => importChats.mutate()}>Add older chats</DropdownMenuItem>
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
    : n.isConnected
      ? ['Connected', 'var(--brand)']
      : ['Not connected', 'var(--bad)'];
  return (
    <span className={cn('items-center gap-1.5 whitespace-nowrap text-xs font-medium', className)} style={{ color }}>
      <span className="h-[7px] w-[7px] rounded-full bg-current" aria-hidden="true" />
      {text}
    </span>
  );
}

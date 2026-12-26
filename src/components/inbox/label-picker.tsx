'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { patchConversation, refetchLists } from '@/lib/api/conversations';
import { conversationsApi, labelsApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { cn } from '@/lib/utils';
import type { Conversation, Label } from '@/types/api';

const MAX_NAME = 40;

/** The labels of a chat, with a way to add, create and take off labels. */
export function LabelPicker({ conversation }: { conversation: Conversation }): JSX.Element {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const all = useQuery({ queryKey: ['labels'], queryFn: labelsApi.list, enabled: open });
  const { id, labels } = conversation;
  const typed = name.trim();
  const shown = all.data?.filter((l) => l.name.toLowerCase().includes(typed.toLowerCase())) ?? [];
  const exists = all.data?.some((l) => l.name.toLowerCase() === typed.toLowerCase());

  const onError = (err: unknown): void => {
    toast.error(apiErrorMessage(err, 'Could not change the labels. Try again.'));
    void qc.invalidateQueries({ queryKey: ['conversation', id] });
    refetchLists(qc);
  };
  const toggle = useMutation({
    mutationFn: ({ label, on }: { label: Label; on: boolean }) =>
      on ? conversationsApi.addLabel(id, label.id) : conversationsApi.removeLabel(id, label.id),
    onMutate: ({ label, on }) => {
      const others = labels.filter((l) => l.id !== label.id);
      patchConversation(qc, id, {
        labels: on ? [...others, label].sort((a, b) => a.name.localeCompare(b.name)) : others,
      });
    },
    onError,
  });
  const create = useMutation({
    mutationFn: () => labelsApi.create(typed),
    onSuccess: (label) => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['labels'] });
      toggle.mutate({ label, on: true });
    },
    onError,
  });

  return (
    <div className="mx-2.5 flex flex-wrap gap-1.5">
      {labels.map((label) => (
        <span key={label.id} className="label-chip">
          <span className="cut">{label.name}</span>
          <button
            type="button"
            aria-label={`Remove label ${label.name}`}
            title={`Remove label ${label.name}`}
            onClick={() => toggle.mutate({ label, on: false })}
          >
            <X />
          </button>
        </span>
      ))}
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setName('');
        }}
      >
        <PopoverTrigger asChild>
          <button type="button" className="label-chip !gap-1 !px-2 font-medium text-primary">
            <Plus aria-hidden="true" /> Add label
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[220px]" aria-label="Labels">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const match = all.data?.find((l) => l.name.toLowerCase() === typed.toLowerCase());
              if (match) toggle.mutate({ label: match, on: true });
              else if (typed && !create.isPending) create.mutate();
              if (match) setName('');
            }}
          >
            <input
              value={name}
              maxLength={MAX_NAME}
              placeholder="Find or create a label"
              aria-label="Find or create a label"
              className="mb-1 h-8 touch:h-10 touch:text-base w-full rounded-lg bg-[var(--fill)] px-2.5"
              onChange={(e) => setName(e.target.value)}
            />
            <div className="thin-scroll max-h-[220px] overflow-y-auto">
              {shown.map((label) => {
                const on = labels.some((l) => l.id === label.id);
                return (
                  <button
                    key={label.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    className="menu-item"
                    onClick={() => toggle.mutate({ label, on: !on })}
                  >
                    <Check className={cn(!on && 'invisible')} strokeWidth={2.4} />
                    <span className="cut">{label.name}</span>
                  </button>
                );
              })}
              {all.isError && <p className="soft px-2 py-1">Labels did not load. Try again.</p>}
              {all.isSuccess && !typed && shown.length === 0 && (
                <p className="soft px-2 py-1">No labels yet. Type a name to create the first one.</p>
              )}
              {all.isSuccess && typed && !exists && (
                <button type="submit" className="menu-item" disabled={create.isPending}>
                  <Plus /> <span className="cut">Create “{typed}”</span>
                </button>
              )}
            </div>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}

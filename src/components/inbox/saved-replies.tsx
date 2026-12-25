'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { savedRepliesApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import type { SavedReply } from '@/types/api';

const MAX_TEXT = 4096;

/** Texts the team uses often. Choosing one puts it in the reply box; it is never sent by itself. */
export function SavedRepliesMenu({ onPick }: { onPick: (text: string) => void }): JSX.Element {
  const [open, setOpen] = useState(false);
  /** Then the cursor goes back to the text instead of to this button. */
  const picked = useRef(false);
  const [editing, setEditing] = useState<SavedReply | 'new' | null>(null);
  const replies = useQuery({
    queryKey: ['saved-replies'],
    queryFn: savedRepliesApi.list,
    enabled: open,
  });

  function edit(reply: SavedReply | 'new'): void {
    setOpen(false);
    setEditing(reply);
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <IconButton label="Saved replies">
            <Zap className="h-4 w-4" />
          </IconButton>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Saved replies"
          className="w-[320px]"
          onCloseAutoFocus={(e) => {
            if (picked.current) e.preventDefault();
            picked.current = false;
          }}
        >
          <div className="menu-title">Saved replies</div>
          <div className="thin-scroll max-h-[260px] overflow-y-auto">
            {replies.isPending && <p className="soft px-2 py-1">Loading…</p>}
            {replies.isError && <p className="soft px-2 py-1">Saved replies did not load. Try again.</p>}
            {replies.data?.length === 0 && (
              <p className="soft px-2 pb-2 pt-1">Save texts you send often, such as your opening hours.</p>
            )}
            {replies.data?.map((r) => (
              <div key={r.id} className="flex items-center">
                <button
                  type="button"
                  className="menu-item min-w-0 !block !py-1.5"
                  onClick={() => {
                    setOpen(false);
                    picked.current = true;
                    onPick(r.text);
                  }}
                >
                  <span className="cut font-medium" dir="auto">
                    {r.title}
                  </span>
                  <span className="cut text-xs opacity-80" dir="auto">
                    {r.text}
                  </span>
                </button>
                {r.canEdit && (
                  <IconButton label={`Edit ${r.title}`} onClick={() => edit(r)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </IconButton>
                )}
              </div>
            ))}
          </div>
          <div className="menu-line" />
          <button type="button" className="menu-item" onClick={() => edit('new')}>
            <Plus /> New saved reply
          </button>
        </PopoverContent>
      </Popover>
      {editing && (
        <SavedReplyDialog reply={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function SavedReplyDialog({ reply, onClose }: { reply: SavedReply | null; onClose: () => void }): JSX.Element {
  const qc = useQueryClient();
  const [title, setTitle] = useState(reply?.title ?? '');
  const [text, setText] = useState(reply?.text ?? '');
  const tooLong = text.trim().length - MAX_TEXT;
  const done = (message: string) => () => {
    void qc.invalidateQueries({ queryKey: ['saved-replies'] });
    toast.success(message);
    onClose();
  };
  const onError = (err: unknown): void => void toast.error(apiErrorMessage(err, 'Could not save it. Try again.'));

  const save = useMutation({
    mutationFn: () => {
      const body = { title: title.trim(), text: text.trim() };
      return reply ? savedRepliesApi.update(reply.id, body) : savedRepliesApi.create(body);
    },
    onSuccess: done('Saved reply stored'),
    onError,
  });
  const remove = useMutation({
    mutationFn: () => savedRepliesApi.remove(reply!.id),
    onSuccess: done('Saved reply deleted'),
    onError,
  });
  const busy = save.isPending || remove.isPending;

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          document.getElementById('message-text')?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{reply ? 'Edit saved reply' : 'New saved reply'}</DialogTitle>
          <DialogDescription>Everyone in your team can use it.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="reply-title">Name</Label>
            <Input
              id="reply-title"
              value={title}
              maxLength={80}
              placeholder="Opening hours"
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reply-text">Text</Label>
            <textarea
              id="reply-text"
              rows={5}
              value={text}
              className="w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              aria-describedby="reply-text-error"
              onChange={(e) => setText(e.target.value)}
            />
            <p id="reply-text-error" role="status" className="text-xs text-destructive">
              {tooLong > 0 && `${tooLong} characters too many for one WhatsApp message.`}
            </p>
          </div>
          <DialogFooter>
            {reply && (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive sm:mr-auto"
                disabled={busy}
                onClick={() => remove.mutate()}
              >
                Delete
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !title.trim() || !text.trim() || tooLong > 0}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

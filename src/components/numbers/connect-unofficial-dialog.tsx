'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { numbersApi } from '@/lib/api/endpoints';
import type { HistoryStatus } from '@/types/api';

const schema = z.object({
  displayName: z.string().min(1),
  displayPhone: z.string().min(5),
});
type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Unofficial (self-hosted gateway) connect flow.
 *
 * Stages:
 *   1. form     — collect displayName + displayPhone, POST /unofficial/connect
 *   2. qr       — poll /:id/connection every 2.5s; render the QR for the user to scan
 *   3. syncing  — once connected, call /:id/history-sync and poll /:id/history-status
 *                 (plus live socket updates). Show a progress bar.
 *   4. done     — status=COMPLETE → close the dialog; chats are now in the inbox
 */
export function ConnectUnofficialDialog({ open, onOpenChange }: Props): JSX.Element {
  const qc = useQueryClient();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const [numberId, setNumberId] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [stage, setStage] = useState<'form' | 'qr' | 'syncing'>('form');

  const reset = (): void => {
    setNumberId(null);
    setPairingCode(null);
    setStage('form');
    form.reset();
  };

  const connect = useMutation({
    mutationFn: numbersApi.connectUnofficial,
    onSuccess: (number) => {
      setNumberId(number.id);
      setStage('qr');
      qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
    },
    onError: (err: unknown) => {
      const message =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        String((err as any)?.response?.data?.message ?? 'Could not start connection');
      toast.error(message);
    },
  });

  // Stage 2 — poll link status while the session isn't ready yet.
  const { data: status } = useQuery({
    queryKey: ['unofficial-connection', numberId],
    queryFn: () => numbersApi.connectionStatus(numberId as string),
    enabled: open && !!numberId && stage === 'qr',
    refetchInterval: (query) => (query.state.data?.connected ? false : 2500),
  });

  // Fire the history-sync trigger the first time we see the session go ready.
  const startSync = useMutation({
    mutationFn: () => numbersApi.startHistorySync(numberId as string),
    onError: (err: unknown) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const message = String((err as any)?.response?.data?.message ?? 'Could not start history sync');
      toast.error(message);
    },
  });

  useEffect(() => {
    if (stage === 'qr' && status?.connected) {
      setStage('syncing');
      // Fire-and-forget the trigger. The status polling below reflects progress; the mutation
      // itself only enqueues. If it fails (e.g. the webhook already queued one), we still show
      // progress because the worker runs regardless.
      startSync.mutate(undefined, {
        onError: () => {
          // Already queued by the webhook is fine — ignore.
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.connected, stage]);

  // Stage 3 — poll history-status. The socket pushes progress too; polling is a safety net.
  const { data: history } = useQuery<HistoryStatus>({
    queryKey: ['history-status', numberId],
    queryFn: () => numbersApi.historyStatus(numberId as string),
    enabled: open && !!numberId && stage === 'syncing',
    refetchInterval: (query) => {
      const s = query.state.data?.status;
      if (!s) return 2000;
      return s === 'COMPLETE' || s === 'FAILED' || s === 'CANCELLED' ? false : 2000;
    },
  });

  // Stage 4 — close the dialog on COMPLETE.
  useEffect(() => {
    if (!history) return;
    if (history.status === 'COMPLETE') {
      toast.success(
        history.chatsDone > 0
          ? `Synced ${history.chatsDone.toLocaleString()} chats (${history.messagesImported.toLocaleString()} messages).`
          : 'WhatsApp number connected.',
      );
      qc.invalidateQueries({ queryKey: ['whatsapp-numbers'] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
      reset();
      onOpenChange(false);
    } else if (history.status === 'FAILED') {
      toast.error(`History sync failed: ${history.error ?? 'unknown error'}`);
      // Leave the dialog open so the user sees the message; they can close it manually.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history?.status]);

  const pairing = useMutation({
    mutationFn: () =>
      numbersApi.requestPairingCode(numberId as string, form.getValues('displayPhone').replace(/\D/g, '')),
    onSuccess: (res) => setPairingCode(res.pairingCode),
    onError: () => toast.error('Could not get a pairing code'),
  });

  const handleOpenChange = (next: boolean): void => {
    if (!next) reset();
    onOpenChange(next);
  };

  const statusLabel = status?.status ?? 'starting';
  const chatsTotal = history?.chatsTotal;
  const chatsDone = history?.chatsDone ?? 0;
  const messagesImported = history?.messagesImported ?? 0;
  const progressPct =
    chatsTotal && chatsTotal > 0 ? Math.min(100, Math.round((chatsDone / chatsTotal) * 100)) : 0;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {stage === 'syncing' ? 'Syncing your chat history' : 'Connect via QR code'}
          </DialogTitle>
          <DialogDescription>
            {stage === 'syncing'
              ? 'We’re pulling your existing WhatsApp chats and messages into Unibox. This runs once per number and can take a few minutes.'
              : 'No Meta account needed — link a number by scanning a QR in WhatsApp.'}
          </DialogDescription>
        </DialogHeader>

        {stage === 'form' && (
          <form
            className="space-y-3"
            onSubmit={form.handleSubmit((v) => connect.mutate(v))}
          >
            <div className="space-y-1">
              <Label htmlFor="displayName">Display name</Label>
              <Input id="displayName" placeholder="e.g. Personal" {...form.register('displayName')} />
              {form.formState.errors.displayName && (
                <p className="text-xs text-destructive">Required</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="displayPhone">Phone (E.164)</Label>
              <Input id="displayPhone" placeholder="+14155550123" {...form.register('displayPhone')} />
              {form.formState.errors.displayPhone && (
                <p className="text-xs text-destructive">Required</p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={connect.isPending}>
                {connect.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Continue
              </Button>
            </DialogFooter>
          </form>
        )}

        {stage === 'qr' && (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-3">
              {status?.qrCode ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={status.qrCode}
                  alt="WhatsApp QR code"
                  className="h-56 w-56 rounded-md border bg-white p-2"
                />
              ) : (
                <div className="flex h-56 w-56 flex-col items-center justify-center gap-2 rounded-md border text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin" />
                  <span className="text-xs capitalize">{statusLabel.replace(/_/g, ' ')}…</span>
                </div>
              )}
              <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
                <li>Open WhatsApp on the phone for this number.</li>
                <li>Go to Settings → Linked Devices → Link a device.</li>
                <li>Scan this code. It refreshes automatically.</li>
              </ol>
            </div>

            {pairingCode ? (
              <p className="text-center text-sm">
                Pairing code:{' '}
                <span className="font-mono font-semibold tracking-widest">{pairingCode}</span>
              </p>
            ) : (
              <div className="text-center">
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  onClick={() => pairing.mutate()}
                  disabled={pairing.isPending}
                >
                  Can&apos;t scan? Use a pairing code instead
                </button>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Close
              </Button>
            </DialogFooter>
          </div>
        )}

        {stage === 'syncing' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-md border bg-muted/30 p-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-600" />
              <div className="text-sm">
                <p className="font-medium">WhatsApp number linked</p>
                <p className="text-xs text-muted-foreground">
                  Now pulling your existing chats. Don&apos;t close this window — it&apos;ll close
                  automatically when the sync completes.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {history?.status === 'PENDING' && 'Waiting for worker…'}
                  {history?.status === 'RUNNING' &&
                    (chatsTotal
                      ? `Chat ${chatsDone.toLocaleString()} of ${chatsTotal.toLocaleString()}`
                      : 'Discovering chats…')}
                  {history?.status === 'FAILED' && (
                    <span className="text-destructive">Failed: {history.error ?? 'unknown error'}</span>
                  )}
                  {!history?.status && 'Starting…'}
                </span>
                <span>{messagesImported.toLocaleString()} messages imported</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={
                    history?.status === 'FAILED'
                      ? 'h-full bg-destructive transition-all'
                      : 'h-full bg-primary transition-all'
                  }
                  style={{ width: chatsTotal ? `${progressPct}%` : '100%' }}
                />
              </div>
              {chatsTotal && history?.status === 'RUNNING' && (
                <p className="text-right text-xs text-muted-foreground">{progressPct}%</p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {history?.status === 'COMPLETE' || history?.status === 'FAILED' ? 'Close' : 'Hide'}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

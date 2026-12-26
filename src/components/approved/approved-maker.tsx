'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, startOnTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { colorOf, NumberTag } from '@/components/ui/number-mark';
import { Problem } from '@/components/ui/problem';
import { Select } from '@/components/ui/select';
import { approvedApi } from '@/lib/api/endpoints';
import { apiErrorMessage, SERVER_PROBLEM } from '@/lib/api/errors';
import { refusalWords, rowOf, sayOf } from '@/lib/approved';
import { blanksOf, LANGUAGES, piecesOf, problemWith, sameWords, warningWith } from '@/lib/approved-text';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { usePutApproved } from '@/lib/hooks/use-approved';
import { cn } from '@/lib/utils';
import type { ApprovedMessage, ApprovedMessages, WhatsAppNumber } from '@/types/api';

/** What the form starts with. */
export interface MakerStart {
  wabaId: string | null;
  name: string;
  text: string;
  language: string;
  examples: Record<string, string>;
  /** Changes this one, instead of making a new one. */
  editing?: ApprovedMessage;
  /** A copy keeps it, and with it WhatsApp's button. */
  purpose: ApprovedMessage['purpose'];
}

/** A new message that was not finished, until the page is reloaded. */
let kept: { owner: string; form: MakerStart } | null = null;
export const KEPT_TOAST = 'kept-message';
export const keptMessage = (owner: string): MakerStart | null => (kept?.owner === owner ? kept.form : null);

const ADD = ['First name', 'Date', 'Time', 'Other'];
const NAME_IT = 'Name it';
const TITLES: Partial<Record<ApprovedMessage['state'], string>> = { refused: 'Fix', draft: 'Read', decide: 'Change' };

interface Props {
  start: MakerStart;
  /** Who is signed in, and where. An unfinished message is only for them. */
  owner: string;
  accounts: ApprovedMessages['accounts'];
  numbers: WhatsAppNumber[];
  onClose: () => void;
  /** Where the keyboard goes when neither the button nor the message is there any more. */
  toTitle: () => HTMLElement | null;
}

export function ApprovedMaker({ start, owner, accounts, numbers, onClose, toTitle }: Props): JSX.Element {
  const [form, setForm] = useState(start);
  const [hasTried, setTried] = useState(false);
  /** Only speak up about a half-written text once it was fine before. */
  const [wasFine, setWasFine] = useState(false);
  const qc = useQueryClient();
  const put = usePutApproved();
  const fields = useRef<HTMLFormElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const select = useRef<[number, number] | null>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const saved = useRef<string | null>(null);

  const { editing, wabaId, purpose } = form;
  const isAd = purpose === 'FIRST_MESSAGE';
  const name = form.name.trim();
  const text = form.text.trim();
  const blanks = blanksOf(text);
  const isMissing = (blank: string): boolean => !form.examples[blank]?.trim();
  const problem = problemWith(text) ?? twinProblem(form, accounts);
  const number = numbers.find((n) => n.wabaId === wabaId);

  const send = useMutation({
    mutationFn: () => {
      const examples = Object.fromEntries(blanks.map((b) => [b, form.examples[b].trim()]));
      const body = { name, text, language: form.language, examples, asAdvertising: isAd };
      return editing ? approvedApi.resend(editing.id, body) : approvedApi.create({ ...body, wabaId: wabaId!, purpose });
    },
    onSuccess: (message) => {
      put(message.id, message, wabaId!);
      saved.current = message.id;
      if (isNew) kept = null;
      onClose();
      if (message.state === 'sending') sayOf(message.id, `WhatsApp did not answer. We look every few minutes whether it has “${name}”.`);
      else if (message.state === 'waiting') sayOf(message.id, `WhatsApp is reading “${name}”. This can take up to 24 hours.`);
    },
    onError: () => void qc.invalidateQueries({ queryKey: ['approved-messages'] }), // perhaps somebody was faster
  });
  const sendOnce = useSubmitOnce(send);
  // While this one is being sent, the list may already show that.
  const overtaken = editing && !send.isPending && !send.isSuccess ? overtakenBy(editing, accounts) : null;
  const tried = hasTried && !overtaken; // there is nothing left to correct then
  useLayoutEffect(() => {
    // The button that sends is gone, and took the keyboard with it.
    if (overtaken && document.activeElement === document.body) closer.current?.focus();
  }, [overtaken]);

  const isNew = !editing;
  function change(next: Partial<MakerStart>): void {
    const all = { ...form, ...next };
    setForm(all);
    if (isNew) kept = { owner, form: all };
    if (all.text.trim() && !problemWith(all.text) && !twinProblem(all, accounts)) setWasFine(true);
    if (send.isError) send.reset();
  }

  function close(): void {
    if (send.isPending) return;
    if (isNew) {
      if (name || text) toast('Your message is kept. “New message” opens it again.', { id: KEPT_TOAST });
      else kept = null;
    }
    onClose();
  }

  function submit(): void {
    if (send.isPending || overtaken) return;
    setTried(true);
    const missing = blanks.findIndex(isMissing);
    const bad = !wabaId ? 'account' : !name ? 'name' : !text || problem ? 'text' : missing >= 0 ? `example-${missing}` : null;
    if (!bad) return sendOnce();
    const field = fields.current?.querySelector<HTMLElement>(`[data-field="${bad}"]`);
    field?.focus();
    field?.scrollIntoView({ block: 'nearest' });
  }

  function addBlank(which: string): void {
    const el = area.current;
    if (!el) return;
    const blank = which === 'Other' ? NAME_IT : which;
    const before = form.text.slice(0, el.selectionStart);
    const gap = before && !/\s$/.test(before) ? ' ' : '';
    const at = before.length + gap.length;
    // "Other" is selected, so typing names it.
    select.current = which === 'Other' ? [at + 1, at + 1 + blank.length] : [at + blank.length + 2, at + blank.length + 2];
    change({ text: `${before}${gap}[${blank}]${form.text.slice(el.selectionEnd)}` });
  }
  useLayoutEffect(() => {
    if (!select.current || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(...select.current);
    select.current = null;
  }, [form.text]);

  const textIsBad = tried && (!text || !!problem);
  const textHelp = overtaken
    ? ''
    : tried && !text
      ? 'Write the message.'
      : problem && (tried || wasFine)
        ? problem
        : (warningWith(text) ??
          (isAd
            ? ''
            : 'Write about something the customer asked for or booked. Leave out offers and news: WhatsApp counts them as advertising, which costs more.'));
  const examplesAreBad = tried && blanks.some(isMissing);

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="flex max-w-[800px] flex-col gap-0 overflow-hidden p-0"
        data-color={colorOf(number)}
        onOpenAutoFocus={(e) => {
          // Its notes come first: in the text field a phone would scroll them away.
          if (editing?.state === 'decide') return startOnTitle(e);
          e.preventDefault();
          const first = start.text ? 'text' : start.wabaId ? 'name' : 'account';
          fields.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
        }}
        returnFocus={(opener) =>
          (saved.current && rowOf(saved.current)) || opener || (editing && rowOf(editing.id)) || toTitle()
        }
      >
        <DialogHeader className="flex-none px-5 pb-3 pt-5 max-[760px]:px-4 max-[760px]:pt-4">
          <DialogTitle tabIndex={-1} className="outline-none">
            {editing ? `${TITLES[editing.state] ?? 'Change'} “${editing.name}”` : 'New approved message'}
          </DialogTitle>
          <DialogDescription>
            WhatsApp reads it before you can use it. That is free and takes up to 24 hours.
          </DialogDescription>
        </DialogHeader>

        <form
          ref={fields}
          id="maker"
          noValidate
          className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1 max-[760px]:px-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {!overtaken && <Notes form={form} purpose={purpose} />}
          <div className="maker">
            <div className="space-y-[18px]">
              {accounts.length > 1 && !editing && (
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium">Which numbers is it for?</legend>
                  <div className="maker-numbers">
                    {accounts.map((a, i) => (
                      <label key={a.wabaId}>
                        <input
                          type="radio"
                          name="account"
                          data-field={(wabaId ? a.wabaId === wabaId : i === 0) ? 'account' : undefined}
                          checked={a.wabaId === wabaId}
                          aria-describedby="maker-account-help"
                          onChange={() => change({ wabaId: a.wabaId })}
                        />
                        <span className="number-tags">
                          {numbers.filter((n) => n.wabaId === a.wabaId).map((n) => <NumberTag key={n.id} number={n} />)}
                        </span>
                      </label>
                    ))}
                  </div>
                  <Help id="maker-account-help" bad={tried && !wabaId}>
                    {tried && !wabaId ? 'Choose one.' : 'Numbers in the same Meta account share approved messages.'}
                  </Help>
                </fieldset>
              )}

              <div>
                <Label htmlFor="maker-name">Name</Label>
                <Input
                  id="maker-name"
                  data-field="name"
                  className="mt-1.5"
                  value={form.name}
                  maxLength={80}
                  placeholder="Visit reminder"
                  autoComplete="off"
                  aria-invalid={tried && !name}
                  aria-describedby="maker-name-help"
                  onChange={(e) => change({ name: e.target.value })}
                />
                <Help id="maker-name-help" bad={tried && !name}>
                  {tried && !name ? 'Give it a name.' : 'Only your team sees this.'}
                </Help>
              </div>

              <div>
                <Label htmlFor="maker-text">Message</Label>
                <textarea
                  ref={area}
                  id="maker-text"
                  data-field="text"
                  rows={5}
                  dir="auto"
                  value={form.text}
                  placeholder="Hello [First name], …"
                  aria-invalid={textIsBad}
                  aria-describedby="maker-text-help"
                  className="mt-1.5 block min-h-[116px] w-full resize-y rounded-md border border-input bg-[var(--field)] px-3 py-2 text-base leading-[1.45] aria-[invalid=true]:border-destructive sm:text-sm"
                  onChange={(e) => change({ text: e.target.value })}
                />
                <div className="maker-add" role="group" aria-label="Add a blank">
                  <span aria-hidden="true">Add a blank:</span>
                  {ADD.map((which) => (
                    <button key={which} type="button" onClick={() => addBlank(which)}>
                      <Plus aria-hidden="true" />
                      {which}
                    </button>
                  ))}
                </div>
                <Help id="maker-text-help" bad={textIsBad}>
                  {textHelp}
                </Help>
              </div>

              {blanks.length > 0 && (
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium">An example for each blank</legend>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-x-2.5 gap-y-2">
                    {blanks.map((blank, i) => (
                      <label key={i} className="soft block min-w-0 text-xs">
                        <span className="cut mb-1" title={blank}>
                          {blank}
                        </span>
                        <Input
                          data-field={`example-${i}`}
                          className="text-foreground"
                          dir="auto"
                          maxLength={100}
                          autoComplete="off"
                          value={form.examples[blank] ?? ''}
                          aria-invalid={tried && isMissing(blank)}
                          aria-describedby="maker-examples-help"
                          onChange={(e) => change({ examples: { ...form.examples, [blank]: e.target.value } })}
                        />
                      </label>
                    ))}
                  </div>
                  <Help id="maker-examples-help" bad={examplesAreBad}>
                    {examplesAreBad
                      ? 'WhatsApp needs an example for every blank.'
                      : 'WhatsApp reads the message with these. Customers never get them.'}
                  </Help>
                </fieldset>
              )}

              <div>
                <Label htmlFor="maker-language">Language</Label>
                <div className="mt-1.5">
                  <Select
                    id="maker-language"
                    value={form.language}
                    onChange={(e) => change({ language: e.target.value })}
                  >
                    {Object.entries(LANGUAGES).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>

            <div className="maker-preview">
              <p>What a customer gets</p>
              <div className="bubble" dir="auto">
                {text ? (
                  piecesOf(text).map((piece, i) => {
                    const example = piece.blank && form.examples[piece.blank]?.trim();
                    return piece.blank && !example ? (
                      <span key={i} className="maker-blank">
                        {piece.blank}
                      </span>
                    ) : (
                      example || piece.text
                    );
                  })
                ) : (
                  <span className="soft">Your message appears here.</span>
                )}
              </div>
              {purpose === 'ASK_NUMBER' && <p className="mt-2">With WhatsApp’s button “Share Contact Info”.</p>}
            </div>
          </div>
        </form>

        <div className="flex-none space-y-3 border-t px-5 pb-4 pt-3 max-[760px]:px-4">
          {overtaken ? (
            <Problem>{overtaken} Copy your text if you want to keep it, then close this window.</Problem>
          ) : send.isError && (
            <Problem>
              {apiErrorMessage(send.error, 'It may not have been sent. Check your internet connection, then look at the list before you try again.', SERVER_PROBLEM)}
            </Problem>
          )}
          <DialogFooter>
            <Button ref={closer} variant="outline" disabled={send.isPending} onClick={close}>
              {overtaken ? 'Close' : editing ? 'Cancel' : 'Finish later'}
            </Button>
            {!overtaken && (
              <Button type="submit" form="maker" busy={send.isPending}>
                {send.isPending ? 'Sending to WhatsApp…' : 'Ask WhatsApp to approve'}
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Help = ({ id, bad, children }: { id: string; bad: boolean; children: React.ReactNode }): JSX.Element => (
  <p id={id} aria-live="polite" className={cn('mt-1.5 text-pretty text-xs', bad ? 'font-medium text-destructive' : 'soft')}>
    {children}
  </p>
);

/** What the person should know about this one before writing. */
function Notes({ form: { editing }, purpose }: { form: MakerStart; purpose: ApprovedMessage['purpose'] }): JSX.Element {
  const refusal = editing?.state === 'refused' ? refusalWords(editing.refusal) : null;
  return (
    <>
      {refusal && (
        <div className="maker-note" data-bad>
          <b>Refused. {refusal.why}</b>
          {refusal.fix}
        </div>
      )}
      {editing?.state === 'decide' && purpose !== 'FIRST_MESSAGE' && (
        <div className="maker-note">
          <b>WhatsApp counts this text as advertising</b>
          To make it an ordinary message, name the booking, order or question it is about. Leave out offers, news and general
          surveys.
        </div>
      )}
      {editing?.state === 'decide' && (
        <div className="maker-note">
          <b>If you send a new text, you give up this one</b>
          If WhatsApp then refuses the new text, or never gets it, you can’t go back to this one. To keep it, close this window,
          choose “Make a copy…” in its menu and change the text there.
        </div>
      )}
      {purpose === 'FIRST_MESSAGE' && (
        <div className="maker-note">
          <b>We send this one as advertising</b>
          It is for people who did not ask you to write, and WhatsApp counts that as advertising. It costs more. When it is
          approved, your team can use it.
        </div>
      )}
      {purpose === 'ASKED_US' && (
        <div className="maker-note">
          <b>For people who asked you to write to them here</b>
          The message says that they asked. Your team may use it only when that is true.
        </div>
      )}
      {purpose === 'ASK_NUMBER' && editing?.state === 'draft' && (
        <div className="maker-note">
          <b>For customers who hide their phone number</b>
          It asks for the number when they last wrote more than 24 hours ago. They decide.
        </div>
      )}
    </>
  );
}

/** Why this text can no longer be sent for the message that was opened, for example because a colleague was faster. */
function overtakenBy(opened: ApprovedMessage, accounts: ApprovedMessages['accounts']): string | null {
  const now = accounts.flatMap((a) => a.messages).find((m) => m.id === opened.id);
  if (!now) return 'This message is not here any more.';
  if (now.sentAt && now.sentAt !== opened.sentAt) return 'A new text was already sent for this message.';
  if (now.state === 'ready') return 'This message is ready to use now, so its text can’t be changed.';
  return TITLES[now.state] ? null : 'This message has changed, so a new text can’t be sent for it now.';
}

/** WhatsApp refuses a text the account already has. */
function twinProblem({ wabaId, text, language, editing }: MakerStart, accounts: ApprovedMessages['accounts']): string | null {
  if (!text.trim()) return null;
  const twin = accounts
    .find((a) => a.wabaId === wabaId)
    ?.messages.find((m) => !['draft', 'gone'].includes(m.state) && m.language === language && sameWords(m.text, text));
  if (!twin) return null;
  if (twin.id === editing?.id) return 'This is the text WhatsApp already answered. Change it first.';
  const elsewhere = accounts.length > 1 && !editing ? ', or choose other numbers above' : '';
  return `This is the same text as “${twin.name}”. WhatsApp refuses the same words twice. Change the text${elsewhere}.`;
}

'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApprovedMaker, KEPT_TOAST, keptMessage, type MakerStart } from '@/components/approved/approved-maker';
import { OutsideLink } from '@/components/approved/outside-link';
import { IconButton } from '@/components/ui/icon-button';
import { APPROVED_PAGE, doubtWords, MEET, PRICES } from '@/lib/approved';
import { blanksOf, cleanValue, filledText, piecesOf, tooLong } from '@/lib/approved-text';
import { fetchLatest, messagesKey } from '@/lib/api/messages';
import { copyText } from '@/lib/copy';
import { contactName, firstName } from '@/lib/format';
import { isNoName } from '@/lib/hidden-number';
import { useApproved, useApprovedFor, useStartApproved } from '@/lib/hooks/use-approved';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useIsAlone, useReader } from '@/lib/hooks/use-number-problems';
import { capital } from '@/lib/number-problems';
import { sendMessage } from '@/lib/outbox';
import { CLOSED_ID, focusClosed, focusForm, focusOpenedForm, FORM_ID, goOnInForm } from '@/lib/reply-box';
import { overTitle, phoneToo } from '@/lib/reply-time';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore, type ApprovedForm } from '@/lib/stores/inbox.store';
import type { ApprovedForChat, Conversation, UsableMessage, WhatsAppNumber } from '@/types/api';
import { ApprovedPicker } from './approved-picker';
import { AgreedBox, AskedQuestion, type FirstPurpose } from './first-questions';
import { ShareButton } from './hidden-number';

/** An example longer than this gets a line of its own. */
const LONG = 11;
/** The second press of a double click, or of Enter in the last blank, must not land on Send: this one costs money. */
const CALM_MS = 500;
const NEW: MakerStart = { wabaId: null, name: '', text: '', language: 'en', examples: {}, purpose: null };

/** They changed whether the customer asked for it, and chose no message for that yet. So none is chosen. */
const openAnswer = (data: ApprovedForChat | undefined, form: ApprovedForm | undefined): FirstPurpose | null => (data?.needsPermission && form?.how) || null;

interface Props {
  conversation: Conversation;
  number: WhatsAppNumber;
}

/** In place of the reply box, once the 24 hours are over: choose an approved message, fill it in, send it. */
export function ApprovedBox({ conversation, number, draft, sendLabel, onSent }: Props & { draft: string; sendLabel: string; onSent: () => void }): JSX.Element {
  const { id } = conversation;
  const form = useInboxStore((s) => s.approvedForms[id]);
  const isChoosing = useInboxStore((s) => s.isChoosing);
  const usable = useApprovedFor(conversation, number);
  const start = useStartApproved(conversation);
  const [making, setMaking] = useState<MakerStart | null>(null);
  const user = useAuthStore((s) => s.user);
  const owner = `${user?.organizationId} ${user?.id}`;
  const { data } = usable;
  const message = form && data?.messages.find((m) => m.id === form.id && !m.block);

  // It was paused, changed or deleted while somebody filled it in. What they wrote into the blanks is kept.
  const isGone = !!form && !!data && !message;
  useEffect(() => {
    if (!isGone || !form) return;
    const hadCursor = document.getElementById(FORM_ID)?.contains(document.activeElement) || document.activeElement === document.body;
    useInboxStore.getState().setApprovedForm(id, undefined);
    toast.error(`“${form.name}” can’t be sent any more. Choose another message.`);
    if (hadCursor) focusClosed();
  }, [isGone, form, id]);

  useEffect(() => () => useInboxStore.setState({ isChoosing: false }), []);

  const make = (): void => {
    toast.dismiss(KEPT_TOAST);
    setMaking({ ...(keptMessage(owner) ?? NEW), wabaId: number.wabaId ?? null });
  };
  const picker = (button: React.ReactNode): JSX.Element => (
    <ApprovedPicker
      number={number}
      usable={usable}
      isOpen={isChoosing}
      onOpenChange={(isOpen) => useInboxStore.setState({ isChoosing: isOpen })}
      chosenId={openAnswer(data, form) ? undefined : form?.id}
      isFirst={conversation.replyBlock === 'NOT_YET'}
      answer={openAnswer(data, form)}
      onPick={start}
      onPicked={focusOpenedForm}
      onMake={make}
    >
      {button}
    </ApprovedPicker>
  );
  const isFull = !!data?.limitReached && !data.sentAt;
  return (
    <>
      {form && message && !isFull ? (
        <FillIn
          key={form.id}
          conversation={conversation}
          form={form}
          message={message}
          sentId={data?.sentId ?? null}
          first={data?.needsPermission ? { messages: data.messages, onStart: start } : null}
          draft={draft}
          sendLabel={sendLabel}
          onSent={onSent}
          change={picker(
            <button type="button" className="text-button">
              Change
            </button>,
          )}
        />
      ) : (
        <Over conversation={conversation} number={number} data={data} isLoaded={!usable.isPending} draft={draft} picker={picker} onMake={make} />
      )}
      {making && <MakeOne start={making} owner={owner} onClose={() => setMaking(null)} />}
    </>
  );
}

/** From the chat, without leaving it. */
function MakeOne({ start, owner, onClose }: { start: MakerStart; owner: string; onClose: () => void }): JSX.Element | null {
  const accounts = useApproved().data?.accounts;
  const numbers = useNumbers().data;
  if (!accounts || !numbers) return null;
  return (
    <ApprovedMaker
      start={start}
      owner={owner}
      accounts={accounts}
      numbers={numbers}
      onClose={onClose}
      toTitle={() => document.getElementById(CLOSED_ID)}
    />
  );
}

function Over({
  conversation,
  number,
  data,
  isLoaded,
  draft,
  picker,
  onMake,
}: Props & {
  data: ApprovedForChat | undefined;
  isLoaded: boolean;
  draft: string;
  picker: (button: React.ReactNode) => JSX.Element;
  onMake: () => void;
}): JSX.Element {
  const reader = useReader()(number);
  const { replyBlock: block } = conversation;
  const who = firstName(contactName(conversation.contact));
  const phone = phoneToo(number, reader);
  const isWaiting = !!data?.sentAt;
  const isFull = !!data?.limitReached && !isWaiting;
  const hasReady = !data || data.messages.length > 0;
  const isBlocked = !!data && hasReady && data.messages.every((m) => m.block);
  const title = isFull
    ? 'WhatsApp’s limit for today is reached'
    : isWaiting
      ? `Waiting for ${who} to answer`
      : overTitle(block, who, reader);

  const ownWords = `write in your own words${block === 'NOT_YET' ? '' : ' again'}`;
  let text: string;
  if (isFull) {
    const why = block === 'NOT_YET' || block === 'NOT_SINCE' ? overTitle(block, who, reader) : `${who} wrote earlier than that`;
    text = `You can still answer anyone who wrote in the last 24 hours. ${why}. Try again tomorrow.${phone}`;
  } else if (isWaiting) text = `When they do, you can ${ownWords}.`;
  else if (data && (!data.isKnown || !data.hasAny)) text = `${MEET}${phone}`;
  else {
    text = `WhatsApp ${block === 'NOT_YET' ? '' : 'now '}only delivers messages it has approved. When ${who} answers, you can ${ownWords}.${phone}`;
  }

  return (
    <>
      <div className="over">
        <div>
          <b id={CLOSED_ID} tabIndex={-1} role="status">
            {title}
          </b>
          <p>{text}</p>
          {!isFull && !hasReady && (
            <p className="soft">
              {reader.name} has no approved messages ready.
              {notReady(data, reader)}
            </p>
          )}
          {!isFull && isBlocked && (
            <p className="soft">
              {data.messages.some((m) => m.block === 'US')
                ? 'The messages that are ready are advertising, and WhatsApp delivers none in the United States.'
                : `The messages that are ready are advertising, and WhatsApp held some back from ${who} today.`}
            </p>
          )}
        </div>
        {isFull ? null : hasReady ? (
          picker(
            // It stands where Send was, so the second half of a double click there must not open the list.
            <button type="button" className="pill" data-number={isWaiting ? undefined : ''} onClick={(e) => e.detail > 1 && e.preventDefault()}>
              {isWaiting ? 'Send another…' : 'Choose a message…'}
            </button>,
          )
        ) : !reader.isManager || !isLoaded ? null : data?.hasAny ? (
          <Link className="pill" data-number="" href={APPROVED_PAGE}>
            See them…
          </Link>
        ) : (
          <button type="button" className="pill" data-number="" onClick={onMake}>
            Make a message…
          </button>
        )}
      </div>
      {draft && (
        <div className="kept">
          <span dir="auto">
            We keep what you wrote until {who} answers: “{draft}”
          </span>
          <button type="button" onClick={() => void copyText(draft)}>
            Copy
          </button>
        </div>
      )}
    </>
  );
}

/** What helps soonest: an owner can allow one at once, WhatsApp takes up to a day. */
function notReady(data: ApprovedForChat | undefined, { isManager, helpers }: { isManager: boolean; helpers: string }): string {
  const count = data?.undecided ?? 0;
  if (count) return isManager ? ` ${count === 1 ? 'One waits' : `${count} wait`} for your decision.` : ` ${capital(helpers)} can allow one now. Ask them.`;
  if (data?.waiting.length) return ` WhatsApp is reading one now.${isManager ? '' : ` Ask ${helpers} about it.`}`;
  return isManager ? '' : ` Ask ${helpers} for one.`;
}

function FillIn({
  conversation,
  form,
  message,
  sentId,
  first,
  draft,
  sendLabel,
  onSent,
  change,
}: {
  conversation: Conversation;
  form: ApprovedForm;
  message: UsableMessage;
  sentId: string | null;
  /** Set while nobody has said yet that this customer agreed to be written to. */
  first: { messages: UsableMessage[]; onStart: (message: UsableMessage) => void } | null;
  draft: string;
  sendLabel: string;
  onSent: () => void;
  change: JSX.Element;
}): JSX.Element {
  const qc = useQueryClient();
  const { id } = conversation;
  const { setApprovedForm } = useInboxStore.getState();
  const who = firstName(contactName(conversation.contact));
  const [hasTried, setTried] = useState(false);
  const [isSecond, setSecond] = useState(false);
  const calmUntil = useRef(Date.now() + CALM_MS);
  /** The same for keys only: a click moves the keyboard to Send too, and has to work at once. */
  const keysCalmUntil = useRef(0);
  const calmKeys = (): void => void (keysCalmUntil.current = Date.now() + CALM_MS);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const blanks = blanksOf(message.text);
  const isEmpty = (b: string): boolean => !form.values[b]?.trim();
  const wrongWith = (b: string): string | null => (isEmpty(b) ? (hasTried ? `Fill in “${b}” first.` : null) : tooLong(b, form.values[b]));
  const wrong = blanks.find(wrongWith);
  const isFilled = !blanks.some((b) => isEmpty(b) || tooLong(b, form.values[b]));
  // "You asked us to write" has to be true, so the answer and the message go together.
  const says = message.purpose === 'ASKED_US' || message.purpose === 'FIRST_MESSAGE' ? message.purpose : null;
  const answer = form.how ?? says;
  const isStuck = !!first && answer !== says;
  const isReady = isFilled && (!first || (!isStuck && !!form.agreed));
  // The thread loads them. Here they only say whether the last one may have arrived.
  const loaded = useQuery({ queryKey: messagesKey(id), queryFn: () => fetchLatest(qc, id), enabled: false }).data;
  const last = loaded?.items.findLast((m) => m.direction === 'INBOUND' || m.approved);
  const company = useAuthStore((st) => st.user?.organizationName ?? '');
  const isAlone = useIsAlone();
  const isFirst = message.purpose === 'ASKED_US' || message.purpose === 'FIRST_MESSAGE';

  useEffect(() => {
    useInboxStore.setState({ isFilling: true });
    return () => {
      clearTimeout(leaving.current);
      useInboxStore.setState({ isFilling: false, isWriting: false });
    };
  }, []);

  function drop(): void {
    setApprovedForm(id, undefined);
    focusClosed();
  }

  /** `isByKey`: also when a browser turns the release of the space bar into a click. */
  function send(isByKey: boolean): void {
    if (Date.now() < calmUntil.current || (isByKey && Date.now() < keysCalmUntil.current)) return;
    if (!isReady) {
      setTried(true); // never a dead button: it leads to what is missing
      focusForm();
      return;
    }
    const afterId = form.afterId ?? null;
    const agreed = first ? true : undefined; // asked above
    if (sentId && sentId !== afterId) {
      setSecond(true);
      setApprovedForm(id, { ...form, afterId: sentId, refused: undefined });
      calmUntil.current = Date.now() + CALM_MS;
      return;
    }
    const values = Object.fromEntries(blanks.map((b) => [b, cleanValue(form.values[b])]));
    const { isAdvertising } = message;
    sendMessage(qc, {
      conversationId: id,
      text: filledText(message.text, values),
      approved: { id: message.id, values, isAdvertising, afterId, agreed },
      asksForNumber: message.purpose === 'ASK_NUMBER',
    });
    setApprovedForm(id, undefined);
    useInboxStore.setState((s) => ({ blankValues: { ...s.blankValues, [id]: undefined } }));
    focusClosed();
    onSent();
  }

  function answerWith(how: FirstPurpose): void {
    const fitting = first!.messages.filter((m) => m.purpose === how && !m.block);
    if (how === says) setApprovedForm(id, { ...form, how: undefined, refused: undefined });
    else if (fitting.length === 1) {
      first!.onStart(fitting[0]!);
      // Another form now, but the keyboard stays with the question.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`#${FORM_ID} [data-field="how"]`)?.focus());
    } else {
      setApprovedForm(id, { ...form, how, refused: undefined });
      if (fitting.length) useInboxStore.setState({ isChoosing: true }); // we never take one of them by ourselves
    }
  }

  /** Enter goes to the next empty blank, then to the tick that is missing, then to Send. It never sends by itself. */
  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (e.repeat) return;
    const all = [...document.querySelectorAll<HTMLInputElement>(`#${FORM_ID} .blanks input`)];
    const isOpen = (x: HTMLInputElement): boolean => !x.value.trim();
    const next = all.slice(all.indexOf(e.currentTarget) + 1).find(isOpen) ?? all.find(isOpen);
    if (next) next.focus();
    else goOnInForm();
  }

  /**
   * Whoever types on, or presses Enter twice in the last blank, does not mean Send. So a key counts only once none was
   * pressed for a moment. A held Enter came from the last blank.
   */
  function onSendKey(e: React.KeyboardEvent): void {
    const isPress = e.key === 'Enter' || e.key === ' ';
    if (!isPress) return void (e.key.length === 1 && calmKeys());
    if (!e.repeat && Date.now() >= keysCalmUntil.current) return;
    e.preventDefault();
    calmKeys();
  }

  const fields = blanks.length > 0 && (
    <div className="blanks thin-scroll" data-count={blanks.length}>
      {blanks.map((b) => (
        <label key={b} data-long={(message.examples[b] ?? '').length > LONG ? '' : undefined}>
          <span dir="auto">{b}</span>
          <input
            type="text"
            dir="auto"
            autoComplete="off"
            enterKeyHint="next"
            value={form.values[b] ?? ''}
            placeholder={message.examples[b] ? `such as ${message.examples[b]}` : ''}
            aria-invalid={!!wrongWith(b) || undefined}
            aria-describedby={b === wrong ? 'fill-help' : undefined}
            onChange={(e) => setApprovedForm(id, { ...form, refused: undefined, values: { ...form.values, [b]: e.target.value } })}
            onFocus={() => {
              clearTimeout(leaving.current);
              useInboxStore.setState({ isWriting: true });
            }}
            onBlur={() => {
              leaving.current = setTimeout(() => useInboxStore.setState({ isWriting: false }), 160);
            }}
            onKeyDown={onKeyDown}
          />
        </label>
      ))}
    </div>
  );

  return (
    <div id={FORM_ID}>
      <div className="fill-in">
        <div className="fill-top">
          <b className="cut" dir="auto">
            {isStuck ? 'No message chosen' : message.purpose === 'ASK_NUMBER' ? 'Ask for their number' : message.name}
          </b>
          {change}
          <IconButton label="Do not send this message" className="ml-auto" onClick={drop}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>
        {first ? (
          <div className="fill-first thin-scroll" data-stuck={isStuck || undefined}>
            {says && (
              <AskedQuestion who={isNoName(contactName(conversation.contact)) ? null : who} answer={answer} isMissing={false} onAnswer={answerWith}>
                {isStuck && (
                  <p className="help" data-bad role="status">
                    {first.messages.some((m) => m.purpose === answer && !m.block)
                      ? 'Press “Change” and choose which message fits.'
                      : 'No message for this can be sent now. Press “Change” to choose another one.'}
                  </p>
                )}
              </AskedQuestion>
            )}
            {!isStuck && fields}
            {!isStuck && (
              <AgreedBox
                company={company}
                isAlone={isAlone}
                hasAsked={says === 'ASKED_US'}
                checked={!!form.agreed}
                isMissing={hasTried && !form.agreed}
                onChange={(agreed) => setApprovedForm(id, { ...form, agreed, refused: undefined })}
              />
            )}
          </div>
        ) : (
          fields
        )}
        {(isFirst || draft) && (
          <p className="cost fill-next">
            {isFirst && `Your answer comes next${draft ? '. ' : `, when ${who} replies.`}`}
            {draft && `We keep what you wrote until ${who} replies.`}
          </p>
        )}
      </div>
      <p id="fill-help" className="fill-help" role="alert">
        {wrong
          ? wrongWith(wrong)
          : form.refused ??
            (isSecond
              ? `${who} has just got another approved message. Press Send again if this one is still needed.`
              : last?.approved && last.unconfirmed && doubtWords(null, { who, isApproved: true, onPhone: false }))}
      </p>
      <div className="fill-send">
        {isStuck ? <span className="flex-1" /> : <ChargeLine isAdvertising={message.isAdvertising} />}
        <button
          type="button"
          className="send"
          data-empty={isReady ? undefined : ''}
          aria-label={sendLabel}
          title={blanks.some(isEmpty) ? 'Fill in every blank first' : sendLabel}
          onFocus={calmKeys}
          onKeyDown={onSendKey}
          onClick={(e) => send(e.detail === 0)}
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2.6} />
        </button>
      </div>
    </div>
  );
}

/** No amount: it depends on the customer's country, and Meta offers no way to ask for it. */
export const ChargeLine = ({ isAdvertising }: { isAdvertising: boolean }): JSX.Element => (
  <p className="cost">
    <b>{isAdvertising ? 'Meta charges for this message. It costs more, as advertising.' : 'Meta charges for this message.'}</b>
    <span className="cost-more">
      {' '}
      Your company pays this to Meta, WhatsApp’s owner. <OutsideLink href={PRICES}>Meta’s prices</OutsideLink>
    </span>
  </p>
);

/** What the customer will get, where it will land. */
export function ApprovedPreview({ conversation, number }: Props): JSX.Element | null {
  const form = useInboxStore((s) => s.approvedForms[conversation.id]);
  const { data } = useApprovedFor(conversation, number);
  const message = form && data?.messages.find((m) => m.id === form.id);
  if (!message || openAnswer(data, form)) return null;
  return (
    <>
      <div className="author">Not sent yet. {firstName(contactName(conversation.contact))} will get:</div>
      <div className="bubble" data-preview>
        <span dir="auto">
          {piecesOf(message.text).map((piece, i) => {
            const value = piece.blank && form.values[piece.blank]?.trim();
            return !piece.blank ? (
              piece.text
            ) : value ? (
              value
            ) : (
              <span key={i} className="maker-blank">
                {piece.blank}
              </span>
            );
          })}
        </span>
        {message.purpose === 'ASK_NUMBER' && <ShareButton />}
      </div>
    </>
  );
}

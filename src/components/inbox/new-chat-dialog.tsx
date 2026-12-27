'use client';

import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { Check, ChevronDown, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApprovedMaker, KEPT_TOAST, keptMessage, type MakerStart } from '@/components/approved/approved-maker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { colorOf, NumberName, NumberTag, SimMark } from '@/components/ui/number-mark';
import { Problem } from '@/components/ui/problem';
import { Select } from '@/components/ui/select';
import { approvedApi, newChatsApi, type NewChatTo } from '@/lib/api/endpoints';
import { apiErrorCode, apiErrorMessage, apiErrorStatus, loadProblem, SERVER_PROBLEM } from '@/lib/api/errors';
import { MEET, NEW_CHAT_OPTIONS } from '@/lib/approved';
import { blanksOf, cleanValue, filledText, tooLong } from '@/lib/approved-text';
import { contactName, firstName, greetingName, hasTitle, listOf } from '@/lib/format';
import { isNoName } from '@/lib/hidden-number';
import { useApproved } from '@/lib/hooks/use-approved';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { isUsable, useFromNumbers, useLookUp, useNewChatOptions, usePeople, useSettled, type FromNumber } from '@/lib/hooks/use-new-chat';
import { useIsAlone, useReader } from '@/lib/hooks/use-number-problems';
import { useSubmitOnce } from '@/lib/hooks/use-submit-once';
import { numberName } from '@/lib/number-name';
import { cleanPhone, COUNTRIES, countryOf, isLocal, isSameTyping, looksLikePhone, readPhone, type CountryCode } from '@/lib/phone-numbers';
import { focusOpened } from '@/lib/reply-box';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore, type NewChat } from '@/lib/stores/inbox.store';
import { formatPhone } from '@/lib/utils';
import type { ApprovedForChat, FirstChoice, KnownPerson, WhatsAppNumber } from '@/types/api';
import { ChargeLine } from './approved-box';
import { ApprovedPicker } from './approved-picker';
import { AgreedBox, AskedQuestion, type FirstPurpose } from './first-questions';
import { Answer, CopyLink, linkTo, NoneFor, NoneToChoose, NotYet } from './new-chat-answers';
import { PeopleField } from './people-field';

const EMPTY: NewChat = {
  from: null, to: '', person: null, country: null, sure: null, called: '', how: null, picks: {}, values: {}, text: '', agreed: false, attempt: null,
};
/** The server takes no more in one message. */
const LONGEST_TEXT = 4_096;
/** A message that changed under the pointer was not read yet. */
const CALM_MS = 1_000;
const CHANGED = 'Nothing was sent: this message changed. Read it, then press Send again.';
const KEPT = 'kept-new-chat';

const digitsOf = (text: string): string => text.replace(/\D/g, '');
/** A name, as somebody types it before the number. */
const isName = (text: string): boolean => /^\p{L}{2,}/u.test(text.trim());
/** Our own numbers are kept as WhatsApp shows them. */
const samePhone = (shown: string, phone: string): boolean => digitsOf(cleanPhone(`+${digitsOf(shown)}`)) === digitsOf(phone);
const hasContent = (nc: NewChat): boolean => !!(nc.to.trim() || nc.text.trim() || Object.values(nc.values).some((v) => v.trim()));

/** Write to somebody new. Which number it comes from is asked first. */
export function NewChatDialog({ onClose }: { onClose: () => void }): JSX.Element | null {
  const from = useFromNumbers();
  const kept = useRef(useInboxStore.getState().newChat);
  if (!from) return null;
  return <Window from={from} isAgain={!!kept.current && hasContent(kept.current)} onClose={onClose} />;
}

function Window({ from, isAgain, onClose }: { from: FromNumber[]; isAgain: boolean; onClose: () => void }): JSX.Element {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user)!;
  const numbers = useNumbers().data;
  const readerOf = useReader();
  const isAlone = useIsAlone();
  const manages = user.role !== 'AGENT';
  const usableNumbers = from.filter((f) => !f.off);

  const [first] = useState((): NewChat => {
    const filter = useInboxStore.getState().numberFilter;
    const one = usableNumbers.length === 1 ? usableNumbers[0] : usableNumbers.find((f) => f.number.id === filter);
    return { ...EMPTY, from: one?.number.id ?? null };
  });
  const nc = useInboxStore((s) => s.newChat) ?? first;
  const change = (next: Partial<NewChat>): void => useInboxStore.setState((s) => ({ newChat: { ...(s.newChat ?? first), ...next } }));
  const [isOld, setOld] = useState(isAgain);
  const [hasTried, setTried] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** The server refused the last Send for a reason that the window shows itself. */
  const [isRefused, setRefused] = useState(false);
  /** The list of people is open. */
  const [isListed, setListed] = useState(false);
  const [making, setMaking] = useState<MakerStart | null>(null);
  const [isChoosing, setChoosing] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const whoBox = useRef<HTMLDivElement>(null);
  const hasSent = useRef(false);

  // ---------- who ----------

  // The number they chose can be gone by now. With only one left there is nothing to choose.
  const source = usableNumbers.find((f) => f.number.id === nc.from) ?? (usableNumbers.length === 1 ? usableNumbers[0] : undefined);
  const number = source?.number;
  const home = useMemo(() => {
    const phones = [number, ...from.map((f) => f.number)].flatMap((n) => n?.displayPhone ?? []);
    return phones.map(countryOf).find(Boolean) ?? 'GB';
  }, [number, from]);
  const country = (nc.country ?? home) as CountryCode;
  const isPhone = !nc.person && looksLikePhone(nc.to);
  const read = isPhone ? readPhone(nc.to, nc.country as CountryCode | null, home) : null;
  // While somebody types, a shorter number can look complete. Each one that is looked up counts.
  const typed = `${country} ${nc.to}`;
  const isSettled = useSettled(typed, read?.state === 'OK' && !read.doubt ? 500 : 900) === typed;
  const meant = read?.state === 'OK' ? [read.phone] : read?.state === 'WHICH' ? read.phones : [];
  const own = from.find((f) => meant.some((p) => samePhone(f.number.displayPhone, p)))?.number;
  const isSure = read?.state === 'OK' && (!read.doubt || nc.sure === read.phone);
  const phone = isSure && isSettled && !own ? read.phone : null;
  const hasPerson = !!nc.person || !!phone;

  const to: NewChatTo | null = !number || !hasPerson
    ? null
    : nc.person
      ? { whatsappNumberId: number.id, contactId: nc.person.contact.id, chatId: nc.person.chats[0]?.conversationId }
      : { whatsappNumberId: number.id, phone: phone! };
  const lookUp = useLookUp(to);
  const found = to ? lookUp.data : undefined;
  const contact = nc.person?.contact ?? found?.contact ?? null;
  const chats = found?.chats ?? nc.person?.chats ?? [];
  const who = contact ? contactName(contact) : phone ? formatPhone(phone) : '';
  const hasName = !!who && !isNoName(who) && !who.startsWith('@');
  const short = hasName ? firstName(who) : nc.called ? firstName(nc.called) : null;
  /** As it was corrected in the message. */
  const callName = firstName(cleanValue(nc.values['First name'] ?? '')) || short;

  const words = useSettled(nc.to.trim(), 250);
  const search = hasPerson || own || words.length < 2 ? '' : looksLikePhone(words) ? searchedDigits(cleanPhone(words)) : words;
  const { people, isDone } = usePeople(search);
  const isNobody = !!search && isDone && people.length === 0 && words === nc.to.trim() && !isPhone;
  // Only a whole name that was looked for in vain is a new person's name. Not a word somebody searched with, and not
  // what is left of a name while it is deleted to make room for the number.
  const isDeleting = useRef(false);
  const isKnownName = !!search && isDone && people.length > 0 && words === nc.to.trim() && !isPhone;
  useEffect(() => {
    if (!isName(words) || (!isNobody && !isKnownName) || isDeleting.current) return;
    if (isNobody && nc.called.toLowerCase().startsWith(words.toLowerCase())) return;
    change({ called: isNobody ? words.charAt(0).toUpperCase() + words.slice(1) : '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only what was found decides
  }, [isNobody, isKnownName, words]);
  const isUsername = nc.to.trim().startsWith('@') && !nc.person && isNobody;

  // A few digits of a known number: while the list offers these people, the number is not wrong yet.
  let problem: string | null = null;
  if (own || found?.kind === 'OWN') {
    const theirs = own ?? from.find((f) => f.number.id === found?.ownNumberId)?.number;
    problem = theirs ? `This is your own number ${numberName(theirs, numbers)}.` : 'This number belongs to your company.';
  } else if (read?.state === 'BAD' && (!read.isShort || (isSettled && !isListed))) {
    problem = isLocal(nc.to) && !nc.country ? `${read.text} Check it, or choose another country above.` : read.text;
  } else if (read?.state === 'OK' && read.doubt && !isSure && isSettled && !isListed) {
    problem = `${read.doubt} Check it${isLocal(nc.to) && !nc.country && !read.isCodeFound ? ', or choose another country above' : ''}.`;
  }
  const isDoubtful = problem !== null && !own && read?.state === 'OK' && !isSure;
  const isLooking = !problem && ((isSure && !isSettled) || (!!to && lookUp.isPending));

  function type(text: string): void {
    const before = nc.to;
    isDeleting.current = text.length < before.length && before.startsWith(text);
    // Another name is not known yet to be nobody's. Another number is another person.
    const isOther = isName(text)
      ? !isDeleting.current
      : looksLikePhone(before) && !(looksLikePhone(text) && isSameTyping(before, text) && (text.length > before.length || digitsOf(text).length > 3));
    // Whatever was said about the person before is not true for the next one.
    change({ to: text, person: null, sure: null, agreed: false, how: null, called: isOther || nc.person ? '' : nc.called, values: withoutName(nc.values) });
    setTried(false);
    setNotice(null);
    setRefused(false);
  }
  /** Which number it is, once they said so. */
  function mean(answer: { to: string } | { sure: string }): void {
    change({ ...answer, agreed: false, how: null });
    focus('to');
  }
  function choose(person: KnownPerson): void {
    change({ person, to: contactName(person.contact), sure: null, called: '', agreed: false, how: null, values: withoutName(nc.values) });
    setTried(false);
    setNotice(null);
    setRefused(false);
  }

  // ---------- which message ----------

  const options = useNewChatOptions();
  const optionsOf = (id: string | undefined) => options.data?.numbers.find((n) => n.whatsappNumberId === id);
  const mine = source?.isOfficial ? optionsOf(number?.id) : undefined;
  const isFull = !!mine?.limitReached;
  const isKnown = options.data?.isKnown ?? true;
  const usable = mine?.messages.filter(isUsable) ?? [];
  const asks = !!mine?.messages.some((m) => m.purpose);
  const how = asks ? nc.how : 'OTHER';
  const choices = usable.filter((m) => (how === 'OTHER' ? !m.purpose : m.purpose === how));
  const others = usable.filter((m) => !m.purpose);
  const place = `${number?.wabaId} ${how}`;
  const picked = nc.picks[place];
  /** Several can have the same purpose. We never take one of them by ourselves. */
  const hasPicker = how === 'OTHER' || choices.length > 1;
  const message = hasPicker ? choices.find((m) => m.id === picked?.id) : choices[0];
  const isAd = how === 'FIRST_MESSAGE' || !!message?.isAdvertising;
  const isGoing = found?.kind === 'NEW' && !!source && !source.isLater && !isFull;
  const noAds = isGoing && !!source?.isOfficial && !!found.isInUnitedStates && isAd;
  const blanks = message ? blanksOf(message.text) : [];
  const valueOf = (blank: string): string =>
    nc.values[blank] ?? (blank === 'First name' ? greetingName(hasName ? who : nc.called) : blank === 'Your name' ? firstName(user.name) : '');
  const values = Object.fromEntries(blanks.map((b) => [b, cleanValue(valueOf(b))]));
  const longBlank = blanks.map((b) => tooLong(b, values[b])).find(Boolean);
  const textOver = nc.text.trim().length - LONGEST_TEXT;
  const text = source?.isOfficial ? (message ? filledText(message.text, values) : '') : nc.text.trim();
  const canSend = isGoing && !noAds && (!source.isOfficial || !!message || (hasPicker ? choices.length > 0 : asks && how === null && usable.length > 0));

  // The message and its price can change while somebody reads. What they press then was not what they read.
  const seen = message && `${message.id} ${message.isAdvertising} ${message.text}`;
  const shown = useRef({ seen, place, picked: picked?.id });
  const changedAt = useRef(0);
  useEffect(() => {
    const was = shown.current;
    if (was.seen && was.seen !== seen && was.place === place && was.picked === picked?.id) changedAt.current = Date.now();
    shown.current = { seen, place, picked: picked?.id };
  }, [seen, place, picked?.id]);

  const reader = number && readerOf(number);
  const name = number ? numberName(number, numbers) : '';
  const canWriteFirst = (purpose?: FirstPurpose): string =>
    listOf(
      usableNumbers
        .filter((f) => f.number.id !== number?.id && f.isOfficial)
        .filter((f) => {
          const o = optionsOf(f.number.id);
          return !!o && !o.limitReached && o.messages.some((m) => isUsable(m) && (purpose ? m.purpose === purpose : m.purpose));
        })
        .map((f) => numberName(f.number, numbers)),
      'or',
    );
  const make = (start: MakerStart): void => {
    toast.dismiss(KEPT_TOAST);
    const unfinished = keptMessage(`${user.organizationId} ${user.id}`);
    setMaking(!start.text && !start.editing && unfinished ? { ...unfinished, wabaId: start.wabaId } : start);
  };
  const account = useApproved(manages && !!source?.isOfficial).data?.accounts.find((a) => a.wabaId === number?.wabaId);

  // ---------- sending ----------

  const send = useMutation({
    mutationFn: async () => {
      const about = JSON.stringify([to, message?.id, text]);
      // The same request again keeps its id: if only the answer got lost, nobody gets the message twice.
      const clientId = nc.attempt?.about === about ? nc.attempt.clientId : newId();
      change({ attempt: { clientId, about } });
      const named = contact ? undefined : fullName(cleanValue(nc.called), values['First name']).slice(0, 80) || undefined;
      return newChatsApi.start({
        ...to!, name: named, agreed: nc.agreed, text, clientId,
        ...(message && { approvedMessageId: message.id, values, isAdvertising: message.isAdvertising }),
      });
    },
    onSuccess: ({ conversationId }) => {
      hasSent.current = true;
      if (message && !isKnown) approvedApi.seen().catch(() => undefined); // then they are told once more
      openChat(conversationId);
    },
    onError: (err) => {
      const status = apiErrorStatus(err) ?? 0;
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) change({ attempt: null }); // the server said no
      const code = apiErrorCode(err);
      // The server says what is different now, such as the price.
      if (code === 'APPROVED_CHANGED') setNotice(apiErrorMessage(err, CHANGED));
      setRefused(code === 'DAILY_LIMIT' || code === 'CHAT_EXISTS' || code === 'TEAMMATE_HAS_CHAT');
      if (code === 'APPROVED_CHANGED' || code === 'DAILY_LIMIT') void qc.invalidateQueries({ queryKey: NEW_CHAT_OPTIONS });
      if (code === 'CHAT_EXISTS' || code === 'TEAMMATE_HAS_CHAT') void qc.invalidateQueries({ queryKey: ['new-chat-look-up', to] });
    },
  });
  const sendOnce = useSubmitOnce(send);
  const failure = send.isError && apiErrorCode(send.error) !== 'APPROVED_CHANGED'
    ? apiErrorMessage(send.error, `We could not confirm that this was sent. Press Send again: ${callName ?? 'they'} will not get it twice.`, SERVER_PROBLEM)
    : null;
  const resetSend = send.reset;
  useEffect(() => resetSend(), [resetSend, nc.from, nc.to, nc.how, message?.id]);

  function openChat(id: string): void {
    useInboxStore.setState({ newChat: null, numberFilter: null, scope: 'all', search: '' });
    useInboxStore.getState().setSelected(id);
    void qc.invalidateQueries({ queryKey: ['conversations'] });
    void qc.invalidateQueries({ queryKey: NEW_CHAT_OPTIONS });
    hasSent.current = true;
    onClose();
  }
  function close(): void {
    if (send.isPending) return;
    const last = useInboxStore.getState().newChat;
    if (last && hasContent(last)) toast('Your new chat is kept. The pen opens it again.', { id: KEPT });
    else useInboxStore.setState({ newChat: null });
    onClose();
  }

  const fieldOf = (field: string): HTMLElement | null => body.current?.querySelector<HTMLElement>(`[data-field="${field}"]`) ?? null;
  function focus(field: string): void {
    const el = fieldOf(field);
    el?.focus();
    (el?.closest('label') ?? el)?.scrollIntoView({ block: 'nearest' });
  }
  /** Never a dead button: pressing it shows what is missing. */
  function submit(): void {
    if (send.isPending || !canSend) return;
    setNotice(null);
    if (Date.now() - changedAt.current < CALM_MS) return setNotice(CHANGED);
    setTried(true);
    const wrong = blanks.findIndex((b) => !values[b] || tooLong(b, values[b]));
    const missing = source?.isOfficial
      ? !message ? (how === null ? 'how' : 'pick') : wrong >= 0 ? `blank-${wrong}` : null
      : text && textOver <= 0 ? null : 'text';
    if (missing) return focus(missing);
    if (!nc.agreed) return focus('agreed');
    sendOnce();
  }

  // Send goes away when the server refused it, or when something changed meanwhile. The keyboard must not get lost with it.
  const couldSend = useRef(canSend);
  useEffect(() => {
    const isGone = couldSend.current && !canSend;
    couldSend.current = canSend;
    if (!isGone) return;
    const frame = requestAnimationFrame(() => {
      const at = document.activeElement;
      if (at && at !== document.body && !at.matches('[role="dialog"]')) return;
      const next = body.current?.querySelector<HTMLElement>('[data-refused]') ?? body.current?.querySelector<HTMLElement>('[data-field="to"]');
      next?.focus();
      next?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [canSend]);

  function scrollTo(from: Element, to: Element): void {
    const box = body.current;
    if (!box) return;
    const [frame, top, bottom] = [box.getBoundingClientRect(), from.getBoundingClientRect().top, to.getBoundingClientRect().bottom];
    if (top < frame.top) box.scrollTop -= frame.top - top + 8;
    else if (bottom > frame.bottom - 8) box.scrollTop += Math.min(bottom - frame.bottom + 8, top - frame.top - 8);
  }
  // With the keyboard of a phone open, what we found lies below the visible part.
  const answer = [nc.to, problem, isLooking, isNobody, found?.kind, read?.state, lookUp.isError].join();
  useLayoutEffect(() => {
    if (whoBox.current?.contains(document.activeElement)) scrollTo(whoBox.current, whoBox.current);
  }, [answer]);

  /** On a phone the blanks lie below the visible part: the first empty one and its message come into view. The keyboard stays where it is. */
  const isAnswered = useRef(false);
  useLayoutEffect(() => {
    if (!isAnswered.current) return;
    isAnswered.current = false;
    const box = body.current;
    const answer = box?.querySelector('.how ~ .answer');
    const last = answer ?? box?.querySelector('.gets');
    if (!box || !last) return;
    const empty = [...box.querySelectorAll<HTMLInputElement>('.new-blanks input')].find((x) => !x.value.trim());
    scrollTo(answer ?? empty?.closest('label') ?? last, last);
  });

  // ---------- the window ----------

  const explains = isKnown && usable.length > 0
    ? 'WhatsApp only lets you start with a message it has approved. When they answer, you can write in your own words.'
    : `${MEET} You also need one to write first.`;
  const onPhone = number?.phoneApp ? ` Or start the chat on the phone with ${formatPhone(number.displayPhone)}, at no cost.` : '';
  const usLink = noAds && number && (
    <Answer title="WhatsApp delivers no advertising to US numbers" action={<CopyLink number={number} />}>
      Give them this link so they write first: <span className="digits">{linkTo(number)}</span>
    </Answer>
  );
  const picker = (button: React.ReactNode, purpose: NewChat['how']): JSX.Element | null =>
    !number ? null : (
      <ApprovedPicker
        number={number}
        usable={{ ...options, data: options.data && forPicker(mine?.messages ?? [], purpose, !!found?.isInUnitedStates, isFull, isKnown) } as UseQueryResult<ApprovedForChat>}
        isOpen={isChoosing}
        onOpenChange={setChoosing}
        chosenId={message?.id}
        isFirst
        onPick={(m) => {
          isAnswered.current = true;
          change({ how: purpose, picks: { ...nc.picks, [`${number.wabaId} ${purpose}`]: { id: m.id, name: m.name } } });
        }}
        onPicked={() => requestAnimationFrame(() => {
          const empty = [...(body.current?.querySelectorAll<HTMLInputElement>('.new-blanks input') ?? [])].find((x) => !x.value.trim());
          focus(empty?.dataset.field ?? 'agreed');
        })}
        onMake={() => make({ wabaId: number.wabaId, name: '', text: '', language: 'en', examples: {}, purpose: null })}
      >
        {button}
      </ApprovedPicker>
    );
  const fill = message && !noAds && (
    <>
      {blanks.length > 0 && (
        <div className="new-blanks">
          {blanks.map((b, i) => (
            <label key={b} className="soft block min-w-0 text-xs">
              <span className="cut mb-1" dir="auto">
                {b}
              </span>
              <Input
                data-field={`blank-${i}`}
                className="text-foreground"
                dir="auto"
                autoComplete="off"
                enterKeyHint="next"
                value={valueOf(b)}
                placeholder={message.examples[b] ? `such as ${message.examples[b]}` : ''}
                aria-invalid={(hasTried && !values[b]) || !!tooLong(b, values[b])}
                aria-describedby="new-chat-blanks-help"
                onChange={(e) => change({ values: { ...nc.values, [b]: e.target.value } })}
                onKeyDown={(e) => {
                  // To the next blank, then to the tick box. It never sends.
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  if (!e.repeat) focus(i + 1 < blanks.length ? `blank-${i + 1}` : 'agreed');
                }}
              />
            </label>
          ))}
        </div>
      )}
      <p id="new-chat-blanks-help" className="help" data-bad role="status">
        {longBlank ?? (hasTried && blanks.some((b) => !values[b]) && 'Fill in every blank.')}
      </p>
      <div className="gets">
        <p className="cost">
          <span dir="auto">{callName ?? who}</span> will get:
        </p>
        <div className="bubble" data-preview dir="auto">
          {filledText(message.text, Object.fromEntries(blanks.map((b) => [b, values[b] || `[${b}]`])))}
        </div>
        {message.purpose && <p className="cost mt-2">What you want to say comes next, when they answer.</p>}
      </div>
    </>
  );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogContent
        className="new-chat flex max-w-[560px] flex-col gap-0 overflow-hidden p-0"
        data-color={colorOf(number)}
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (fieldOf(number || from.length === 1 ? 'to' : 'from') ?? fieldOf('to'))?.focus();
        }}
        returnFocus={(opener) => {
          if (!hasSent.current) return opener;
          (document.activeElement as HTMLElement | null)?.blur();
          focusOpened();
        }}
      >
        <DialogHeader className="flex-none px-5 pb-2 pt-5 max-[760px]:px-4 max-[760px]:pt-4">
          <DialogTitle>New chat</DialogTitle>
        </DialogHeader>
        <div ref={body} className="new-chat-body thin-scroll">
          {from.length > 1 ? (
            <fieldset>
              <legend>Which number do you write from?</legend>
              <div className="from-grid">
                {from.map((f) => (
                  <FromCard
                    key={f.number.id}
                    from={f}
                    isChosen={f.number.id === number?.id}
                    isStart={f.number.id === (number ?? usableNumbers[0]?.number)?.id}
                    hasChat={chats.some((c) => c.whatsappNumberId === f.number.id)}
                    onChoose={() => {
                      change({ from: f.number.id });
                      setNotice(null);
                      setRefused(false);
                    }}
                  />
                ))}
              </div>
            </fieldset>
          ) : (
            from[0] && (
              <div className="from-one">
                <span className="text-sm font-medium">From</span>
                <NumberTag number={from[0].number} />
                <span className="soft digits">{from[0].off ?? formatPhone(from[0].number.displayPhone)}</span>
              </div>
            )
          )}

          {usableNumbers.length === 0 && from[0] && <NoneToChoose from={from} reader={readerOf(from[0].number)} />}

          <div ref={whoBox}>
            <Label htmlFor="new-chat-to" className="mb-1.5 block">
              Who do you write to?
            </Label>
            <PeopleField value={nc.to} people={hasPerson ? [] : people} isWrong={!!problem} onType={type} onChoose={choose} onShow={setListed} />
            {!nc.person && isLocal(nc.to) && read?.state !== 'WHICH' && !(read?.state === 'OK' && read.isCodeFound) && (
              <div className="country">
                <Label htmlFor="new-chat-country">Country</Label>
                <span className="min-w-0 flex-1">
                  <Select id="new-chat-country" value={country} onChange={(e) => change({ country: e.target.value, sure: null, how: null, agreed: false })}>
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </span>
              </div>
            )}
            <div id="new-chat-to-help" role="status">
              {problem ? (
                <p className="help" data-bad>
                  {problem}
                </p>
              ) : isLooking ? (
                <p className="looking">
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                  Looking for a chat you already have…
                </p>
              ) : hasPerson ? (
                <p className="help">
                  {contact?.hidden
                    ? `${contact.username ? `@${contact.username}, number` : 'Number'} hidden.`
                    : contact
                      ? `${formatPhone(contact.waId)}.`
                      : `${opening(found?.kind === 'NEW' && !found.isElsewhere, read?.state === 'OK' && read.isCodeFound)}${formatPhone(phone!)}${read?.state === 'OK' && read.country ? `, ${read.country}` : ''}.`}
                  {!number && usableNumbers.length > 0 && ' Now choose which number you write from.'}
                </p>
              ) : isNobody && !isUsername ? (
                <p className="help">Nobody found with this name. To write to someone new, enter their phone number.</p>
              ) : read?.state === 'WHICH' ? (
                <p className="help">Which number do you mean?</p>
              ) : null}
            </div>
            {(isDoubtful || meant.length > 1 || (read?.state === 'OK' && read.other)) && !own && (
              <div className="meant">
                {isDoubtful && (
                  <button type="button" className="text-button" onClick={() => mean({ sure: read.phone })}>
                    It is right
                  </button>
                )}
                {(read?.state === 'WHICH' ? read.phones : read?.state === 'OK' && read.other && isSettled ? [read.other] : []).map((p) => (
                  <button key={p} type="button" className="text-button digits" onClick={() => mean({ to: formatPhone(p) })}>
                    {read?.state === 'WHICH' ? formatPhone(p) : `I mean ${formatPhone(p)}`}
                  </button>
                ))}
              </div>
            )}
            {!!to && lookUp.isError && (
              <Answer
                title={apiErrorStatus(lookUp.error) === 429 ? 'Too many numbers' : 'We could not look for a chat'}
                isBad
                action={
                  apiErrorStatus(lookUp.error) !== 429 && (
                    <Button variant="outline" busy={lookUp.isFetching} onClick={() => {
                        focus('to');
                        void lookUp.refetch();
                      }}>
                      Try again
                    </Button>
                  )
                }
              >
                {apiErrorMessage(lookUp.error, 'Check your internet connection.', SERVER_PROBLEM)}
              </Answer>
            )}
            {isUsername && (
              <Answer title="You can’t start a chat with a username" action={number && <CopyLink number={number} />}>
                The customer has to write first.{' '}
                {number ? (
                  <>
                    Give them this link to {name}: <span className="digits">{linkTo(number)}</span>
                  </>
                ) : (
                  'Choose a number above to get its link.'
                )}
              </Answer>
            )}
            {found && number && (
              <Found
                found={found}
                who={who}
                short={short}
                number={number}
                isLater={!!source?.isLater}
                isRefused={isRefused}
                helpers={reader?.helpers ?? 'an admin'}
                onOpen={openChat}
              />
            )}
            {isFull && !isUsername && (!hasPerson || found?.kind === 'NEW') && (
              <Answer title="WhatsApp’s limit for today is reached" isBad isRefused={isRefused}>
                You can still answer anyone who wrote in the last 24 hours. To write to somebody new,{' '}
                {canWriteFirst() && !contact?.hidden ? `choose ${canWriteFirst()}, or ` : ''}try again tomorrow.
              </Answer>
            )}
          </div>

          {isGoing && number && reader && source.isOfficial && !options.data && (
            options.isError ? (
              <Answer
                title="Approved messages did not load"
                isBad
                action={
                  <Button variant="outline" busy={options.isFetching} onClick={() => {
                      focus('to');
                      void options.refetch();
                    }}>
                    Try again
                  </Button>
                }
              >
                {loadProblem(options.error)}
              </Answer>
            ) : (
              <p className="looking" role="status">
                <LoaderCircle aria-hidden="true" className="animate-spin" />
                Loading approved messages…
              </p>
            )
          )}

          {isGoing && number && reader && options.data && asks && (
            <AskedQuestion
              who={callName}
              answer={nc.how}
              isMissing={hasTried && nc.how === null}
              onAnswer={(answer) => {
                isAnswered.current = true;
                setNotice(null);
                change({ how: answer });
              }}
            >
              {nc.how !== 'OTHER' && nc.how !== null && (usLink || (choices.length === 0 && (
                <NotYet
                  number={number}
                  messages={mine?.messages ?? []}
                  reader={reader}
                  company={user.organizationName}
                  all={account?.messages}
                  onMake={make}
                  purpose={nc.how}
                  others={canWriteFirst(nc.how)}
                />
              )))}
              {nc.how === null && (
                <p className="help">
                  {explains}
                  {onPhone}
                </p>
              )}
              {others.length > 0 && nc.how !== 'OTHER' && !(nc.how !== null && choices.length > 1) &&
                picker(
                  <button type="button" className="text-button new-chat-other">
                    Or choose another approved message…
                  </button>,
                  'OTHER',
                )}
              {!hasPicker && fill}
            </AskedQuestion>
          )}

          {isGoing && number && reader && options.data && source.isOfficial && how !== null && hasPicker && !(noAds && how === 'FIRST_MESSAGE') && (
            choices.length > 0 ? (
              <div>
                <span id="new-chat-pick" className="mb-1.5 block text-sm font-medium">
                  {how !== 'OTHER' ? 'Which message fits?' : asks ? 'Another approved message' : 'What do you want to say?'}
                </span>
                {picker(
                  <button type="button" className="pick" data-field="pick" aria-labelledby="new-chat-pick new-chat-picked">
                    <span id="new-chat-picked" className={message ? 'cut' : 'cut soft'} dir="auto">
                      {message ? message.name : 'Choose an approved message'}
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </button>,
                  how,
                )}
                <p className="help" data-bad={(!message && (hasTried || !!picked)) || undefined} role="status">
                  {!message && picked
                    ? `“${picked.name}” can’t be sent any more. Choose another. `
                    : hasTried && !message
                      ? 'Choose a message first. '
                      : ''}
                  <span className="soft font-normal">
                    {explains}
                    {onPhone}
                  </span>
                </p>
                {usLink || fill}
              </div>
            ) : (
              <NoneFor number={number} messages={(mine?.messages ?? []).filter((m) => !m.purpose)} reader={reader} onMake={make} />
            )
          )}

          {isGoing && !source.isOfficial && (
            <div>
              <Label htmlFor="new-chat-text" className="mb-1.5 block">
                Message
              </Label>
              <textarea
                id="new-chat-text"
                data-field="text"
                rows={3}
                dir="auto"
                value={nc.text}
                aria-invalid={(hasTried && !text) || textOver > 0}
                aria-describedby="new-chat-text-help"
                className="block min-h-[80px] w-full resize-y rounded-md border border-input bg-[var(--field)] px-3 py-2 text-base leading-[1.45] aria-[invalid=true]:border-destructive sm:text-sm"
                onChange={(e) => change({ text: e.target.value })}
              />
              <div id="new-chat-text-help">
                <p className="help" data-bad role="status">
                  {textOver > 0 ? `${LONGEST_TEXT.toLocaleString('en')} characters at most: ${textOver.toLocaleString('en')} too many.` : hasTried && !text && 'Write a message first.'}
                </p>
                <p className="risk">
                  <TriangleAlert aria-hidden="true" />
                  <span>
                    WhatsApp can block <bdi>{name}</bdi> if it writes to many strangers. Write only to people who expect it.
                  </span>
                </p>
              </div>
            </div>
          )}

          {canSend && (
            <AgreedBox
              company={user.organizationName}
              isAlone={isAlone}
              hasAsked={how === 'ASKED_US'}
              checked={nc.agreed}
              isMissing={hasTried && !nc.agreed}
              onChange={(agreed) => change({ agreed })}
            />
          )}
        </div>

        <div className="new-chat-foot">
          {failure && canSend && <Problem>{failure}</Problem>}
          {canSend && message && (
            <div className="new-chat-price">
              <p role="alert" className="help" data-bad>
                {notice}
              </p>
              <ChargeLine isAdvertising={message.isAdvertising} />
            </div>
          )}
          {!canSend && notice && (
            <p role="alert" className="help new-chat-price" data-bad>
              {notice === CHANGED ? 'Nothing was sent: this message changed.' : notice}
            </p>
          )}
          <div className="new-chat-buttons">
            {isOld && (
              <Button
                variant="ghost"
                disabled={send.isPending}
                onClick={() => {
                  useInboxStore.setState({ newChat: { ...EMPTY, from: number?.id ?? null } });
                  setOld(false);
                  setTried(false);
                  setNotice(null);
                  setRefused(false);
                  focus('to');
                }}
              >
                Start again
              </Button>
            )}
            <Button variant="outline" disabled={send.isPending} onClick={close}>
              Cancel
            </Button>
            {canSend && (
              <Button variant="number" className="new-chat-send" busy={send.isPending} onKeyDown={(e) => e.repeat && e.preventDefault()} onClick={submit}>
                <span className="cut">{send.isPending ? 'Sending…' : `Send from ${name}`}</span>
              </Button>
            )}
          </div>
        </div>
        {making && account && numbers && (
          <ApprovedMaker
            start={making}
            owner={`${user.organizationId} ${user.id}`}
            accounts={[account]}
            numbers={numbers}
            onClose={() => {
              setMaking(null);
              void qc.invalidateQueries({ queryKey: NEW_CHAT_OPTIONS });
            }}
            toTitle={() => fieldOf('how') ?? fieldOf('pick') ?? fieldOf('to')}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

/** How the line under the field begins. */
const opening = (isNew: boolean, isCodeFound: boolean): string =>
  isCodeFound ? (isNew ? 'New, read as ' : 'Read as ') : isNew ? 'New: ' : '';

/** What to call somebody new: as it was typed at the top. A first name that was corrected in the message replaces only the first one. A name with a title stays: what stands in the message was no correction. */
function fullName(typed: string, first: string | undefined): string {
  if (!first || first === firstName(typed) || hasTitle(typed)) return typed;
  const rest = typed.split(' ').slice(1).join(' ');
  return rest && !first.endsWith(rest) ? `${first} ${rest}` : first;
}

const withoutName = ({ 'First name': _, ...values }: Record<string, string>): Record<string, string> => values;

/** The zeros that people dial at home are not part of the number. */
function searchedDigits(text: string): string {
  const digits = digitsOf(text).replace(/^0+/, '');
  return digits.length > 3 ? digits : '';
}

/** The messages in the form in which the list in a chat gets them. */
function forPicker(all: FirstChoice[], how: NewChat['how'], isInUS: boolean, limitReached: boolean, isKnown: boolean): ApprovedForChat {
  const mine = all.filter((m) => (how === 'OTHER' ? !m.purpose : m.purpose === how));
  return {
    messages: mine.filter(isUsable).map((m) => ({ ...m, block: isInUS && m.isAdvertising ? 'US' : null })),
    waiting: mine.filter((m) => m.state === 'waiting' || m.state === 'sending').map((m) => m.name),
    undecided: mine.filter((m) => m.state === 'decide').length,
    hasAny: mine.length > 0,
    limitReached,
    isKnown,
    sentAt: null,
    sentId: null,
  };
}

function FromCard({ from: { number, off }, isChosen, isStart, hasChat, onChoose }: {
  from: FromNumber;
  isChosen: boolean;
  /** Where the keyboard starts. */
  isStart: boolean;
  hasChat: boolean;
  onChoose: () => void;
}): JSX.Element {
  return (
    <label className="from-card" data-color={colorOf(number)}>
      <input type="radio" name="new-chat-from" data-field={isStart ? 'from' : undefined} checked={isChosen} disabled={!!off} onChange={onChoose} />
      <SimMark detailed />
      <span className="from-about">
        <span className="from-name">
          <NumberName number={number} phoneShown="always" />
        </span>
        <span className="from-what digits">
          <span className="cut">{off ?? formatPhone(number.displayPhone)}</span>
          {hasChat && <b>Has a chat</b>}
        </span>
      </span>
      {isChosen && <Check aria-hidden="true" className="from-tick" strokeWidth={2.6} />}
    </label>
  );
}

/** A chat that is there already, or a person this number cannot reach. */
function Found({ found, who, short, number, isLater, isRefused, helpers, onOpen }: {
  found: NonNullable<ReturnType<typeof useLookUp>['data']>;
  who: string;
  short: string | null;
  number: WhatsAppNumber;
  isLater: boolean;
  isRefused: boolean;
  helpers: string;
  onOpen: (conversationId: string) => void;
}): JSX.Element | null {
  const numbers = useNumbers().data;
  const name = numberName(number, numbers);
  const chat = found.chats.find((c) => c.whatsappNumberId === number.id) ?? found.chats[0];
  const on = numbers?.find((n) => n.id === chat?.whatsappNumberId);
  const open = (label: string, isMain = false): React.ReactNode =>
    chat && (
      <Button variant={isMain ? 'number' : 'outline'} onClick={() => onOpen(chat.conversationId)}>
        {label}
      </Button>
    );
  switch (found.kind) {
    case 'OWN':
      return null;
    case 'OPEN':
      return (
        <Answer title={`You already have a chat with ${who}`} isRefused={isRefused} action={open('Open chat', true)}>
          It is on <NumberTag number={number} />
        </Answer>
      );
    case 'TEAMMATE':
      return (
        <Answer title="A teammate already has a chat with this person" isRefused={isRefused}>
          It is on <NumberTag number={number} />. Ask {helpers} if you should take it over. That way the customer does not get two answers.
        </Answer>
      );
    case 'HIDDEN':
      return (
        <Answer title={`${name} can’t write to ${who}`} action={open('Open chat')}>
          They hide their phone number. Only numbers of the same Meta business can reach them. Write in the chat you have on{' '}
          <NumberTag number={on} />
        </Answer>
      );
    case 'NEW':
      return (
        <>
          {isLater && (
            <Answer title="Approved messages come later for this number" action={<CopyLink number={number} />}>
              It is connected through 360dialog, and WhatsApp only lets you write first with an approved message. Choose another number above, or
              give {short ?? 'this person'} this link so they write first: <span className="digits">{linkTo(number)}</span>
            </Answer>
          )}
          {!isLater && found.isElsewhere && (
            <Answer title="A teammate already has a chat with this person">
              It is on another of your company’s numbers. From {name} they get a second chat. If you are not sure, ask {helpers} first.
            </Answer>
          )}
          {!isLater && chat && (
            <Answer title={`${short ?? who} already writes with you on another number`} action={open('Open that chat')}>
              On <NumberTag number={on} />. From {name} they get a second chat with you.
            </Answer>
          )}
        </>
      );
  }
}

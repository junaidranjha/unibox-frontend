import type { LiveAlert } from '@/types/api';
import { APP_NAME } from './brand';
import { playSound, wakeSound } from './sound';
import { useAlertStore, type PopupState } from './stores/alert.store';
import { TOUCH } from './stores/ui.store';

/**
 * Sound and pop-ups in this browser. The server says who gets an alert, and every open tab hears it. All tabs
 * decide alike, and one of them makes the sound and one the pop-up: whichever holds that lock. A lock also says
 * which chat somebody is looking at, and is gone by itself when its tab closes or crashes. Without locks, as on a
 * page without https, each tab is on its own.
 */
const LOCK = 'ingenioustrio:';
const POPUPS = `${LOCK}pop-ups`;
const SOUND = `${LOCK}sound`;
const LOOKING = `${LOCK}looking:`;
const CHANNEL = 'ingenioustrio-alerts';

/** What arrives this close together makes one sound and one pop-up. */
const TOGETHER_MS = 5_000;
/** More from the same chat is silent this long, unless somebody looked at it meanwhile. */
const SAME_CHAT_MS = 5 * 60_000;

export interface PopupWords {
  title: string;
  text: string;
}
interface Host {
  words: (alerts: LiveAlert[]) => PopupWords;
  /** The chat on the screen of this tab, whether somebody looks at it or not. */
  chatOnScreen: () => string | null;
  /** Null: only the inbox. */
  open: (chat: string | null) => void;
}
type News = { seen: string } | { soundIsOn: true };

let host: Host | null = null;
let channel: BroadcastChannel | null = null;
let hasPopups = false;
let hasSound = false;
let looking: { at: string; stop: () => void } | null = null;
let queue = Promise.resolve();
let together = { since: 0, sounded: false, messages: new Map<string, LiveAlert>() };
/** When there was last a sound, and a pop-up, about a chat. Apart, because one can come without the other. */
const sounded = new Map<string, number>();
const popped = new Map<string, number>();
let shown: { popup: Notification; chats: string[] }[] = [];

const locksOf = (): LockManager | undefined => navigator.locks;

/** Holds a lock until the returned function is called, as soon as nobody else does. */
function hold(name: string, onHeld?: () => void): () => void {
  let isOver = false;
  let free = (): void => undefined;
  const locks = locksOf();
  if (!locks) onHeld?.();
  void locks?.request(name, () => {
    if (isOver) return undefined;
    onHeld?.();
    return new Promise<void>((done) => (free = done));
  });
  return () => {
    isOver = true;
    free();
  };
}

/** What the browser allows now. People change it in its own settings, too. */
function readPopups(): PopupState {
  return matchMedia(TOUCH).matches || !window.isSecureContext || !('Notification' in window) ? 'none' : Notification.permission;
}
const followPopups = (): void => {
  const popups = readPopups();
  if (popups !== useAlertStore.getState().popups) useAlertStore.setState({ popups, isUnanswered: false });
};

/** Somebody looks at this chat, in any tab: the next message there is news again, and its pop-up may go. */
function wasSeen(chat: string): void {
  for (const told of [sounded, popped]) for (const key of told.keys()) if (key.endsWith(chat)) told.delete(key);
  together.messages.delete(chat);
  shown = shown.filter(({ popup, chats }) => {
    if (!chats.includes(chat)) return true;
    chats.splice(chats.indexOf(chat), 1);
    if (chats.length === 0) popup.close();
    return chats.length > 0;
  });
}

/** What came while no tab could make a sound was not heard, so it does not count. */
export function soundIsOn(): void {
  if (useAlertStore.getState().isSilent) {
    sounded.clear();
    together.sounded = false;
  }
  useAlertStore.setState({ isSilent: false });
}

/** Call it when the chat on the screen, or whether anybody looks at this tab, may have changed. */
export function noticeLooking(): void {
  const isHere = document.visibilityState === 'visible' && document.hasFocus();
  const at = host && isHere ? (host.chatOnScreen() ?? '') : null;
  if (at === (looking?.at ?? null)) return;
  looking?.stop();
  looking = at === null ? null : { at, stop: hold(`${LOOKING}${at}`) };
  if (!at) return;
  wasSeen(at);
  channel?.postMessage({ seen: at } satisfies News);
}

async function heldLocks(): Promise<string[]> {
  const { held } = (await locksOf()?.query()) ?? {};
  if (held) return held.map((l) => l.name ?? '');
  return [...(looking ? [`${LOOKING}${looking.at}`] : []), ...(hasSound ? [SOUND] : [])];
}

function showPopup({ title, text }: PopupWords, chats: string[], tag: string): void {
  try {
    // Ours is the only sound. The same tag replaces an earlier one without showing it anew.
    const popup = new Notification(title, { body: text, tag, icon: '/icon-192.png', silent: true });
    shown = [...shown.filter((s) => s.popup.tag !== tag), { popup, chats: [...chats] }];
    while (shown.length > 20) shown.shift()!.popup.close(); // none may stay after signing out
    popup.onclick = () => {
      window.focus();
      host?.open(chats.length === 1 ? chats[0] : null);
      popup.close();
    };
  } catch {
    useAlertStore.setState({ popups: 'none' }); // some browsers have them only for installed pages
  }
}

async function hear(alert: LiveAlert): Promise<void> {
  if (!host) return;
  const chat = alert.conversationId ?? '';
  const key = `${alert.kind}:${chat}`;
  const held = await heldLocks();
  const isHere = held.some((name) => name.startsWith(LOOKING));
  if (chat && held.includes(`${LOOKING}${chat}`)) return;

  const now = Date.now();
  if (now - together.since > TOGETHER_MS) together = { since: now, sounded: false, messages: new Map() };
  const isMessage = alert.kind === 'MESSAGE';
  const isNews = (told: Map<string, number>): boolean => {
    if (now - (told.get(key) ?? 0) <= SAME_CHAT_MS) return false;
    told.set(key, now);
    return true;
  };

  if (alert.sound && isNews(sounded) && !together.sounded) {
    together.sounded = true;
    if (!held.includes(SOUND)) useAlertStore.setState({ isSilent: true });
    // Not awaited: speakers can take a second to wake, and the pop-up need not wait for them.
    else if (hasSound) void playSound().then((played) => !played && useAlertStore.setState({ isSilent: true }));
  }

  if (!alert.popup || isHere) return;
  const { popups, miss } = useAlertStore.getState();
  if (popups === 'default') miss(chat);
  if (popups !== 'granted') return;
  // One that is on the screen now gets the newest words.
  if (!isNews(popped) && !(isMessage && together.messages.has(chat))) return;
  if (isMessage) {
    together.messages.delete(chat); // to the end
    together.messages.set(chat, alert);
  }
  if (!hasPopups) return;
  const all = isMessage ? [...together.messages.values()] : [alert];
  showPopup(host.words(all), all.flatMap((a) => a.conversationId ?? []), isMessage ? `messages:${together.since}` : `${key}:${now}`);
}

/** One after the other, so that all tabs decide alike. */
export function hearAlert(alert: LiveAlert): void {
  queue = queue.then(() => hear(alert)).catch(() => undefined);
}

/** For the examples in Settings, and as a first sight of it. */
export const showExample = (words: PopupWords): void => showPopup(words, [], `example:${Date.now()}`);

/** The browser asks. Null when it got no answer. */
export async function askForPopups(): Promise<'granted' | 'denied' | null> {
  useAlertStore.setState({ isAsking: true, isUnanswered: false });
  const answer = await Notification.requestPermission();
  useAlertStore.setState({ isAsking: false, popups: answer, isUnanswered: answer === 'default', ...(answer !== 'default' && { missed: [] }) });
  if (answer === 'granted') showExample({ title: `Pop-ups are on · ${APP_NAME}`, text: 'New messages will look like this.' });
  return answer === 'default' ? null : answer;
}

/** Runs in each tab while somebody is signed in. */
export function startAlerts(newHost: Host): () => void {
  host = newHost;
  const stops: (() => void)[] = [];
  const on = (target: EventTarget, names: string[], run: () => void): void => {
    for (const name of names) target.addEventListener(name, run);
    stops.push(() => names.forEach((name) => target.removeEventListener(name, run)));
  };

  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = ({ data }: MessageEvent<News>) =>
      'seen' in data ? wasSeen(data.seen) : soundIsOn();
  }
  stops.push(hold(POPUPS, () => (hasPopups = true)));

  followPopups();
  on(window, ['focus', 'blur'], noticeLooking);
  on(document, ['visibilitychange'], noticeLooking);
  on(window, ['focus'], followPopups);
  let permission: PermissionStatus | undefined;
  navigator.permissions
    ?.query({ name: 'notifications' })
    .then((status) => {
      permission = status;
      if (host === newHost) status.onchange = followPopups;
    })
    .catch(() => undefined);

  // After the click or key itself is handled: the strip about it must not vanish from under the finger.
  let isAwake = false;
  const wake = async (): Promise<void> => {
    if (isAwake || !(await wakeSound()) || isAwake || host !== newHost) return;
    isAwake = true;
    stops.push(hold(SOUND, () => (hasSound = true)));
    soundIsOn();
    channel?.postMessage({ soundIsOn: true } satisfies News);
  };
  on(window, ['click', 'keyup'], () => void wake());
  if (navigator.userActivation?.hasBeenActive) void wake(); // they just signed in

  noticeLooking();
  return () => {
    host = null;
    stops.forEach((stop) => stop());
    looking?.stop();
    looking = null;
    channel?.close();
    channel = null;
    if (permission) permission.onchange = null;
    hasPopups = false;
    hasSound = false;
    sounded.clear();
    popped.clear();
    shown.forEach(({ popup }) => popup.close());
    shown = [];
    useAlertStore.setState({ missed: [], isSilent: false, isUnanswered: false });
  };
}

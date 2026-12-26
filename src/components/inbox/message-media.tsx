'use client';

import { FileText, Image as ImageIcon, Mic, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isExpiredMediaUrl, resolveMediaUrl } from '@/lib/api/media';
import { useObjectUrl } from '@/lib/hooks/use-object-url';
import type { ShownMessage } from '@/lib/timeline';
import { VoicePlayer } from './voice-player';

const KINDS = {
  IMAGE: { name: 'Photo', icon: ImageIcon },
  VIDEO: { name: 'Video', icon: Video },
  AUDIO: { name: 'Audio', icon: Mic },
  DOCUMENT: { name: 'Document', icon: FileText },
} as const;
type MediaType = keyof typeof KINDS;

/** Incoming files are fetched just after the message; give that this long before giving up. */
const ARRIVING_MS = 90_000;

export const isMedia = (message: ShownMessage): message is ShownMessage & { type: MediaType } =>
  message.type in KINDS;

/** Pictures fill their bubble; everything else sits inside it. */
export const isPicture = (message: ShownMessage): boolean =>
  (message.type === 'IMAGE' || message.type === 'VIDEO') && !!(message.mediaUrl || message.outgoing?.file);

interface Props {
  message: ShownMessage & { type: MediaType };
  onPhone: boolean;
  /** Resolves to a newly signed link, or null if there is none. */
  getNewUrl: (messageId: string) => Promise<string | null>;
}

export function MessageMedia({ message, onPhone, getNewUrl }: Props): JSX.Element {
  // Keep showing our own copy after the server has the file, so the picture does not flash.
  const [file] = useState(message.outgoing?.file);
  const local = useObjectUrl(file);
  if (file && !local) return <Missing message={message} hint="Loading…" />;

  if (local) return <Media key={local} message={message} src={local} getNewUrl={getNewUrl} />;
  if (message.mediaUrl) {
    return <Media message={message} src={resolveMediaUrl(message.mediaUrl)} getNewUrl={getNewUrl} />;
  }
  return <Arriving message={message} onPhone={onPhone} />;
}

function Arriving({ message, onPhone }: Pick<Props, 'message' | 'onPhone'>): JSX.Element {
  const left = (): number =>
    message.direction === 'INBOUND' ? ARRIVING_MS - (Date.now() - new Date(message.createdAt).getTime()) : 0;
  const [waiting, setWaiting] = useState(() => left() > 0);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setWaiting(false), left());
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the message's time never changes
  }, [waiting]);
  const elsewhere = onPhone
    ? 'Open it in WhatsApp on your phone'
    : message.direction === 'INBOUND'
      ? 'It did not arrive here. Ask them to send it again.'
      : 'This file is not available here';
  return <Missing message={message} hint={waiting ? 'Loading…' : elsewhere} />;
}

function Missing({ message, hint }: { message: Props['message']; hint: string }): JSX.Element {
  const { name, icon: Icon } = KINDS[message.type];
  return (
    <div className="attachment">
      <Icon aria-hidden="true" />
      <span className="min-w-0">
        <b className="cut">{message.fileName ?? message.label ?? name}</b>
        <small className="bubble-soft">{hint}</small>
      </span>
    </div>
  );
}

function Media({ message, src, getNewUrl }: Omit<Props, 'onPhone'> & { src: string }): JSX.Element {
  // Links are re-signed on every fetch. Keep the first one while it works, so that a refetch
  // does not reload images or interrupt playback.
  const [url, setUrl] = useState(src);
  const [renewed, setRenewed] = useState(false);
  const [failed, setFailed] = useState(false);

  async function replaceUrl(): Promise<string | null> {
    // One new link is enough: if that fails too, the file itself is the problem.
    const next = renewed || message.outgoing ? null : await getNewUrl(message.id).catch(() => null);
    setRenewed(true);
    if (next) setUrl(next);
    else setFailed(true);
    return next;
  }

  /** A link followed in a new tab gives us no error event, so check its expiry on click. */
  async function openLink(e: React.MouseEvent): Promise<void> {
    if (!isExpiredMediaUrl(url)) return;
    e.preventDefault();
    // Opened before waiting, or the browser would block it as a popup.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    const next = await replaceUrl();
    if (tab && next) tab.location.href = next;
    else tab?.close();
  }

  if (failed) return <Missing message={message} hint="This file could not be loaded" />;

  const onError = (): void => void replaceUrl();
  const link = { href: url, target: '_blank', rel: 'noreferrer', onClick: openLink } as const;
  const name = message.label ?? KINDS[message.type].name;

  switch (message.type) {
    case 'IMAGE':
      return (
        <a {...link} className="block" aria-label={message.text ? `Photo: ${message.text}` : 'Photo'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" onError={onError} />
        </a>
      );
    case 'VIDEO':
      return <video src={url} controls preload="metadata" onError={onError} />;
    case 'AUDIO':
      return <VoicePlayer src={url} label={name} onError={onError} />;
    case 'DOCUMENT':
      return (
        <a {...link} className="attachment !no-underline">
          <FileText aria-hidden="true" />
          <span className="min-w-0">
            <b className="cut">{message.fileName ?? name}</b>
            <small className="bubble-soft">Open document</small>
          </span>
        </a>
      );
  }
}

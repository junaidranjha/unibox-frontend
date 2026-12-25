'use client';

import { useState } from 'react';
import { isExpiredMediaUrl, resolveMediaUrl } from '@/lib/api/media';
import type { Message } from '@/types/api';

const MEDIA_TYPES = ['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT'];

export function hasMedia(message: Message): message is Message & { mediaUrl: string } {
  return !!message.mediaUrl && MEDIA_TYPES.includes(message.type);
}

interface Props {
  message: Message & { mediaUrl: string };
  /** Resolves to a different link than `failedUrl`, or null if there is none to try. */
  getNewUrl: (messageId: string, failedUrl: string) => Promise<string | null>;
}

export function MessageMedia({ message, getNewUrl }: Props): JSX.Element {
  // Links are re-signed on every fetch. Keep the first one while it works, so that a refetch
  // does not reload images or interrupt playback.
  const [url, setUrl] = useState(() => resolveMediaUrl(message.mediaUrl));
  const [failed, setFailed] = useState(false);

  async function replaceUrl(): Promise<string | null> {
    const next = await getNewUrl(message.id, url);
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

  if (failed) {
    return (
      <em className="mb-1 block text-xs opacity-70">
        This {message.type.toLowerCase()} could not be loaded
      </em>
    );
  }

  const onError = (): void => void replaceUrl();
  const onClick = (e: React.MouseEvent): void => void openLink(e);

  switch (message.type) {
    case 'IMAGE':
      return (
        <a href={url} target="_blank" rel="noreferrer" onClick={onClick}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={message.text ?? 'image'}
            className="mb-1 max-h-72 rounded-lg"
            onError={onError}
          />
        </a>
      );
    case 'VIDEO':
      return <video src={url} controls className="mb-1 max-h-72 rounded-lg" onError={onError} />;
    case 'AUDIO':
      return <audio src={url} controls className="mb-1 w-56" onError={onError} />;
    default:
      return (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="mb-1 block underline"
          onClick={onClick}
        >
          {message.text ?? 'Open document'}
        </a>
      );
  }
}

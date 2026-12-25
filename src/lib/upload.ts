import { toast } from 'sonner';
import { useInboxStore } from './stores/inbox.store';
import { APP_NAME } from '@/lib/brand';

/** What the server accepts, so people hear at once when a file cannot be sent. Keep in step with
 *  unibox-backend/src/messages/outgoing-file.ts, which decides. */
const MB = 1024 * 1024;
const MAX_PHOTO = 5 * MB;
const MAX_FILE = 16 * MB;

const PHOTOS = ['image/jpeg', 'image/jpg', 'image/png'];
const MEDIA = [
  'video/mp4',
  'video/3gpp',
  'audio/aac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/amr',
  'audio/ogg',
];
const DOCUMENTS = [
  'text/plain',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

/** Endings too, because some computers do not know the type of an Office or M4A file. */
export const ACCEPTED_FILES = [
  ...PHOTOS,
  ...MEDIA,
  ...DOCUMENTS,
  ...['.m4a', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx'],
].join(',');

/** Why this file cannot be sent, or null when it can. */
function fileProblem(file: File): string | null {
  if (file.size === 0) return 'That file is empty.';
  // Recordings can say more than their type, as in "audio/ogg; codecs=opus".
  const type = file.type.split(';')[0]!.trim().toLowerCase();
  if (type.startsWith('image/')) {
    if (!PHOTOS.includes(type)) return `${APP_NAME} can send photos as JPG or PNG only.`;
    if (file.size > MAX_PHOTO) return 'That photo is too large. The limit is 5 MB.';
  }
  // With no type at all, the server decides.
  else if (type && !MEDIA.includes(type) && !DOCUMENTS.includes(type)) {
    return type.startsWith('audio/')
      ? `${APP_NAME} cannot send this kind of audio. Use MP3, M4A, AAC, AMR or OGG.`
      : `${APP_NAME} cannot send this kind of file. Use a JPG or PNG photo, MP4 video, audio, PDF, text or Office file.`;
  }
  if (file.size > MAX_FILE) return 'That file is too large. The limit is 16 MB.';
  return null;
}

/** Put a file in the reply box of a chat, or say why it cannot be sent. */
export function attachFile(conversationId: string, files: ArrayLike<File> | null): void {
  const file = files?.[0];
  if (!files || !file) return;
  const problem = fileProblem(file);
  if (problem) {
    toast.error(problem);
    return;
  }
  useInboxStore.getState().setFile(conversationId, file);
  if (files.length > 1) toast.message(`Only “${file.name}” was added. Send files one at a time.`);
}

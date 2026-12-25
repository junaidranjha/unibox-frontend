'use client';

import { useEffect, useState } from 'react';

const hasFiles = (e: { dataTransfer: DataTransfer | null }): boolean =>
  !!e.dataTransfer?.types.includes('Files');

/** Makes an element accept files dropped anywhere on it. */
export function useFileDrop(onFiles: (files: FileList) => void): {
  dropping: boolean;
  handlers: Pick<React.HTMLAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>;
} {
  const [dropping, setDropping] = useState(false);
  return {
    dropping,
    handlers: {
      onDragOver: (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(true);
      },
      onDragLeave: (e) => {
        // Also fired when moving on to something inside the element.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      },
      onDrop: (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        onFiles(e.dataTransfer.files);
      },
    },
  };
}

/** A file that misses the chat would otherwise replace the whole app with that file. */
export function useIgnoreStrayDrops(): void {
  useEffect(() => {
    const ignore = (e: DragEvent): void => {
      if (e.defaultPrevented || !hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'none';
    };
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);
}

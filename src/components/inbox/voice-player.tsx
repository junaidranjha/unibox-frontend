'use client';

import { Pause, Play } from 'lucide-react';
import { useRef, useState } from 'react';

const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function VoicePlayer({
  src,
  label,
  onError,
}: {
  src: string;
  label: string;
  onError: () => void;
}): JSX.Element {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);

  function toggle(): void {
    if (!audio.current) return;
    if (playing) audio.current.pause();
    else void audio.current.play().catch(() => undefined); // a broken link also fires onError
  }

  return (
    <div className="voice">
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onError={onError}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setAt(0)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        // Recordings made in a browser report an endless length until they have been played.
        onDurationChange={(e) =>
          setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
        }
      />
      <button type="button" aria-label={`${playing ? 'Pause' : 'Play'} ${label.toLowerCase()}`} onClick={toggle}>
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      <input
        type="range"
        aria-label="Position"
        aria-valuetext={clock(at)}
        min={0}
        max={length || 1}
        step={0.1}
        value={Math.min(at, length || 1)}
        disabled={!length}
        onChange={(e) => {
          if (audio.current) audio.current.currentTime = Number(e.target.value);
        }}
      />
      <span className="bubble-soft digits text-xs">{clock(playing || at ? at : length)}</span>
    </div>
  );
}

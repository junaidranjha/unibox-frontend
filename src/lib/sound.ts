/** Two short tones, made here, so there is no file to load. */
const TONES = [
  { hertz: 660, at: 0 },
  { hertz: 880, at: 0.11 },
];
const LENGTH = 0.35;
const LOUDNESS = 0.12;

let audio: AudioContext | null = null;
let resting: ReturnType<typeof setTimeout> | undefined;

/** Between sounds it need not keep the speakers awake. */
function restSoon(): void {
  clearTimeout(resting);
  resting = setTimeout(() => void audio?.suspend(), 1_000);
}

/** Browsers allow sound only after a click or key on the page. Call it then. */
export async function wakeSound(): Promise<boolean> {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'running') return true;
    // It may never answer when the browser does not want to.
    await Promise.race([audio.resume(), new Promise((done) => setTimeout(done, 1_000))]);
    restSoon();
    return (audio.state as AudioContextState) === 'running';
  } catch {
    return false; // this browser or computer has no sound
  }
}

/** False when the browser did not let us. */
export async function playSound(): Promise<boolean> {
  if (!(await wakeSound()) || !audio) return false;
  const now = audio.currentTime;
  for (const { hertz, at } of TONES) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = hertz;
    volume.gain.setValueAtTime(0, now + at);
    volume.gain.linearRampToValueAtTime(LOUDNESS, now + at + 0.01);
    volume.gain.exponentialRampToValueAtTime(0.001, now + at + LENGTH - 0.03);
    tone.connect(volume).connect(audio.destination);
    tone.start(now + at);
    tone.stop(now + at + LENGTH);
  }
  restSoon();
  return true;
}

/** For a setting that is simply on or off, and saved at once. */
export const Switch = ({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }): JSX.Element => (
  <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
    <span />
  </button>
);

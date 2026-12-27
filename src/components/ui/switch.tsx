/** For a setting that is simply on or off, and saved at once. */
export const Switch = ({
  id,
  on,
  label,
  disabled,
  onChange,
}: {
  id?: string;
  on: boolean;
  label: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}): JSX.Element => (
  <button id={id} type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
    <span />
  </button>
);

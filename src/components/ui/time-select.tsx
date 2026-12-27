import { Select } from './select';

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

interface Props {
  id?: string;
  label: string;
  value: string;
  isWrong?: boolean;
  onChange: (time: string) => void;
}

/** Half hours, written as everywhere here. The browser's own field follows the language of the computer. */
export function TimeSelect({ id, label, value, isWrong, onChange }: Props): JSX.Element {
  const times = HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort();
  return (
    <Select id={id} aria-label={label} aria-invalid={isWrong || undefined} className="digits w-[92px]" value={value} onChange={(e) => onChange(e.target.value)}>
      {times.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </Select>
  );
}

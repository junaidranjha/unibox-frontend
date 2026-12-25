import { initials } from '@/lib/utils';

/** Grey initials. Only numbers have a colour, so people never compete with them. */
export function PersonAvatar({ name, size }: { name: string; size?: 'xs' | 's' | 'l' }): JSX.Element {
  const letters = name.startsWith('+') ? '#' : initials(name);
  return (
    <span className="avatar" data-size={size} aria-hidden="true">
      {size === 'xs' ? letters.slice(0, 1) : letters}
    </span>
  );
}

import { ExternalLink } from 'lucide-react';

/** A link to a page of Meta, in a new tab. */
export const OutsideLink = ({ href, children }: { href: string; children: React.ReactNode }): JSX.Element => (
  <a className="outside-link" href={href} target="_blank" rel="noopener noreferrer">
    {children}
    <ExternalLink aria-hidden="true" />
    <span className="sr-only">, opens a new tab</span>
  </a>
);

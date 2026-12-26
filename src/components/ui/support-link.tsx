import { SUPPORT_EMAIL } from '@/lib/brand';

/** Our address, after "contact us at". It stays on one line. */
export const SupportLink = (): JSX.Element => (
  <a className="whitespace-nowrap text-primary underline underline-offset-4" href={`mailto:${SUPPORT_EMAIL}`}>
    {SUPPORT_EMAIL}
  </a>
);

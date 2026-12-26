import { ChevronRight } from 'lucide-react';
import { SupportLink } from '@/components/ui/support-link';
import { APP_NAME } from '@/lib/brand';

const Out = ({ href, children }: { href: string; children: React.ReactNode }): JSX.Element => (
  <a className="text-primary underline underline-offset-4" href={href} target="_blank" rel="noreferrer noopener">
    {children}
  </a>
);

/** Where Meta shows what the form asks for. `token` is for when only a new token is needed. */
export function MetaDetailsHelp({
  appId,
  token,
  folded = !token,
}: {
  appId: string | undefined;
  token?: boolean;
  folded?: boolean;
}): JSX.Element {
  const app = `${APP_NAME}’s app${appId ? ` (app ID ${appId})` : ''}`;
  return (
    <details open={!folded} className="group/help rounded-xl bg-[var(--fill)] px-3.5 py-1 text-[13px]">
      <summary className="flex min-h-[30px] cursor-pointer list-none items-center gap-1.5 font-medium touch:min-h-11 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="h-3.5 w-3.5 flex-none group-open/help:rotate-90 motion-safe:transition-transform"
          aria-hidden="true"
        />
        {token ? 'How to make the token' : 'Where to find the IDs and the token'}
      </summary>
      <div className="space-y-3 pb-2.5 pt-1.5">
        {!token && (
          <div>
            <h3 className="font-semibold">The two IDs</h3>
            <ol className="ml-4 mt-1 list-decimal space-y-1">
              <li>
                Open <Out href="https://developers.facebook.com/apps">your apps at Meta</Out> and choose {app}. If it
                is not there, stop and contact us at <SupportLink /> first.
              </li>
              <li>In the menu, open WhatsApp, then API Setup.</li>
              <li>
                Choose your number under “From”. Below it are the phone number ID and the WhatsApp Business
                account ID.
              </li>
            </ol>
          </div>
        )}
        <div>
          {!token && <h3 className="font-semibold">The access token</h3>}
          <ol className="ml-4 mt-1 list-decimal space-y-1">
            <li>
              Open <Out href="https://business.facebook.com/settings">Business settings</Out>, then System users.
              Add one if there is none.
            </li>
            <li>
              Press “Assign assets”. Give it {app} with “Manage app”, and your WhatsApp account with full control.
            </li>
            <li>
              Press “Generate token”. Choose the same app, an expiry of “Never”, and these permissions:
              business_management, whatsapp_business_management and whatsapp_business_messaging.
            </li>
            <li>Copy the token before you close that window.</li>
          </ol>
        </div>
        <p className="soft text-pretty">
          A token made for another app does not work here: Meta would send the messages to that app.
        </p>
      </div>
    </details>
  );
}

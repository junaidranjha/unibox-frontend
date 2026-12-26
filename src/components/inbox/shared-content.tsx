'use client';

import { Copy, MapPin, User } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { IconButton } from '@/components/ui/icon-button';
import { useFocusOnMount } from '@/lib/hooks/use-focus-on-mount';
import type { SharedContact, SharedLocation } from '@/types/api';

/** More cards than this are shown on request, because one message can hold hundreds. */
const CARDS_SHOWN = 3;

/** A place somebody shared. The map is only loaded when a person opens it. */
export function LocationCard({ location }: { location: SharedLocation }): JSX.Element {
  const { latitude, longitude, name, address } = location;
  const query = encodeURIComponent(`${latitude},${longitude}`);
  return (
    <div className="shared" data-place>
      <MapPin aria-hidden="true" />
      <div className="min-w-0">
        <b dir="auto">{name ?? 'Location'}</b>
        {address && <div dir="auto">{address}</div>}
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${query}`}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={`Open ${name ?? 'location'} on a map`}
        >
          Open map
        </a>
      </div>
    </div>
  );
}

export function ContactCards({ contacts }: { contacts: SharedContact[] }): JSX.Element {
  const [all, setAll] = useState(false);
  // The button that showed them is gone, so go on with the first new one.
  const firstNew = useFocusOnMount<HTMLDivElement>(all);
  const shown = all ? contacts : contacts.slice(0, CARDS_SHOWN);
  return (
    <>
      {shown.map((contact, i) => (
        <div
          key={i}
          className="shared outline-none"
          {...(all && i === CARDS_SHOWN ? { ref: firstNew, tabIndex: -1 } : {})}
        >
          <User aria-hidden="true" />
          <div className="min-w-0 flex-1">
            {contact.name && <b dir="auto">{contact.name}</b>}
            {contact.phones.length === 0 && <div className="bubble-soft">No phone number</div>}
            {contact.phones.map((phone, j) => (
              <div key={phone} className="shared-phone">
                {/* Without a name the number is the title. */}
                {contact.name || j > 0 ? <span className="digits">{phone}</span> : <b className="digits">{phone}</b>}
                <IconButton label={`Copy ${phone}`} onClick={() => void copy(phone)}>
                  <Copy className="h-3.5 w-3.5" />
                </IconButton>
              </div>
            ))}
          </div>
        </div>
      ))}
      {contacts.length > shown.length && (
        <button type="button" className="shared-more" onClick={() => setAll(true)}>
          Show all {contacts.length} contacts
        </button>
      )}
    </>
  );
}

async function copy(phone: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(phone);
    toast.success('Number copied');
  } catch {
    toast.error('The browser did not allow copying. Select the number and copy it yourself.');
  }
}

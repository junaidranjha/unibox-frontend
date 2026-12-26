'use client';

import { Inbox, LogOut, Moon, PanelLeft, Phone, Settings, Sun, TriangleAlert, Users } from 'lucide-react';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { IconButton } from '@/components/ui/icon-button';
import { colorOf, LogoMark, NumberName, SimMark } from '@/components/ui/number-mark';
import { PersonAvatar } from '@/components/ui/person-avatar';
import { authApi } from '@/lib/api/endpoints';
import { tokenStore } from '@/lib/api/tokens';
import { momentOf, plural } from '@/lib/format';
import { useCounts, useNumbers } from '@/lib/hooks/use-inbox-data';
import { useReader } from '@/lib/hooks/use-number-problems';
import { isWorking, stateLabel, testState } from '@/lib/number-problems';
import { useDismiss } from '@/lib/hooks/use-dismiss';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useInboxStore } from '@/lib/stores/inbox.store';
import { SIDEBAR_OVERLAY, useUiStore } from '@/lib/stores/ui.store';
import { cn, formatPhone } from '@/lib/utils';
import type { WhatsAppNumber } from '@/types/api';
import { APP_NAME } from '@/lib/brand';

const nav = [
  { href: '/inbox', label: 'Inbox', icon: Inbox },
  { href: '/numbers', label: 'Numbers', icon: Phone },
  { href: '/team', label: 'Team', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

export function Sidebar(): JSX.Element | null {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clear } = useAuthStore();
  const { resolvedTheme, setTheme } = useTheme();
  const { sidebar: open, toggle, closeOverlay, fitWindow } = useUiStore();
  const numbers = useNumbers();
  useDismiss('sidebar', open, () => closeOverlay('sidebar'));

  useEffect(() => {
    const narrow = matchMedia(SIDEBAR_OVERLAY);
    const fit = (): void => fitWindow('sidebar');
    fit();
    narrow.addEventListener('change', fit);
    return () => narrow.removeEventListener('change', fit);
  }, [fitWindow]);

  function logout(): void {
    const tokens = tokenStore.get();
    // End the session here first. The server drops this user's sockets on logout, and a socket
    // that still had a session would try to refresh and reconnect.
    clear('signed-out');
    if (tokens) authApi.logout(tokens.accessToken).catch(() => undefined);
    toast.success('Signed out');
    router.replace('/login');
  }

  if (!open) return null;
  const dark = resolvedTheme === 'dark';

  return (
    <>
      <aside className="sidebar" aria-label="Main">
        <div className="toolbar">
          <div className="flex flex-1 items-center gap-2 pl-1.5 text-sm font-bold">
            <LogoMark /> {APP_NAME}
          </div>
          <IconButton label="Hide sidebar" onClick={() => toggle('sidebar')}>
            <PanelLeft className="h-4 w-4" />
          </IconButton>
        </div>

        <div className="sidebar-scroll thin-scroll">
          <nav aria-label="Pages">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="sidebar-row"
                aria-current={pathname.startsWith(href) ? 'page' : undefined}
                onClick={() => closeOverlay('sidebar')}
              >
                <Icon />
                {label}
              </Link>
            ))}
          </nav>
          {!!numbers.data?.length && (
            <section aria-labelledby="your-numbers">
              <h2 id="your-numbers" className="sidebar-title">
                Your numbers
              </h2>
              {numbers.data.map((n) => (
                <NumberRow key={n.id} number={n} />
              ))}
            </section>
          )}
        </div>

        <div className="flex items-center gap-1 py-2 pl-3.5 pr-2">
          <PersonAvatar name={user?.name ?? '?'} size="s" />
          <div className="ml-1 min-w-0 flex-1 leading-tight">
            <b className="cut font-semibold" title={user?.name}>
              {user?.name}
            </b>
            <small className="cut soft text-[11px]" title={user?.organizationName}>
              {user?.organizationName}
            </small>
          </div>
          <IconButton
            label={dark ? 'Switch to light' : 'Switch to dark'}
            onClick={() => setTheme(dark ? 'light' : 'dark')}
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </IconButton>
          <IconButton label="Sign out" onClick={logout}>
            <LogOut className="h-4 w-4" />
          </IconButton>
        </div>
      </aside>
      <div className="scrim" onClick={() => closeOverlay('sidebar')} />
    </>
  );
}

/** Shows the number's state, and filters the inbox to it. */
function NumberRow({ number }: { number: WhatsAppNumber }): JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const { numberFilter, setNumberFilter } = useInboxStore();
  const closeOverlay = useUiStore((s) => s.closeOverlay);
  const unread = useCounts()?.unreadByNumber[number.id] ?? 0;
  const inInbox = pathname.startsWith('/inbox');
  const chosen = inInbox && numberFilter === number.id;
  const working = number.isActive && isWorking(number);
  const reader = useReader()(number);
  const test = testState(number, reader);
  /** Something about it is not sure, so that is said instead of its phone number. */
  const doubt = !working
    ? null
    : test === 'waiting'
      ? 'Testing…'
      : test === 'ask'
        ? 'Test: your answer'
        : number.quiet
          ? `Nothing since ${momentOf(number.quiet.since, reader.now)}`
          : null;

  function choose(): void {
    setNumberFilter(chosen ? null : number.id);
    if (!inInbox) router.push('/inbox');
    closeOverlay('sidebar');
  }

  return (
    <button
      type="button"
      className="sidebar-row"
      data-number
      data-color={colorOf(number)}
      aria-pressed={chosen}
      onClick={choose}
    >
      <SimMark detailed />
      <span className="min-w-0 flex-1 leading-[1.3]">
        <NumberName number={number} phoneShown={working && !doubt ? 'always' : undefined} />
        {doubt ? (
          <small className="cut text-[11px] font-semibold">{doubt}</small>
        ) : working ? (
          <small className="cut soft digits text-[11px]">{formatPhone(number.displayPhone)}</small>
        ) : (
          <small className={cn('cut text-[11px] font-semibold', number.isActive ? 'text-[var(--bad)]' : 'soft')}>
            {number.isActive ? stateLabel(number) : 'Turned off'}
          </small>
        )}
      </span>
      {number.isActive && !working && <TriangleAlert className="h-4 w-4 flex-none text-[var(--bad)]" aria-hidden="true" />}
      {unread > 0 && (
        <span className="soft digits text-xs" aria-label={plural(unread, 'unread chat')}>
          {unread}
        </span>
      )}
    </button>
  );
}

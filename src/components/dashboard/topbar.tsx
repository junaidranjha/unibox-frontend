import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { SidebarToggle } from './sidebar-toggle';

interface Props {
  title: string;
  /** The page this one belongs to. */
  back?: { href: string; label: string };
  /** Lets the keyboard go to the title when what it was on is gone. */
  titleRef?: React.Ref<HTMLHeadingElement>;
  children?: React.ReactNode;
}

export function Topbar({ title, back, titleRef, children }: Props): JSX.Element {
  return (
    <header className="toolbar border-b px-3">
      <SidebarToggle />
      {back && (
        <Link href={back.href} aria-label={back.label} title={back.label} className="icon-button">
          <ChevronLeft className="h-4 w-4" />
        </Link>
      )}
      <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="cut flex-1 pl-1 text-[15px] font-bold outline-none">
        {title}
      </h1>
      {children}
    </header>
  );
}

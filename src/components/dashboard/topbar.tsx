import { SidebarToggle } from './sidebar-toggle';

export function Topbar({ title, children }: { title: string; children?: React.ReactNode }): JSX.Element {
  return (
    <header className="toolbar border-b px-3">
      <SidebarToggle />
      <h1 className="flex-1 pl-1 text-[15px] font-bold">{title}</h1>
      {children}
    </header>
  );
}

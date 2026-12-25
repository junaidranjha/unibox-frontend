'use client';

import { PanelLeft } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { useNumbers } from '@/lib/hooks/use-inbox-data';
import { useUiStore } from '@/lib/stores/ui.store';

/** Brings the sidebar back. A red dot says that one of the numbers in it needs attention. */
export function SidebarToggle(): JSX.Element | null {
  const { sidebar, toggle } = useUiStore();
  const problem = useNumbers().data?.some((n) => n.isActive && !n.isConnected) ?? false;
  if (sidebar) return null;
  return (
    <IconButton
      data-toggles="sidebar"
      label={problem ? 'Show sidebar. A number is not connected' : 'Show sidebar'}
      onClick={() => toggle('sidebar')}
    >
      <PanelLeft className="h-4 w-4" />
      {problem && <span className="alert-dot" />}
    </IconButton>
  );
}

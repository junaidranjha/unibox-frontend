import { AuthGate } from '@/components/dashboard/auth-gate';
import { ConnectionNotice } from '@/components/dashboard/connection-notice';
import { Sidebar } from '@/components/dashboard/sidebar';
import { SocketBridge } from '@/components/dashboard/socket-bridge';
import { FreeRepliesWindow } from '@/components/numbers/free-replies-dialog';
import { NumberTest } from '@/components/numbers/number-test-dialog';

export default function DashboardLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <AuthGate>
      <SocketBridge />
      <div className="app-shell">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          <ConnectionNotice />
          {children}
        </main>
      </div>
      <NumberTest />
      <FreeRepliesWindow />
    </AuthGate>
  );
}

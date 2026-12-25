import { LogoMark } from '@/components/ui/number-mark';
import { APP_NAME } from '@/lib/brand';

export default function AuthLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--side)] px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <LogoMark className="h-10 w-10" />
          <h1 className="text-xl font-bold">{APP_NAME}</h1>
          <p className="soft text-sm">One inbox for all your WhatsApp numbers</p>
        </div>
        {children}
      </div>
    </main>
  );
}

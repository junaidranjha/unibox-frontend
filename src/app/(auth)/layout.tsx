import { Logo } from '@/components/ui/logo';

export default function AuthLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--side)] px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <h1>
            <Logo />
          </h1>
          <p className="soft text-sm">One inbox for all your WhatsApp numbers</p>
        </div>
        {children}
      </div>
    </main>
  );
}

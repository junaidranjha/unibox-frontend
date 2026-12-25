import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/ui/number-mark';

export default function NotFound(): JSX.Element {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-[var(--side)] px-4 text-center">
      <LogoMark className="mb-2 h-10 w-10" />
      <h1 className="text-xl font-bold">This page does not exist</h1>
      <p className="soft text-sm">The link may be old or typed wrong.</p>
      <Button asChild className="mt-4">
        <Link href="/inbox">Go to your inbox</Link>
      </Button>
    </main>
  );
}

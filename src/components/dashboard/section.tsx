import { cn } from '@/lib/utils';

/** The scrolling area of a page that is not the inbox. `wide` leaves room for something beside the settings. */
export const PageBody = ({ wide, children }: { wide?: boolean; children: React.ReactNode }): JSX.Element => (
  <div className="page-body thin-scroll min-h-0 flex-1 overflow-y-auto">
    <div className={cn('mx-auto flex flex-col gap-8 px-4 py-6 sm:px-6', wide ? 'max-w-[1040px]' : 'max-w-3xl')}>{children}</div>
  </div>
);

/** A heading with a bordered list below it. */
export function Section({
  id,
  title,
  description,
  action,
  footnote,
  children,
}: {
  /** For links to it. */
  id?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  footnote?: React.ReactNode;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <section id={id} className="scroll-mt-6">
      <div className="mb-2.5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-[15px] font-bold">{title}</h2>
          {description && <p className="soft mt-0.5 text-pretty text-[13px]">{description}</p>}
        </div>
        {action}
      </div>
      <ul className="overflow-hidden rounded-xl border">{children}</ul>
      {footnote && <div className="soft mt-2 text-pretty px-3.5 text-xs">{footnote}</div>}
    </section>
  );
}

export const SectionRow = ({ className, ...props }: React.HTMLAttributes<HTMLLIElement>): JSX.Element => (
  <li
    className={cn('flex min-h-[52px] items-center gap-3 border-t px-3.5 py-2.5 text-[13px] first:border-t-0', className)}
    {...props}
  />
);

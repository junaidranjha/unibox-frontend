import { cn } from '@/lib/utils';

/** The scrolling area of a page that is not the inbox. */
export const PageBody = ({ children }: { children: React.ReactNode }): JSX.Element => (
  <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6">{children}</div>
  </div>
);

/** A heading with a bordered list below it. */
export function Section({
  title,
  description,
  action,
  footnote,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  footnote?: React.ReactNode;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <section>
      <div className="mb-2.5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-[15px] font-bold">{title}</h2>
          {description && <p className="soft mt-0.5 text-pretty text-[13px]">{description}</p>}
        </div>
        {action}
      </div>
      <ul className="overflow-hidden rounded-xl border">{children}</ul>
      {footnote && <p className="soft mt-2 text-pretty px-3.5 text-xs">{footnote}</p>}
    </section>
  );
}

export const SectionRow = ({ className, ...props }: React.HTMLAttributes<HTMLLIElement>): JSX.Element => (
  <li
    className={cn('flex min-h-[52px] items-center gap-3 border-t px-3.5 py-2.5 text-[13px] first:border-t-0', className)}
    {...props}
  />
);

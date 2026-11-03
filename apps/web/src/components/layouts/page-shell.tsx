import { cn } from "@/lib/utils";

/** The single page container: every app route's content sits in one of these. */
export function PageShell({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex w-full max-w-[1440px] min-w-0 flex-col gap-12 px-4 py-8 sm:px-6 lg:px-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

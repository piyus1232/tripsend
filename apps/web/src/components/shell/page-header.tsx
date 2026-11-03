import { cn } from "@/lib/utils";

/** Page and section heading. `level="section"` is the smaller in-page variant. */
export function PageHeader({
  title,
  description,
  actions,
  level = "page",
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  level?: "page" | "section";
  className?: string;
}) {
  const Heading = level === "page" ? "h1" : "h2";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-4",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          className={cn(
            "truncate font-semibold tracking-tight",
            level === "page" ? "text-[30px] leading-tight" : "text-xl leading-snug",
          )}
        >
          {title}
        </Heading>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

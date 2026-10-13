export function CenteredLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-1 items-center justify-center bg-background px-4 py-10 sm:px-6">
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}

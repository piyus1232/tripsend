import { CenteredLayout } from "@/components/layouts/centered-layout";

export default function CenteredRouteLayout({ children }: { children: React.ReactNode }) {
  return <CenteredLayout>{children}</CenteredLayout>;
}

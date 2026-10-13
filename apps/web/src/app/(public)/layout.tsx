import { CenteredLayout } from "@/components/layouts/centered-layout";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <CenteredLayout>{children}</CenteredLayout>;
}

import { CenteredLayout } from "@/components/layouts/centered-layout";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <CenteredLayout>{children}</CenteredLayout>;
}

import { NotificationProvider } from "@/components/base/notification-provider";
import { AppShell } from "@/components/layout/app-shell";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  return <NotificationProvider><AppShell>{children}</AppShell></NotificationProvider>;
}

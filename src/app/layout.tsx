import type { Metadata } from "next";
import { AppShell } from "@/ui/AppShell";
import "@/styles/globals.scss";

export const metadata: Metadata = {
  title: { default: "Invoice Desk · Kestrel Foods", template: "%s · Invoice Desk" },
  description: "Invoice PDF in; a reasoned approve, hold or reject out, with every step visible.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}

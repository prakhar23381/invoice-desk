"use client";
/**
 * Carbon UI Shell: header + fixed left side nav with five items. The review
 * queue item carries a live count of held invoices waiting for a person.
 */
import {
  Content,
  Header,
  HeaderName,
  SideNav,
  SideNavItems,
  SideNavLink,
  SkipToContent,
} from "@carbon/react";
import { Dashboard, DocumentAdd, Settings, TaskApproved, DataTable as DataTableIcon } from "@carbon/icons-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, Suspense, useContext, type ReactNode } from "react";
import { usePoll } from "./api";
import { CountBadge } from "./CountBadge";
import { AiKeyPrompt } from "./AiKeyPrompt";
import { HeaderActions } from "./HeaderPanels";
import { ToastProvider } from "./Toasts";
import styles from "./AppShell.module.scss";

interface QueueCtx {
  count: number | null;
  refresh: () => void;
}
const ReviewQueueContext = createContext<QueueCtx>({ count: null, refresh: () => {} });
/** Lets screens refresh the sidebar badge right after a review. */
export const useReviewQueueCount = () => useContext(ReviewQueueContext);

const NAV = [
  { href: "/", label: "Dashboard", icon: Dashboard },
  { href: "/new", label: "New run", icon: DocumentAdd },
  { href: "/review", label: "Review queue", icon: TaskApproved, badge: true },
  { href: "/reference", label: "Reference data", icon: DataTableIcon },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { data, refresh } = usePoll<{ runs: unknown[] }>("/api/runs?needsReview=1&limit=200", 5000);
  const count = data ? data.runs.length : null;

  return (
    <ReviewQueueContext.Provider value={{ count, refresh: () => void refresh() }}>
      {/* Dark header (g100 zone) over the light g10 page, as in Carbon's shell examples. */}
      <Header aria-label="Invoice Desk" className="cds--g100">
          <SkipToContent />
          <HeaderName as={Link} href="/" prefix="Kestrel Foods">
            Invoice Desk
          </HeaderName>
          <HeaderActions />
      </Header>
      <SideNav aria-label="Main navigation" isFixedNav expanded isChildOfHeader={false} className={styles.sideNav}>
        <SideNavItems>
          {/* The active item depends on the URL, which is only known at request time. */}
          <Suspense fallback={<NavLinks count={count} pathname={null} />}>
            <ActiveNavLinks count={count} />
          </Suspense>
        </SideNavItems>
      </SideNav>
      <Content id="main-content" className={styles.content}>
        <ToastProvider>
          {children}
          {/* Reads the URL, which is only known at request time. */}
          <Suspense fallback={null}>
            <AiKeyPrompt />
          </Suspense>
        </ToastProvider>
      </Content>
    </ReviewQueueContext.Provider>
  );
}

function ActiveNavLinks({ count }: { count: number | null }) {
  return <NavLinks count={count} pathname={usePathname()} />;
}

function NavLinks({ count, pathname }: { count: number | null; pathname: string | null }) {
  const isActive = (href: string) =>
    !!pathname && (href === "/" ? pathname === "/" || pathname.startsWith("/runs") : pathname.startsWith(href));
  return (
    <>
      {NAV.map((item) => (
        <SideNavLink key={item.href} as={Link} href={item.href} renderIcon={item.icon} isActive={isActive(item.href)}>
          <span className={styles.navLabel}>
            {item.label}
            {"badge" in item && item.badge ? <CountBadge count={count} /> : null}
          </span>
        </SideNavLink>
      ))}
    </>
  );
}

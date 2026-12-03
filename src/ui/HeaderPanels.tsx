"use client";
/**
 * The header's global actions (Carbon UI Shell pattern): icon buttons with
 * tooltips on the right of the header, each opening a right-hand panel.
 *   Help      — how a decision is made, and which AI model is active
 *   Workspace — the company this demo runs for, and links to settings / reset
 */
import { Button, HeaderGlobalAction, HeaderGlobalBar, HeaderPanel, Tag } from "@carbon/react";
import { Enterprise, Help, Settings, TrashCan } from "@carbon/icons-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePoll } from "./api";
import styles from "./AppShell.module.scss";

type Panel = "help" | "workspace" | null;
const PROVIDER_LABEL: Record<string, string> = {
  claude: "Claude API",
  "claude-cli": "Claude, via local Claude Code (development)",
  gemini: "Gemini API, free tier (default without your own key)",
  grok: "Grok (xAI API)",
};

export function HeaderActions() {
  const [open, setOpen] = useState<Panel>(null);
  const bar = useRef<HTMLDivElement>(null);
  const { data } = usePoll<{ ai: { provider: string; model: string } }>(open === "help" ? "/api/settings" : null, 60_000);
  const toggle = (p: Exclude<Panel, null>) => setOpen((cur) => (cur === p ? null : p));

  // Close on Escape or a click outside the header actions and panels.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!bar.current?.contains(t) && !(t as Element).closest?.(".cds--header-panel")) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <>
      <HeaderGlobalBar>
        <span ref={bar} className={styles.actions}>
        <HeaderGlobalAction aria-label="How it works" tooltipAlignment="end" isActive={open === "help"} onClick={() => toggle("help")}>
          <Help size={20} />
        </HeaderGlobalAction>
        <HeaderGlobalAction aria-label="Workspace" tooltipAlignment="end" isActive={open === "workspace"} onClick={() => toggle("workspace")}>
          <Enterprise size={20} />
        </HeaderGlobalAction>
        </span>
      </HeaderGlobalBar>

      <HeaderPanel expanded={open === "help"} aria-label="How it works" className={styles.panel}>
        <div className={styles.panelBody}>
          <h2 className={styles.panelTitle}>How a decision is made</h2>
          <ol className={styles.panelSteps}>
            <li>
              <strong>AI reads.</strong> The model transcribes the invoice into fixed fields, with a confidence and the printed text for each. It never corrects numbers.
            </li>
            <li>
              <strong>Code decides.</strong> Fixed rules check the arithmetic, vendor master, purchase order, goods received, amount billed so far and duplicates. No AI in the decision.
            </li>
            <li>
              <strong>People review.</strong> Held invoices go to the review queue with one question to answer. The automatic decision stays on record.
            </li>
          </ol>
          <div className={styles.panelSection}>
            <span className={styles.panelLabel}>AI model in use</span>
            <span className="mono">{data?.ai.model ?? "…"}</span>
            <span className={styles.panelMuted}>{data ? (PROVIDER_LABEL[data.ai.provider] ?? data.ai.provider) : ""}</span>
          </div>
        </div>
      </HeaderPanel>

      <HeaderPanel expanded={open === "workspace"} aria-label="Workspace" className={styles.panel}>
        <div className={styles.panelBody}>
          <span className={styles.panelLabel}>Workspace</span>
          <h2 className={styles.panelTitle}>Kestrel Foods Pvt Ltd</h2>
          <p className={styles.panelMuted}>Accounts payable · Bengaluru</p>
          <Tag type="cool-gray" size="sm" className={styles.panelTag}>
            Demo workspace · synthetic data
          </Tag>
          <p className={styles.panelText}>
            Vendors, purchase orders, goods receipts and earlier invoices are invented for this demo. GSTINs are format- and checksum-valid but not real.
          </p>
          <div className={styles.panelLinks}>
            <Button as={Link} href="/settings" kind="ghost" size="sm" renderIcon={Settings} onClick={() => setOpen(null)}>
              Rule settings
            </Button>
            <Button as={Link} href="/settings#reset" kind="ghost" size="sm" renderIcon={TrashCan} onClick={() => setOpen(null)}>
              Reset demo data
            </Button>
          </div>
        </div>
      </HeaderPanel>
    </>
  );
}

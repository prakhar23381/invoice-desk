/**
 * Status visuals from the spec: always icon + label, never colour alone
 * (PLAN §8.5 status table). Colours are Carbon support tokens.
 */
import {
  CheckmarkFilled,
  CircleDash,
  ErrorFilled,
  InformationFilled,
  WarningAltFilled,
  MisuseOutline,
} from "@carbon/icons-react";
import type { ComponentType } from "react";

export type Tone = "success" | "info" | "warning" | "error" | "neutral";

export const TONE_COLOR: Record<Tone, string> = {
  success: "var(--cds-support-success)",
  info: "var(--cds-support-info)",
  warning: "var(--cds-support-warning)",
  error: "var(--cds-support-error)",
  neutral: "var(--cds-icon-secondary)",
};

export const TONE_ICON: Record<Tone, ComponentType<{ size?: number; style?: React.CSSProperties; className?: string }>> = {
  success: CheckmarkFilled,
  info: InformationFilled,
  warning: WarningAltFilled,
  error: ErrorFilled,
  neutral: CircleDash,
};

export const DECISION = {
  approve: { label: "Approve", past: "Approved", tone: "success" as Tone, route: "Ready to pay" },
  hold: { label: "Hold for review", past: "Held", tone: "warning" as Tone, route: "Review queue" },
  reject: { label: "Reject", past: "Rejected", tone: "error" as Tone, route: "Vendor email" },
};

/** Rule action → tone: pass shows green, note blue, hold yellow, reject red. */
export function ruleTone(r: { result: string; action: string }): Tone {
  if (r.action === "reject") return "error";
  if (r.action === "hold") return "warning";
  if (r.action === "note") return "info";
  return r.result === "pass" ? "success" : "neutral";
}

export function StatusIcon({ tone, size = 16, className }: { tone: Tone; size?: number; className?: string }) {
  const Icon = TONE_ICON[tone];
  return <Icon size={size} className={className} style={{ fill: TONE_COLOR[tone], flexShrink: 0 }} aria-hidden />;
}

export function DecisionLabel({ decision, size = 16 }: { decision: keyof typeof DECISION | null; size?: number }) {
  if (!decision) return <span style={{ color: "var(--cds-text-secondary)" }}>—</span>;
  const d = DECISION[decision];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <StatusIcon tone={d.tone} size={size} />
      {d.past}
    </span>
  );
}

export { MisuseOutline };

/** Display formatting shared by the screens (Indian grouping, IST dates). */
export const rupees = (n: number | null | undefined, opts: { decimals?: boolean } = {}) =>
  n == null
    ? "—"
    : "₹" +
      n.toLocaleString("en-IN", {
        minimumFractionDigits: opts.decimals ? 2 : 0,
        maximumFractionDigits: opts.decimals ? 2 : 0,
      });

/** ₹4.1L / ₹1.2Cr style for figures. */
export const rupeesShort = (n: number) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(2)}Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : rupees(n);

const IST = "Asia/Kolkata";
export const dateShort = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST }) : "—";
/** Invoice dates arrive as YYYY-MM-DD. */
export const isoDate = (s: string | null | undefined) => (s ? dateShort(`${s}T00:00:00+05:30`) : "—");
export const timeShort = (d: string | Date) =>
  new Date(d).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: IST });

export function relativeTime(d: string | Date): string {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return dateShort(d);
}

export const seconds = (ms: number | null | undefined) =>
  ms == null ? "—" : ms < 1000 ? `${Math.max(0, Math.round(ms))} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;

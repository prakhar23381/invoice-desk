"use client";
/**
 * Decisions per day, stacked (approve / hold / reject). Custom SVG following
 * the dataviz spec: status hues validated for colour-blind separation
 * (green 60, yellow 40, red 60, in that stack order), 2px gaps between
 * segments, 4px rounded tops, recessive grid, a legend, a hover tooltip per
 * bar, and bars that grow from the baseline.
 */
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { dateShort } from "@/ui/format";
import { dur, ease } from "@/ui/motion";
import type { Stats } from "@/server/stats";
import styles from "./Dashboard.module.scss";

export const SERIES = [
  { key: "approve", label: "Approved", color: "#198038" },
  { key: "hold", label: "Held", color: "#d2a106" },
  { key: "reject", label: "Rejected", color: "#da1e28" },
] as const;

const H = 200;
const PAD = { top: 12, right: 8, bottom: 24, left: 28 };
const GAP = 2;

export function DecisionsChart({ perDay }: { perDay: Stats["perDay"] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const totals = perDay.map((d) => d.approve + d.hold + d.reject);
  const max = Math.max(4, ...totals);
  const step = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5);
  const top = Math.ceil(max / step) * step;
  const plotW = w - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / perDay.length;
  const barW = Math.min(28, slot * 0.6);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);

  return (
    <div ref={box} className={styles.chartBox}>
      <ul className={styles.legend} aria-label="Legend">
        {SERIES.map((s) => (
          <li key={s.key}>
            <span className={styles.swatch} style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>
      <svg width={w} height={H} role="img" aria-label="Decisions per day, last 14 days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--cds-border-subtle-01)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className={styles.axis}>
              {t}
            </text>
          </g>
        ))}
        {perDay.map((d, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          let acc = 0;
          const segs = SERIES.map((s) => ({ ...s, v: d[s.key] })).filter((s) => s.v > 0);
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              {/* hit target larger than the bar */}
              <rect x={cx - slot / 2} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {segs.map((s, j) => {
                const y0 = y(acc);
                acc += s.v;
                const y1 = y(acc);
                const isTop = j === segs.length - 1;
                const h = Math.max(0, y0 - y1 - (j > 0 ? GAP : 0));
                const yy = y1;
                const r = isTop ? Math.min(4, h) : 0;
                const x0 = cx - barW / 2;
                const path = `M${x0},${yy + h} V${yy + r} Q${x0},${yy} ${x0 + r},${yy} H${x0 + barW - r} Q${x0 + barW},${yy} ${x0 + barW},${yy + r} V${yy + h} Z`;
                return (
                  <motion.path
                    key={s.key}
                    d={path}
                    fill={s.color}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: dur.slow01, ease: ease.expressive, delay: i * 0.02 }}
                    style={{ transformOrigin: `0px ${y(0)}px`, transformBox: "view-box" }}
                  />
                );
              })}
              {i % 2 === (perDay.length - 1) % 2 ? (
                <text x={cx} y={H - 6} textAnchor="middle" className={styles.axis}>
                  {new Date(`${d.day}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {hover !== null ? (
        <div
          className={styles.tooltip}
          style={{ left: Math.min(w - 170, Math.max(0, PAD.left + slot * hover + slot / 2 - 80)), top: Math.max(0, y(totals[hover]) - 96) }}
          role="status"
        >
          <strong>{dateShort(`${perDay[hover].day}T00:00:00+05:30`)}</strong>
          {SERIES.map((s) => (
            <span key={s.key}>
              <i style={{ background: s.color }} /> {s.label} <b className="num">{perDay[hover][s.key]}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

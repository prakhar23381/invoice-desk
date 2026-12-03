"use client";
/**
 * A small ⓘ next to a title or label that shows the longer explanation on
 * hover or keyboard focus, so screens can stay short. Carbon Tooltip, kept on
 * screen with autoAlign.
 */
import { Tooltip } from "@carbon/react";
import { Information } from "@carbon/icons-react";
import type { ReactNode } from "react";
import styles from "./InfoTip.module.scss";

type Align = "top" | "bottom" | "left" | "right" | "top-start" | "top-end" | "bottom-start" | "bottom-end";

export function InfoTip({ children, label = "More information", align = "bottom-start" }: { children: ReactNode; label?: string; align?: Align }) {
  return (
    <Tooltip label={<span className={styles.text}>{children}</span>} align={align} autoAlign className={styles.tip}>
      <button type="button" className={styles.trigger} aria-label={label} onClick={(e) => e.preventDefault()}>
        <Information size={16} />
      </button>
    </Tooltip>
  );
}

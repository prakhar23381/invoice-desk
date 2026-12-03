"use client";
/**
 * Loading state for the run page. It already shows the file name (handed
 * over by the New run screen), so the clicked sample card can morph into
 * this header in the very first frame of the navigation (PLAN §8.5 #5).
 */
import { SkeletonPlaceholder, SkeletonText } from "@carbon/react";
import { ChevronRight } from "@carbon/icons-react";
import Link from "next/link";
import { useSyncExternalStore, ViewTransition } from "react";
import { Page } from "@/ui/Page";
import styles from "./RunView.module.scss";

const noSubscribe = () => () => {};

export function RunFallback() {
  const fileName = useSyncExternalStore(
    noSubscribe,
    () => {
      const id = window.location.pathname.split("/").pop();
      return id ? sessionStorage.getItem(`run-file:${id}`) : null;
    },
    () => null,
  );
  return (
    <Page
      eyebrow={
        <>
          <Link href="/">Dashboard</Link>
          <ChevronRight size={12} />
          <span>Run</span>
        </>
      }
      title={
        <ViewTransition name="run-file" share="morph">
          <span className={`${styles.fileTitle} mono`}>{fileName ?? "Loading…"}</span>
        </ViewTransition>
      }
    >
      <div className={styles.metaRow}>
        <SkeletonText width="60%" />
      </div>
      <div className={styles.layout}>
        <SkeletonPlaceholder className={styles.pdf} />
        <div className={styles.right}>
          <SkeletonPlaceholder style={{ width: "100%", height: "8rem" }} />
          <div className={styles.timelineSkeleton}>
            <SkeletonText paragraph lineCount={9} />
          </div>
        </div>
      </div>
    </Page>
  );
}

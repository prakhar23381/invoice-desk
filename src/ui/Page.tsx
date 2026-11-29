/**
 * Every screen's frame: title row (with optional actions) and a crossfade
 * when navigating between screens (React <ViewTransition>, PLAN §8.5 #6).
 */
import { ViewTransition, type ReactNode } from "react";
import styles from "./Page.module.scss";

export function Page({
  title,
  description,
  actions,
  eyebrow,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ViewTransition enter="page-fade" exit="page-fade" default="none">
      <div className={styles.page}>
        <header className={styles.head}>
          <div>
            {eyebrow ? <div className={styles.eyebrow}>{eyebrow}</div> : null}
            <h1 className={styles.title}>{title}</h1>
            {description ? <p className={styles.description}>{description}</p> : null}
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </header>
        {children}
      </div>
    </ViewTransition>
  );
}

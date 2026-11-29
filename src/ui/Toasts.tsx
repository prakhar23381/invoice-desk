"use client";
/** Carbon toast notifications in the bottom-right corner, sliding in and out (PLAN §8.5 #9). */
import { ToastNotification } from "@carbon/react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { dur, ease } from "./motion";

type Kind = "success" | "error" | "info" | "warning";
interface Toast {
  id: number;
  kind: Kind;
  title: string;
  subtitle?: string;
}
const ToastContext = createContext<(t: Omit<Toast, "id">) => void>(() => {});
export const useToast = () => useContext(ToastContext);

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = (id: number) => setToasts((ts) => ts.filter((t) => t.id !== id));
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = nextId++;
    setToasts((ts) => [...ts, { ...t, id }]);
    setTimeout(() => dismiss(id), t.kind === "error" ? 8000 : 4500);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div style={{ position: "fixed", right: 16, bottom: 16, zIndex: 9000, display: "flex", flexDirection: "column", gap: 8 }}>
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0, transition: { duration: dur.moderate02, ease: ease.entrance } }}
              exit={{ opacity: 0, x: 24, transition: { duration: dur.fast02, ease: ease.exit } }}
            >
              <ToastNotification
                kind={t.kind}
                title={t.title}
                subtitle={t.subtitle}
                timeout={0}
                onClose={() => {
                  dismiss(t.id);
                  return false;
                }}
                lowContrast
                style={{ marginBottom: 0 }}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

"use client";
/**
 * First thing a visitor sees: a popover from the Settings item in the side nav
 * saying the demo runs on Gemini's free tier and offering to use their own key.
 * Shows on each visit (browser session) until they add a key or pick the free
 * tier; never on the Settings page itself, which has the same form.
 */
import { Button } from "@carbon/react";
import { Close } from "@carbon/icons-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useAiKeyStatus } from "./ai-key";
import { AiKeyForm } from "./AiKeyForm";
import { AiKeyInfo } from "./AiKeyInfo";
import { useToast } from "./Toasts";
import styles from "./AiKeyPrompt.module.scss";

const DISMISSED = "invoice-desk:ai-key-prompt-dismissed";
const ANCHOR = 'nav[aria-label="Main navigation"] a[href="/settings"]';

const subscribe = (cb: () => void) => {
  window.addEventListener(DISMISSED, cb);
  return () => window.removeEventListener(DISMISSED, cb);
};

export function AiKeyPrompt() {
  const status = useAiKeyStatus();
  const pathname = usePathname();
  const dismissed = useSyncExternalStore(subscribe, () => sessionStorage.getItem(DISMISSED) === "1", () => true);
  const [pos, setPos] = useState<{ top: number; left: number; caret: number } | null>(null);
  const toast = useToast();

  const open = !!status && !status.provider && !dismissed && pathname !== "/settings";

  const dismiss = useCallback(() => {
    sessionStorage.setItem(DISMISSED, "1");
    window.dispatchEvent(new Event(DISMISSED));
  }, []);

  // Sit next to the Settings item, pointing at it; follow it on resize.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const a = document.querySelector(ANCHOR)?.getBoundingClientRect();
      if (!a) return setPos(null);
      const top = Math.max(56, a.top - 24);
      setPos({ top, left: a.right + 12, caret: a.top + a.height / 2 - top });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Escape inside the info toggletip closes just the toggletip.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(document.activeElement as Element | null)?.closest(".cds--toggletip") && dismiss();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, dismiss]);

  // Light up the Settings item while open (a flag on <body>, which React doesn't re-render).
  useEffect(() => {
    document.body.toggleAttribute("data-ai-key-prompt", open);
    return () => document.body.removeAttribute("data-ai-key-prompt");
  }, [open]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      role="dialog"
      aria-labelledby="ai-key-prompt-title"
      className={styles.prompt}
      style={{ top: pos.top, left: pos.left, ["--caret-top" as string]: `${pos.caret}px` }}
    >
      <button type="button" className={styles.close} aria-label="Close" onClick={dismiss}>
        <Close size={20} />
      </button>
      <h2 id="ai-key-prompt-title" className={styles.title}>
        This demo uses Gemini&rsquo;s free tier
        <AiKeyInfo />
      </h2>
      <p className={styles.text}>
        Without a key of your own, the app falls back to <strong>Google Gemini on the free tier</strong>: free, but it can be slow when Google is
        busy and stops for the day when the quota runs out. Sample invoices work either way.
      </p>
      <p className={styles.text}>
        For fast, reliable reads of your own invoices, add a Claude or Gemini API key. It&rsquo;s encrypted, kept only in your browser and used just
        for the runs you start. Tap <strong>ⓘ</strong> for exactly how.
      </p>
      <AiKeyForm
        compact
        onSaved={(s) => {
          toast({ kind: "success", title: `Your ${s.provider === "claude" ? "Claude" : "Gemini"} key is in use`, subtitle: "Change or remove it in Settings." });
        }}
      />
      <Button kind="ghost" size="md" className={styles.skip} onClick={dismiss}>
        Continue with the free tier
      </Button>
    </div>,
    document.body,
  );
}

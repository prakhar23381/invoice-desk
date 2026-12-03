"use client";
/**
 * The rules aren't hidden: every threshold the checks use, editable, with
 * what it does. Plus the demo switch and a reset (PLAN §8.5).
 */
import { Button, InlineLoading, Layer, Modal, NumberInput, SkeletonPlaceholder, Toggle } from "@carbon/react";
import { Reset, Save, TrashCan } from "@carbon/icons-react";
import { useState } from "react";
import { clearAiKey, providerName, useAiKeyStatus } from "@/ui/ai-key";
import { AiKeyForm } from "@/ui/AiKeyForm";
import { AiKeyInfo } from "@/ui/AiKeyInfo";
import type { AllSettings } from "@/server/settings";
import { api, usePoll } from "@/ui/api";
import { useReviewQueueCount } from "@/ui/AppShell";
import { Page } from "@/ui/Page";
import { useToast } from "@/ui/Toasts";
import styles from "./Settings.module.scss";
import { InfoTip } from "@/ui/InfoTip";

type Rules = AllSettings["rules"];

const FIELDS: { key: keyof Rules; label: string; unit: string; help: string; step: number; max?: number }[] = [
  { key: "mathToleranceRupees", label: "Rounding allowance", unit: "₹", step: 0.5, help: "Line totals and subtotal + tax = total may be off by this much before it counts as a mismatch." },
  { key: "priceVariancePct", label: "Price over PO allowed", unit: "%", step: 0.5, help: "A line priced above the PO by up to this % is approved with a note; above it, the invoice is held. If the ₹ cap per line is smaller, the cap applies." },
  { key: "priceVarianceRupees", label: "Price over PO cap per line", unit: "₹", step: 50, help: "The most a line may be priced above the PO, in rupees, before the invoice is held. The smaller of this and the % allowance applies." },
  { key: "overbillTolerancePct", label: "Overbilling allowed on a PO", unit: "%", step: 0.5, help: "Total billed on a PO may exceed its value by this % before a person is asked." },
  { key: "overbillRejectPct", label: "Reject overbilling above", unit: "%", step: 0.5, help: "Beyond this %, the invoice is rejected rather than held." },
  { key: "duplicateWindowDays", label: "Duplicate look-back", unit: "days", step: 1, help: "Same vendor and same amount within this many days, under a different number, is held as a possible duplicate." },
  { key: "poSuggestMinScore", label: "Minimum score to suggest a PO", unit: "0–1", step: 0.05, max: 1, help: "When no PO is quoted, the best match is suggested only if it scores at least this." },
];

export function Settings() {
  const { data, refresh } = usePoll<AllSettings & { defaults: AllSettings }>("/api/settings", 60_000);
  const [draft, setDraft] = useState<Rules | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const toast = useToast();
  const queue = useReviewQueueCount();

  const rules = draft ?? data?.rules;
  const dirty = !!draft && !!data && FIELDS.some((f) => draft[f.key] !== data.rules[f.key]);
  const atDefaults = !!rules && !!data && FIELDS.every((f) => rules[f.key] === data.defaults.rules[f.key]);

  async function save(patch: Partial<AllSettings>, message: string) {
    setSaving(true);
    try {
      await api("/api/settings", { method: "PUT", body: JSON.stringify(patch) });
      await refresh();
      setDraft(null);
      toast({ kind: "success", title: message, subtitle: "Applies to runs started from now on." });
    } catch (e) {
      toast({ kind: "error", title: "Settings not saved", subtitle: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  }

  async function resetDemo() {
    setResetting(true);
    try {
      await api("/api/demo/reset", { method: "POST" });
      await refresh();
      setDraft(null);
      queue.refresh();
      setResetOpen(false);
      toast({ kind: "success", title: "Demo data reset", subtitle: "Runs cleared; vendors, POs, receipts and history restored." });
    } catch (e) {
      toast({ kind: "error", title: "Reset failed", subtitle: e instanceof Error ? e.message : String(e) });
    } finally {
      setResetting(false);
    }
  }

  return (
    <Page
      title="Settings"
      description="Rule thresholds, AI options and demo reset."
      info="Changes apply to new runs. Earlier decisions keep the values they were made with."
    >
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>
              Rule thresholds
              <InfoTip>Typical starting points. Finance teams tune these to their own policy.</InfoTip>
            </h2>
          </div>
          <div className={styles.actions}>
            <Button kind="ghost" size="md" renderIcon={Reset} disabled={!data || atDefaults || saving} onClick={() => data && setDraft({ ...data.defaults.rules })}>
              Use defaults
            </Button>
            <Button kind="primary" size="md" renderIcon={Save} disabled={!dirty || saving} onClick={() => draft && save({ rules: draft }, "Thresholds saved")}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
        {!rules ? (
          <SkeletonPlaceholder className={styles.skeleton} />
        ) : (
          <Layer>
            <div className={styles.grid}>
              {FIELDS.map((f) => (
                <div key={f.key} className={styles.field}>
                  <NumberInput
                    id={f.key}
                    label={
                      <>
                        {f.label} ({f.unit})<InfoTip label={`About ${f.label}`}>{f.help}</InfoTip>
                      </>
                    }
                    value={rules[f.key]}
                    min={0}
                    max={f.max}
                    step={f.step}
                    allowEmpty={false}
                    onChange={(_e, { value }) => {
                      const n = Number(value);
                      if (!Number.isNaN(n)) setDraft({ ...rules, [f.key]: n });
                    }}
                  />
                  {data && rules[f.key] !== data.defaults.rules[f.key] ? <span className={styles.changed}>Default {data.defaults.rules[f.key]}</span> : null}
                </div>
              ))}
            </div>
          </Layer>
        )}
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>
          AI reading
          <InfoTip>
            A file read before (same bytes) skips the AI call and reuses that reading; the run says &ldquo;from cache&rdquo;. Keeps demos fast and
            reliable. Turn off to watch the model read every time.
          </InfoTip>
        </h2>
        <div className={styles.toggleRow}>
          <Toggle
            id="use-cache"
            labelText="Reuse saved AI readings"
            labelA="Off: read every invoice fresh"
            labelB="On: reuse saved readings"
            toggled={data?.demo.useCachedExtraction ?? true}
            disabled={!data || saving}
            onToggle={(on) => save({ demo: { useCachedExtraction: on } }, on ? "Saved readings will be reused" : "Every invoice will be read fresh")}
          />
        </div>
      </section>

      <AiKeyCard />

      <section id="reset" className={`${styles.card} ${styles.danger}`}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>
              Reset demo data
              <InfoTip>
                Deletes every run and review, restores the vendors, POs, goods receipts and earlier invoices, and puts the thresholds back to defaults.
                Saved AI readings are kept.
              </InfoTip>
            </h2>
            <p className={styles.cardHint}>Back to a clean starting state.</p>
          </div>
          <Button kind="danger--tertiary" renderIcon={TrashCan} onClick={() => setResetOpen(true)}>
            Reset demo data
          </Button>
        </div>
      </section>

      <Modal
        open={resetOpen}
        danger
        modalHeading="Reset the demo data?"
        modalLabel="Settings"
        primaryButtonText={resetting ? "Resetting…" : "Reset"}
        secondaryButtonText="Cancel"
        primaryButtonDisabled={resetting}
        onRequestClose={() => !resetting && setResetOpen(false)}
        onRequestSubmit={resetDemo}
      >
        <p>All runs and reviews will be deleted. This can&rsquo;t be undone.</p>
        {resetting ? <InlineLoading description="Reseeding the database…" /> : null}
      </Modal>
    </Page>
  );
}

/** "Bring your own key": the key goes to the server once and is kept in an encrypted httpOnly cookie. */
function AiKeyCard() {
  const status = useAiKeyStatus();
  const [removing, setRemoving] = useState(false);
  const toast = useToast();

  async function remove() {
    setRemoving(true);
    try {
      await clearAiKey();
      toast({ kind: "info", title: "Key removed", subtitle: "New runs use the free-tier Gemini model again." });
    } catch (e) {
      toast({ kind: "error", title: "Key not removed", subtitle: e instanceof Error ? e.message : String(e) });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <section id="ai-key" className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>
            Your AI key (optional)
            <AiKeyInfo />
          </h2>
          <p className={styles.cardHint}>
            Default: <strong>Google Gemini, free tier</strong>
            {status?.default.provider === "gemini" ? <> (<span className="mono">{status.default.model}</span>)</> : null}. Add your own key for
            faster, more reliable reads.
          </p>
        </div>
        {status?.provider ? (
          <div className={styles.actions}>
            <Button kind="danger--ghost" size="md" renderIcon={TrashCan} disabled={removing} onClick={remove}>
              {removing ? "Removing…" : "Remove key"}
            </Button>
          </div>
        ) : null}
      </div>
      {!status ? (
        <SkeletonPlaceholder className={styles.skeletonSmall} />
      ) : status.provider ? (
        <p className={styles.cardHint}>
          New runs use your {providerName(status.provider)} key <code>{status.hint}</code>.
        </p>
      ) : (
        <Layer>
          <AiKeyForm onSaved={(s) => toast({ kind: "success", title: `Your ${providerName(s.provider ?? "")} key is in use`, subtitle: "New runs are read live with it." })} />
        </Layer>
      )}
    </section>
  );
}

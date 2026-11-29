"use client";
/**
 * A reviewer's decision on a held invoice: answer the question, then approve,
 * reject, or link a PO (which re-runs the PO checks). A note is required.
 * Used on the run page and in the review queue.
 */
import { Button, Layer, TextArea } from "@carbon/react";
import { Checkmark, Close } from "@carbon/icons-react";
import { useState } from "react";
import type { PoCandidate } from "@/pipeline/types";
import { api } from "./api";
import { useReviewQueueCount } from "./AppShell";
import { PoCandidates } from "./PoCandidates";
import type { RunView } from "./run-types";
import { DECISION } from "./status";
import { useToast } from "./Toasts";
import styles from "./Review.module.scss";

export function ReviewPanel({
  run,
  onDone,
  compact,
}: {
  run: Pick<RunView, "id" | "reviewerQuestion" | "poCandidates" | "invoiceNumber" | "vendorName">;
  onDone: (updated: RunView) => void;
  compact?: boolean;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [noteError, setNoteError] = useState(false);
  const toast = useToast();
  const queue = useReviewQueueCount();

  async function submit(action: "approve" | "reject" | "relink_po", c?: PoCandidate) {
    if (note.trim().length < 3) {
      setNoteError(true);
      return;
    }
    setBusy(c?.poId ?? action);
    try {
      const updated = await api<RunView>(`/api/runs/${run.id}/review`, {
        method: "POST",
        body: JSON.stringify({ action, note, poId: c?.poId }),
      });
      const to = updated.finalDecision ?? "hold";
      toast({
        kind: to === "reject" ? "warning" : to === "hold" ? "info" : "success",
        title:
          action === "relink_po"
            ? `Linked ${c!.poNumber}: ${to === "approve" ? "checks pass, approved" : "still needs a decision"}`
            : `${DECISION[to].past} ${run.invoiceNumber ?? ""}`,
        subtitle: run.vendorName ?? undefined,
      });
      queue.refresh();
      onDone(updated);
    } catch (e) {
      toast({ kind: "error", title: "Review not saved", subtitle: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Layer className={`${styles.panel} ${compact ? styles.compact : ""}`}>
      {run.reviewerQuestion ? (
        <div className={styles.question}>
          <span className={styles.questionLabel}>Question to answer</span>
          <p>{run.reviewerQuestion}</p>
        </div>
      ) : null}
      {run.poCandidates.length ? (
        <>
          <span className={styles.subLabel}>Candidate purchase orders</span>
          <PoCandidates candidates={run.poCandidates} onLink={(c) => submit("relink_po", c)} busy={busy} />
        </>
      ) : null}
      <TextArea
        id={`note-${run.id}`}
        labelText="Reviewer note (required)"
        placeholder="What you checked and with whom, e.g. confirmed with procurement"
        rows={2}
        value={note}
        invalid={noteError}
        invalidText="Add a short note saying why."
        onChange={(e) => {
          setNote(e.target.value);
          if (noteError) setNoteError(false);
        }}
      />
      <div className={styles.actions}>
        <Button kind="primary" size="md" renderIcon={Checkmark} disabled={!!busy} onClick={() => submit("approve")}>
          {busy === "approve" ? "Saving…" : "Approve"}
        </Button>
        <Button kind="danger--tertiary" size="md" renderIcon={Close} disabled={!!busy} onClick={() => submit("reject")}>
          {busy === "reject" ? "Saving…" : "Reject"}
        </Button>
      </div>
    </Layer>
  );
}

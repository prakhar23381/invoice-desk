"use client";
/**
 * New run: upload a PDF or start one of the bundled sample invoices. The
 * sample cards use neutral file names so the problem is discovered during
 * the run; what each one tests is shown once it has been run (PLAN §8.5).
 */
import { FileUploaderDropContainer, InlineLoading, InlineNotification, Tag } from "@carbon/react";
import { DocumentPdf, ArrowRight } from "@carbon/icons-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { startTransition, useState, ViewTransition } from "react";
import type { Sample } from "@/server/samples";
import { api, usePoll } from "@/ui/api";
import { dur, ease } from "@/ui/motion";
import { Page } from "@/ui/Page";
import { DecisionLabel } from "@/ui/status";
import { FileName } from "@/ui/FileName";
import { HowItWorks } from "./HowItWorks";
import styles from "./NewRun.module.scss";
import { providerName, useAiKeyStatus } from "@/ui/ai-key";
import Link from "next/link";

type RunRow = { id: string; sampleId: string | null; decision: "approve" | "hold" | "reject" | null; status: string };

export function NewRun() {
  const router = useRouter();
  const samples = usePoll<{ samples: Sample[] }>("/api/samples", 60_000);
  const runs = usePoll<{ runs: RunRow[] }>("/api/runs?limit=200", 60_000);
  const [launching, setLaunching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The list is newest first; a sample's first run is its real outcome. Running
  // the same file again is (correctly) rejected as a duplicate.
  const runsOf = (sampleId: string) => (runs.data?.runs ?? []).filter((r) => r.sampleId === sampleId && r.status === "done");
  const firstRunOf = (sampleId: string) => runsOf(sampleId).at(-1);

  const aiKey = useAiKeyStatus();

  async function start(body: FormData | { sampleId: string }, key: string, fileName: string) {
    setError(null);
    setLaunching(key);
    try {
      const { id } = await api<{ id: string }>("/api/runs", {
        method: "POST",
        body: body instanceof FormData ? body : JSON.stringify(body),
      });
      sessionStorage.setItem(`run-file:${id}`, fileName);
      startTransition(() => router.push(`/runs/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLaunching(null);
    }
  }

  return (
    <Page
      title="New run"
      description="Drop a vendor invoice and watch it go through intake, AI reading, the checks and a decision. Or start with one of the sample invoices."
    >
      {error ? (
        <InlineNotification kind="error" title="Couldn't start the run" subtitle={error} onCloseButtonClick={() => setError(null)} lowContrast className={styles.notice} />
      ) : null}

      <section className={styles.upload}>
        <FileUploaderDropContainer
          labelText={launching === "upload" ? "Uploading…" : "Drag an invoice PDF here or click to choose one (max 4 MB)"}
          accept={[".pdf", "application/pdf"]}
          multiple={false}
          disabled={!!launching}
          onAddFiles={(_e, { addedFiles }) => {
            const f = addedFiles[0];
            if (!f) return;
            const form = new FormData();
            form.append("file", f);
            void start(form, "upload", f.name);
          }}
        />
        {launching === "upload" ? <InlineLoading description="Uploading and starting the run…" className={styles.uploading} /> : null}
        <p className={styles.sectionHint}>
          {aiKey?.provider ? (
            <>
              Your invoices are read live with your {providerName(aiKey.provider)} key. <Link href="/settings#ai-key">Change it</Link>
            </>
          ) : (
            <>
              Your invoices are read by <strong>Google Gemini on the free tier</strong>, which can be slow when busy or stop when the daily quota runs
              out. For a fast, reliable read, <Link href="/settings#ai-key">add your own Claude or Gemini key</Link>.
            </>
          )}
        </p>
      </section>

      <h2 className={styles.sectionTitle}>Sample invoices</h2>
      <p className={styles.sectionHint}>Eight invoices from Kestrel Foods&rsquo; vendors. Each one goes through the same nine stages as an upload.</p>

      <div className={styles.grid}>
        {(samples.data?.samples ?? Array.from({ length: 8 }, () => null)).map((s, i) =>
          s ? (
            <motion.button
              key={s.id}
              type="button"
              className={styles.card}
              title={`${s.id}: ${s.title}`}
              disabled={!!launching}
              onClick={() => start({ sampleId: s.id }, s.id, s.fileName)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: dur.moderate02, ease: ease.entrance, delay: i * 0.04 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
            >
              <div className={styles.cardTop}>
                <DocumentPdf size={24} className={styles.pdfIcon} />
                {launching === s.id ? <InlineLoading description="Starting…" className={styles.cardLoading} /> : <ArrowRight size={16} className={styles.arrow} />}
              </div>
              <ViewTransition name={launching === s.id ? "run-file" : undefined} share="morph">
                <div className={`${styles.fileName} mono`}>
                  <FileName name={s.fileName} />
                </div>
              </ViewTransition>
              <div className={styles.vendor}>{s.vendor}</div>
              <div className={styles.cardFoot}>
                {firstRunOf(s.id) ? (
                  <>
                    <span className={styles.tested}>
                      {s.title}
                      {runsOf(s.id).length > 1 ? <span className={styles.again}>Run again: caught as a duplicate</span> : null}
                    </span>
                    <DecisionLabel decision={firstRunOf(s.id)!.decision} size={14} />
                  </>
                ) : (
                  <Tag size="sm" type="cool-gray">
                    {s.scanned ? "Scanned copy" : "PDF"}
                  </Tag>
                )}
              </div>
            </motion.button>
          ) : (
            <div key={i} className={`${styles.card} ${styles.skeleton}`} aria-hidden />
          ),
        )}
      </div>

      <HowItWorks />
    </Page>
  );
}

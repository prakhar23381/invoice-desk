"use client";
/**
 * New run: upload a PDF or phone photos, or start one of the bundled sample invoices. The
 * sample cards use neutral file names so the problem is discovered during
 * the run; what each one tests is shown once it has been run (PLAN §8.5).
 */
import { FileUploaderDropContainer, InlineLoading, InlineNotification, Tag } from "@carbon/react";
import { DocumentPdf, ArrowRight } from "@carbon/icons-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState, ViewTransition } from "react";
import type { Sample } from "@/server/samples";
import { api, usePoll } from "@/ui/api";
import { dur, ease } from "@/ui/motion";
import { Page } from "@/ui/Page";
import { DecisionLabel } from "@/ui/status";
import { FileName } from "@/ui/FileName";
import { HowItWorks } from "./HowItWorks";
import { PhotoPages } from "./PhotoPages";
import styles from "./NewRun.module.scss";
import { providerName, useAiKeyStatus } from "@/ui/ai-key";
import Link from "next/link";
import { InfoTip } from "@/ui/InfoTip";

type RunRow = { id: string; sampleId: string | null; decision: "approve" | "hold" | "reject" | null; status: string };

const ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic", "application/pdf", "image/*"];
const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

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

  /** Photos waiting to be checked and put in order; empty until some are added. */
  const [photos, setPhotos] = useState<File[]>([]);

  const aiKey = useAiKeyStatus();

  // Next keeps this page alive (hidden) after we navigate to the run, and
  // runs effect clean-ups when it is hidden. Clear "Starting…" then, so the
  // cards are usable again when the reviewer comes back.
  useEffect(
    () => () => {
      setLaunching(null);
      setPhotos([]);
    },
    [],
  );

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
      description="Upload a PDF or photos of a bill, or try a sample."
      info="You'll watch it go through every stage live: intake, AI reading, the checks and a decision."
    >
      {error ? (
        <InlineNotification kind="error" title="Couldn't start the run" subtitle={error} onCloseButtonClick={() => setError(null)} lowContrast className={styles.notice} />
      ) : null}

      <section className={styles.upload}>
        {photos.length ? (
          <PhotoPages
            initial={photos}
            disabled={!!launching}
            onCancel={() => setPhotos([])}
            onError={setError}
            onSubmit={(files) => {
              const form = new FormData();
              for (const f of files) form.append("file", f);
              return start(form, "upload", files[0].name);
            }}
          />
        ) : (
          <FileUploaderDropContainer
            labelText={launching === "upload" ? "Uploading…" : "Drag an invoice PDF (max 4 MB) or photos of one bill here, or click to choose"}
            accept={ACCEPT}
            multiple
            disabled={!!launching}
            onAddFiles={(_e, { addedFiles }) => {
              if (!addedFiles.length) return;
              setError(null);
              const pdfs = addedFiles.filter(isPdf);
              if (!pdfs.length) return setPhotos(addedFiles);
              if (addedFiles.length > 1) return setError("Upload one PDF, or photos of one bill, not both together.");
              const form = new FormData();
              form.append("file", pdfs[0]);
              void start(form, "upload", pdfs[0].name);
            }}
          />
        )}
        {launching === "upload" && !photos.length ? <InlineLoading description="Uploading and starting the run…" className={styles.uploading} /> : null}
        <div className={styles.sectionHint}>
          {aiKey?.provider ? (
            <>
              Read with your {providerName(aiKey.provider)} key · <Link href="/settings#ai-key">Change</Link>
            </>
          ) : (
            <>
              Read by <strong>Gemini (free tier)</strong> · <Link href="/settings#ai-key">Use your own key</Link>
              <InfoTip>
                Free, but it can be slow when Google is busy and stops for the day when the quota runs out. Your own Claude or Gemini key gives a fast,
                reliable read.
              </InfoTip>
            </>
          )}
        </div>
      </section>

      <h2 className={styles.sectionTitle}>
        Sample invoices
        <InfoTip>
          Eight invoices from Kestrel Foods&rsquo; vendors, each with a different problem (or none). They go through the same nine stages as an upload;
          what each one tests is shown after it&rsquo;s run.
        </InfoTip>
      </h2>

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

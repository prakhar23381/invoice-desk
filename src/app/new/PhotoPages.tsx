"use client";
/** Check the photos of one bill before reading: turn them upright, put pages in order, add or remove a page. */
import { Button, FileUploaderButton, InlineLoading } from "@carbon/react";
import { ArrowLeft, RotateClockwise, TrashCan } from "@carbon/icons-react";
import { useEffect, useRef, useState } from "react";
import styles from "./NewRun.module.scss";
import { drawPhoto, encodePhotos, openPhoto, type PhotoPage } from "./photo";

const MAX_PHOTOS = 10; // keep in sync with src/server/photos.ts
const PREVIEW_SIDE = 480;

function Preview({ page }: { page: PhotoPage }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawPhoto(ref.current, page, PREVIEW_SIDE);
  }, [page]);
  return <canvas ref={ref} role="img" aria-label={page.name} />;
}

export function PhotoPages({
  initial,
  disabled,
  onSubmit,
  onCancel,
  onError,
}: {
  initial: File[];
  disabled: boolean;
  onSubmit: (files: File[]) => Promise<void>;
  onCancel: () => void;
  onError: (message: string | null) => void;
}) {
  const [pages, setPages] = useState<PhotoPage[]>([]);
  const [busy, setBusy] = useState<string | null>("Opening photos…");

  async function open(files: File[], existing: number): Promise<PhotoPage[]> {
    const room = MAX_PHOTOS - existing;
    const opened: PhotoPage[] = [];
    let problem = files.length > room ? `One bill can have at most ${MAX_PHOTOS} photos; the rest were left out.` : null;
    for (const f of files.slice(0, room)) {
      try {
        opened.push(await openPhoto(f));
      } catch (e) {
        problem = (e as Error).message;
      }
    }
    if (problem) onError(problem);
    return opened;
  }

  useEffect(() => {
    let stopped = false;
    void open(initial, 0).then((opened) => {
      if (stopped) return;
      if (!opened.length) return onCancel();
      setPages(opened);
      setBusy(null);
    });
    return () => {
      stopped = true;
    };
    // Only the photos it was opened with; later ones come through "Add a page".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function add(files: File[]) {
    onError(null);
    setBusy("Opening photos…");
    const opened = await open(files, pages.length);
    setPages((p) => [...p, ...opened]);
    setBusy(null);
  }

  function remove(id: string) {
    const left = pages.filter((p) => p.id !== id);
    if (left.length) setPages(left);
    else onCancel();
  }

  async function submit() {
    onError(null);
    setBusy("Preparing photos…");
    try {
      const files = await encodePhotos(pages);
      setBusy("Uploading and starting the run…");
      await onSubmit(files);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  }

  const locked = disabled || !!busy;
  return (
    <div>
      <p>All photos should be of one bill, upright and in page order.</p>
      <ol className={styles.pages}>
        {pages.map((p, i) => (
          <li key={p.id} className={styles.pageItem}>
            <div className={styles.pagePreview}>
              <Preview page={p} />
            </div>
            <div className={styles.pageBar}>
              <span>Page {i + 1}</span>
              <span>
                {i > 0 ? (
                  <Button
                    kind="ghost"
                    size="sm"
                    hasIconOnly
                    renderIcon={ArrowLeft}
                    iconDescription={`Move page ${i + 1} earlier`}
                    disabled={locked}
                    onClick={() => setPages((all) => all.map((x, j) => (j === i - 1 ? all[i] : j === i ? all[i - 1] : x)))}
                  />
                ) : null}
                <Button
                  kind="ghost"
                  size="sm"
                  hasIconOnly
                  renderIcon={RotateClockwise}
                  iconDescription={`Turn page ${i + 1}`}
                  disabled={locked}
                  onClick={() => setPages((all) => all.map((x) => (x.id === p.id ? { ...x, turns: (x.turns + 1) % 4 } : x)))}
                />
                <Button
                  kind="ghost"
                  size="sm"
                  hasIconOnly
                  renderIcon={TrashCan}
                  iconDescription={`Remove page ${i + 1}`}
                  disabled={locked}
                  onClick={() => remove(p.id)}
                />
              </span>
            </div>
          </li>
        ))}
      </ol>
      <div className={styles.pageActions}>
        <Button size="md" disabled={locked || !pages.length} onClick={() => void submit()}>
          Read this bill
        </Button>
        {pages.length < MAX_PHOTOS ? (
          <FileUploaderButton
            labelText="Add a page"
            buttonKind="tertiary"
            size="md"
            multiple
            disableLabelChanges
            accept={["image/*"]}
            disabled={locked}
            onChange={(e) => {
              const files = Array.from((e.target as HTMLInputElement).files ?? []);
              if (files.length) void add(files);
            }}
          />
        ) : null}
        <Button kind="ghost" size="md" disabled={locked} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {busy ? <InlineLoading description={busy} className={styles.uploading} /> : null}
    </div>
  );
}

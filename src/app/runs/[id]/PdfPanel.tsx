"use client";
/**
 * The invoice itself, rendered with pdf.js. When a field is hovered in the
 * run view, the text-layer spans holding its printed value are highlighted
 * and scrolled into view (digital PDFs; scans have no text layer, so nothing
 * is marked).
 */
import { InlineLoading } from "@carbon/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import styles from "./RunView.module.scss";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const SEP = "\u0000";
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export default function PdfPanel({ url, highlight }: { url: string; highlight: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [pages, setPages] = useState(0);
  const [rendered, setRendered] = useState(0);
  const needleKey = highlight.filter((h) => h && h.length >= 3).join(SEP);
  // Stable identity: a new callback each render makes react-pdf redraw the
  // text layer, which would call this again, forever.
  const onTextLayer = useCallback(() => setRendered((r) => r + 1), []);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.floor(e.contentRect.width) - 32;
      setWidth((prev) => (Math.abs(prev - w) > 4 ? w : prev));
    });
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  // The text layer is drawn once; marking its spans directly avoids
  // re-rendering it on every hover.
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    root.querySelectorAll(".textLayer span.hl").forEach((el) => el.classList.remove("hl"));
    const needles = needleKey ? needleKey.split(SEP).map(norm) : [];
    if (!needles.length) return;
    const hits = [...root.querySelectorAll<HTMLSpanElement>(".textLayer span")].filter((el) => {
      const t = norm(el.textContent ?? "");
      return t.length >= 3 && needles.some((n) => t.includes(n) || (t.length >= 6 && n.includes(t)));
    });
    hits.forEach((el) => el.classList.add("hl"));
    hits[0]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [needleKey, rendered]);

  return (
    <div ref={box} className={styles.pdfScroll}>
      <Document
        file={url}
        onLoadSuccess={({ numPages }) => setPages(numPages)}
        loading={<InlineLoading description="Loading the invoice…" className={styles.pdfLoading} />}
        error={<p className={styles.pdfError}>The PDF couldn&rsquo;t be displayed.</p>}
      >
        {Array.from({ length: pages }, (_, i) => (
          <Page
            key={i}
            pageNumber={i + 1}
            width={Math.max(280, width)}
            renderAnnotationLayer={false}
            onRenderTextLayerSuccess={onTextLayer}
            className={styles.pdfPage}
          />
        ))}
      </Document>
    </div>
  );
}

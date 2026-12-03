import type { Metadata } from "next";
import { Suspense } from "react";
import { RunFallback } from "./RunFallback";
import { RunView } from "./RunView";

export const metadata: Metadata = { title: "Run" };

export default function RunPage() {
  // The run id is only known at request time; the fallback already shows
  // the header so the sample card can morph into it.
  return (
    <Suspense fallback={<RunFallback />}>
      <RunView />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { RunView } from "./RunView";

export const metadata: Metadata = { title: "Run" };

export default function RunPage() {
  // RunView reads the URL (params, ?f=) on the client; Suspense lets the shell prerender.
  return (
    <Suspense>
      <RunView />
    </Suspense>
  );
}

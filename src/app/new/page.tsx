import type { Metadata } from "next";
import { NewRun } from "./NewRun";

export const metadata: Metadata = { title: "New run" };

export default function NewRunPage() {
  return <NewRun />;
}

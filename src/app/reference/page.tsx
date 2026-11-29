import type { Metadata } from "next";
import { Reference } from "./Reference";

export const metadata: Metadata = { title: "Reference data" };

export default function ReferencePage() {
  return <Reference />;
}

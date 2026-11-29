import type { Metadata } from "next";
import { Suspense } from "react";
import { NewVisit } from "@/components/new/NewVisit";

export const metadata: Metadata = { title: "New visit · Site Visit Copilot" };

export default function NewVisitPage() {
  return (
    <Suspense>
      <NewVisit />
    </Suspense>
  );
}

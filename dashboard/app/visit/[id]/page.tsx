import type { Metadata } from "next";
import { Suspense } from "react";
import { VisitScreen } from "@/components/visit/VisitScreen";

export async function generateMetadata({ params }: PageProps<"/visit/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: `Visit ${id} · Site Visit Copilot` };
}

export default async function VisitPage({ params }: PageProps<"/visit/[id]">) {
  const { id } = await params;
  return (
    <Suspense>
      <VisitScreen visitId={decodeURIComponent(id)} />
    </Suspense>
  );
}

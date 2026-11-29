import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Capture } from "@/components/capture/Capture";

export const metadata: Metadata = { title: "Capture · Site Visit Copilot" };
export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1, maximumScale: 1 };

export default function CapturePage() {
  return (
    <Suspense>
      <Capture />
    </Suspense>
  );
}

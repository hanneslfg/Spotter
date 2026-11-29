"use client";

import { Button, Description, Input, Label, Spinner, Tabs, TextField } from "@heroui/react";
import { useRouter, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import { Rail } from "@/components/shell/Rail";
import { RecentVisits } from "./RecentVisits";
import { CloudArrowUpIn, FileText, Glasses, PlayFill, Smartphone, Xmark } from "@/components/visit/icons";
import * as api from "@/lib/api";
import { DEFAULT_BACKEND_URL, resolveBackendUrl } from "@/lib/config";
import { trackJob } from "@/lib/pending";
import { saveVisitName } from "@/lib/visitName";

const noSubscribe = () => () => {};

function visitHref(id: string, backend: string) {
  const q = backend !== DEFAULT_BACKEND_URL ? `?backend=${encodeURIComponent(backend)}` : "";
  return `/visit/${encodeURIComponent(id)}${q}`;
}

function PhotoPicker({ files, setFiles }: { files: File[]; setFiles: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const add = (list: FileList | null) => {
    const imgs = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    if (imgs.length) setFiles([...files, ...imgs]);
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => ref.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        className={`flex h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-sm transition ${
          over ? "border-ink bg-tile text-ink" : "border-black/10 text-ink-soft hover:border-ink/40 hover:text-ink"
        }`}
      >
        <CloudArrowUpIn className="size-6" />
        <span>
          <span className="font-medium text-ink">Drop photos</span>
        </span>
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <div className="grid grid-cols-6 gap-2">
          {files.map((f, i) => (
            <div key={`${f.name}-${i}`} className="group relative aspect-square overflow-hidden rounded-xl bg-tile">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previews[i]} alt={f.name} className="size-full object-cover" />
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles(files.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white opacity-0 transition group-hover:opacity-100"
              >
                <Xmark className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NewVisit() {
  const router = useRouter();
  const params = useSearchParams();
  const [backend, setBackend] = useState(resolveBackendUrl(params.get("backend")));
  const [name, setName] = useState("");
  const [checklist, setChecklist] = useState("example");
  const [photos, setPhotos] = useState<File[]>([]);
  const [transcript, setTranscript] = useState<File | null>(null);
  const [busy, setBusy] = useState<"batch" | "live" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<{ visitId: string } | null>(null);
  // Where the phone reaches this dashboard. Defaults to this page's origin; edit it to the LAN IP / tunnel.
  const origin = useSyncExternalStore(
    noSubscribe,
    () => process.env.NEXT_PUBLIC_PUBLIC_DASHBOARD_URL || window.location.origin,
    () => "",
  );
  const [phoneBaseEdit, setPhoneBase] = useState<string | null>(null);
  const phoneBase = phoneBaseEdit ?? origin;
  const transcriptRef = useRef<HTMLInputElement>(null);

  const startBatch = async () => {
    setBusy("batch");
    setError(null);
    try {
      const { visit_id } = await api.createVisit(backend, checklist, name);
      saveVisitName(visit_id, name);
      trackJob(visit_id, `Processing ${photos.length} photos${transcript ? " and the transcript" : ""}`, api.runBatch(backend, visit_id, photos, transcript));
      router.push(visitHref(visit_id, backend));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const startLive = async () => {
    setBusy("live");
    setError(null);
    try {
      const { visit_id } = await api.createVisit(backend, checklist, name);
      saveVisitName(visit_id, name);
      setLive({ visitId: visit_id });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const captureUrl = live
    ? `${phoneBase.replace(/\/+$/, "")}/capture?visit=${encodeURIComponent(live.visitId)}&backend=${encodeURIComponent(backend)}`
    : "";

  return (
    <div className="app-bg flex min-h-dvh gap-5 p-5">
      <Rail active="new" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-[32px] font-bold leading-tight text-ink">New visit</h1>
        </header>

        <section className="flex flex-col gap-5 panel p-6">
          <div className="grid grid-cols-[1fr_200px] gap-4">
            <TextField name="name">
              <Label>Visit name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Müller residence, Berlin-Pankow" />
            </TextField>
            <TextField name="checklist">
              <Label>Checklist</Label>
              <Input value={checklist} onChange={(e) => setChecklist(e.target.value)} />
            </TextField>
          </div>
          <TextField name="backend">
            <Label>Backend</Label>
            <Input value={backend} onChange={(e) => setBackend(e.target.value.replace(/\/+$/, ""))} className="font-mono text-sm" />
          </TextField>
        </section>

        <Tabs className="flex flex-col gap-4">
          <Tabs.ListContainer>
            <Tabs.List aria-label="Mode">
              <Tabs.Tab id="batch">
                Upload
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="live">
                Live
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>

          <Tabs.Panel id="batch" className="flex flex-col gap-5 panel p-6">
            <PhotoPicker files={photos} setFiles={setPhotos} />
            <div className="flex items-center gap-3">
              <Button variant="secondary" className="rounded-full" onPress={() => transcriptRef.current?.click()}>
                <FileText className="size-4" />
                Transcript
              </Button>
              {transcript && <span className="truncate text-[14px] text-ink-soft">{transcript.name}</span>}
              {transcript && (
                <Button isIconOnly size="sm" variant="ghost" aria-label="Remove transcript" onPress={() => setTranscript(null)}>
                  <Xmark className="size-4" />
                </Button>
              )}
              <input
                ref={transcriptRef}
                type="file"
                accept=".json,.txt,.vtt,.srt,application/json,text/plain"
                hidden
                onChange={(e) => {
                  setTranscript(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-border pt-5">
              <span className="tnum mr-auto text-[14px] text-ink-soft">{photos.length || ""}</span>
              <Button size="lg" className="rounded-full" onPress={() => void startBatch()} isPending={busy === "batch"} isDisabled={!photos.length && !transcript}>
                {busy === "batch" ? <Spinner color="current" size="sm" /> : <PlayFill className="size-4" />}
                Run
              </Button>
            </div>
          </Tabs.Panel>

          <Tabs.Panel id="live" className="flex flex-col gap-5 panel p-6">
            {!live ? (
              <div className="flex items-center gap-5">
                <p className="flex-1 text-[15px] text-ink-soft">Glasses or phone</p>
                <Button size="lg" className="rounded-full" onPress={() => void startLive()} isPending={busy === "live"}>
                  {busy === "live" ? <Spinner color="current" size="sm" /> : <PlayFill className="size-4" />}
                  Start live
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-[1fr_auto] gap-6">
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="text-[13px] text-ink-soft">Visit id</span>
                    <span className="font-mono text-3xl font-semibold">{live.visitId}</span>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl bg-tile p-4 text-sm">
                    <Glasses className="mt-0.5 size-5 shrink-0" />
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="font-medium">Glasses</span>
                      <span className="text-ink-soft">
                        Backend <code className="font-mono text-foreground">{backend}</code>, visit id{" "}
                        <code className="font-mono text-foreground">{live.visitId}</code>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl bg-tile p-4 text-sm">
                    <Smartphone className="mt-0.5 size-5 shrink-0" />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <span className="font-medium">Phone: scan the code</span>
                      <TextField name="phoneBase" aria-label="Dashboard URL as seen from the phone">
                        <Input value={phoneBase} onChange={(e) => setPhoneBase(e.target.value)} className="font-mono text-xs" />
                        <Description>Needs https on the phone</Description>
                      </TextField>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <Button size="lg" className="rounded-full" onPress={() => router.push(visitHref(live.visitId, backend))}>
                      Open
                    </Button>
                    <Button size="lg" variant="secondary" className="rounded-full" onPress={() => setLive(null)}>
                      New
                    </Button>
                  </div>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <div className="rounded-2xl bg-white p-3 ring-1 ring-black/5">
                    <QRCodeSVG value={captureUrl} size={200} />
                  </div>
                  <a href={captureUrl} className="max-w-[220px] truncate font-mono text-[11px] text-link hover:underline">
                    {captureUrl}
                  </a>
                </div>
              </div>
            )}
          </Tabs.Panel>
        </Tabs>

        <RecentVisits />

        {error && (
          <div className="panel px-5 py-4 text-sm text-danger">
            {error.includes("Failed to fetch") ? `No backend at ${backend}` : error}
          </div>
        )}
      </div>
    </div>
  );
}

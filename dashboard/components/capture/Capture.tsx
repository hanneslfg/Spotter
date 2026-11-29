"use client";

// Phone fallback for the glasses (CONTRACTS.md §1–§2):
// rear camera → "frame" every 1 s, mic → 16 kHz PCM16 "audio" every 200 ms,
// "capture" → high-res "photo", "say" → play audio_b64 (or speak the text).

import { Button, Input } from "@heroui/react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Microphone, StopFill, VolumeFill } from "@/components/visit/icons";
import { resolveBackendUrl, toWsUrl } from "@/lib/config";
import type { DeviceInbound } from "@/lib/types";

type Conn = "idle" | "connecting" | "open" | "reconnecting";

const noSubscribe = () => () => {};

function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    s += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(s);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function canvasJpegB64(canvas: HTMLCanvasElement, quality: number): Promise<string> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new Error("JPEG encode failed");
  return bytesToB64(new Uint8Array(await blob.arrayBuffer()));
}

type Session = {
  stream: MediaStream;
  ws: WebSocket | null;
  ctx: AudioContext;
  node: AudioWorkletNode;
  frameTimer: ReturnType<typeof setInterval>;
  retryTimer: ReturnType<typeof setTimeout> | null;
  wakeLock: { release: () => Promise<void> } | null;
  seq: number;
  stopped: boolean;
};

export function Capture() {
  const params = useSearchParams();
  const backend = resolveBackendUrl(params.get("backend"));
  const [visitId, setVisitId] = useState(params.get("visit") ?? "");
  const [running, setRunning] = useState(false);
  const [conn, setConn] = useState<Conn>("idle");
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState({ frames: 0, audio: 0, photos: 0 });
  const [level, setLevel] = useState(0);
  const [say, setSay] = useState<{ text: string; at: number } | null>(null);
  const [flash, setFlash] = useState(0);
  const secure = useSyncExternalStore(noSubscribe, () => window.isSecureContext, () => true);
  const pageIsHttps = useSyncExternalStore(noSubscribe, () => window.location.protocol === "https:", () => false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const connectRef = useRef<() => void>(() => {});

  const send = useCallback((msg: object): boolean => {
    const ws = sessionRef.current?.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    // Drop rather than queue if the link is slow: stale frames are useless.
    if (ws.bufferedAmount > 2_000_000) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const grab = useCallback(async (maxWidth: number | null, quality: number) => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const scale = maxWidth ? Math.min(1, maxWidth / video.videoWidth) : 1;
    const w = Math.round(video.videoWidth * scale);
    const h = Math.round(video.videoHeight * scale);
    const canvas = (canvasRef.current ??= document.createElement("canvas"));
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(video, 0, 0, w, h);
    return { b64: await canvasJpegB64(canvas, quality), w, h };
  }, []);

  const playSay = useCallback(async (msg: Extract<DeviceInbound, { type: "say" }>) => {
    setSay({ text: msg.text, at: Date.now() });
    const ctx = sessionRef.current?.ctx;
    if (msg.audio_b64 && ctx) {
      try {
        const buf = await ctx.decodeAudioData(b64ToBytes(msg.audio_b64).buffer);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start();
        return;
      } catch {
        /* fall through to speech synthesis */
      }
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(msg.text));
    }
  }, []);

  const connect = useCallback(() => {
    const s = sessionRef.current;
    if (!s || s.stopped) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(toWsUrl(backend, `ws/device/${encodeURIComponent(visitId)}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    s.ws = ws;
    ws.onopen = () => {
      setConn("open");
      setError(null);
      ws.send(JSON.stringify({ type: "hello", device: "phone", visit_id: visitId }));
    };
    ws.onmessage = async (ev) => {
      let msg: DeviceInbound;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === "capture") {
        setFlash(Date.now());
        const shot = await grab(null, 0.9);
        if (shot && send({ type: "photo", ts: Date.now(), request_id: msg.request_id, jpeg_b64: shot.b64 })) {
          setStats((x) => ({ ...x, photos: x.photos + 1 }));
        }
      } else if (msg.type === "say") {
        void playSay(msg);
      }
    };
    ws.onclose = () => {
      const cur = sessionRef.current;
      if (!cur || cur.stopped) return;
      setConn("reconnecting");
      cur.retryTimer = setTimeout(() => connectRef.current(), 1500);
    };
  }, [backend, visitId, grab, send, playSay]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  const stop = useCallback(() => {
    const s = sessionRef.current;
    sessionRef.current = null;
    if (!s) return;
    s.stopped = true;
    clearInterval(s.frameTimer);
    if (s.retryTimer) clearTimeout(s.retryTimer);
    if (s.ws) {
      s.ws.onclose = null;
      s.ws.close();
    }
    s.node.port.onmessage = null;
    s.node.disconnect();
    void s.ctx.close();
    s.stream.getTracks().forEach((t) => t.stop());
    void s.wakeLock?.release().catch(() => {});
    if (videoRef.current) videoRef.current.srcObject = null;
    setRunning(false);
    setConn("idle");
    setLevel(0);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!visitId.trim()) {
      setError("Enter the visit id first.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera not available. Open this page over https (or localhost).");
      return;
    }
    try {
      // Created inside the tap so iOS lets it play audio later.
      const ctx = new AudioContext();
      await ctx.resume();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play().catch(() => {});

      await ctx.audioWorklet.addModule("/pcm16-worklet.js");
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "pcm16-downsampler", {
        processorOptions: { targetRate: 16000, chunkMs: 200 },
      });
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination); // keeps the worklet pulled on every browser

      node.port.onmessage = (ev: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
        setLevel(Math.min(1, ev.data.rms * 6));
        const ok = send({
          type: "audio",
          ts: Date.now(),
          pcm16_b64: bytesToB64(new Uint8Array(ev.data.pcm)),
          sample_rate: 16000,
          channels: 1,
        });
        if (ok) setStats((x) => ({ ...x, audio: x.audio + 1 }));
      };

      let wakeLock: Session["wakeLock"] = null;
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Session["wakeLock"]> } };
        wakeLock = (await nav.wakeLock?.request("screen")) ?? null;
      } catch {
        /* optional */
      }

      const frameTimer = setInterval(async () => {
        const s = sessionRef.current;
        if (!s || s.ws?.readyState !== WebSocket.OPEN) return;
        const shot = await grab(640, 0.6);
        if (!shot) return;
        s.seq += 1;
        if (send({ type: "frame", ts: Date.now(), seq: s.seq, jpeg_b64: shot.b64, w: shot.w, h: shot.h })) {
          setStats((x) => ({ ...x, frames: x.frames + 1 }));
        }
      }, 1000);

      sessionRef.current = { stream, ws: null, ctx, node, frameTimer, retryTimer: null, wakeLock, seq: 0, stopped: false };
      setRunning(true);
      setConn("connecting");
      connect();
    } catch (e) {
      setError(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
      stop();
    }
  }, [visitId, send, grab, connect, stop]);

  useEffect(() => () => stop(), [stop]);

  const mixed = pageIsHttps && backend.startsWith("http:");
  const connLabel = { idle: "Not connected", connecting: "Connecting…", open: "Connected", reconnecting: "Reconnecting…" }[conn];

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-black text-white">
      <video ref={videoRef} className="absolute inset-0 size-full object-cover" muted playsInline autoPlay />
      {flash > 0 && <div key={flash} className="capture-flash pointer-events-none absolute inset-0 bg-white" />}

      <div className="absolute inset-x-0 top-0 flex flex-col gap-2 bg-gradient-to-b from-black/70 to-transparent p-4 pb-10">
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`size-2.5 rounded-full ${
              conn === "open" ? "bg-success" : conn === "idle" ? "bg-white/40" : "animate-pulse bg-warning"
            }`}
          />
          <span className="font-medium">{connLabel}</span>
          {visitId && <span className="ml-auto font-mono text-xs text-white/70">visit {visitId}</span>}
        </div>
        {running && (
          <div className="flex items-center gap-4 font-mono text-xs text-white/80">
            <span className="flex items-center gap-1">
              <Camera className="size-3.5" /> {stats.frames}
            </span>
            <span className="flex items-center gap-1">
              <Microphone className="size-3.5" /> {stats.audio}
            </span>
            <span>photos {stats.photos}</span>
            <div className="ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-success transition-[width] duration-150" style={{ width: `${level * 100}%` }} />
            </div>
          </div>
        )}
      </div>

      {say && (
        <div key={say.at} className="say-in absolute inset-x-4 bottom-36 flex items-start gap-3 rounded-2xl bg-black/70 p-4 backdrop-blur">
          <VolumeFill className="mt-0.5 size-5 shrink-0 text-accent" />
          <p className="text-lg font-medium leading-snug">{say.text}</p>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 bg-gradient-to-t from-black/80 to-transparent p-4 pt-12">
        {(!secure || mixed || error) && (
          <p className="rounded-xl bg-danger/80 px-3 py-2 text-sm">
            {error ??
              (!secure
                ? "This page isn't on https, so the phone will block the camera. Use an https tunnel."
                : "Page is https but the backend is http: the socket will be blocked. Use an https backend URL (?backend=…).")}
          </p>
        )}
        {!running ? (
          <div className="flex flex-col gap-3">
            {!params.get("visit") && (
              <Input
                aria-label="Visit id"
                placeholder="Visit id"
                value={visitId}
                onChange={(e) => setVisitId(e.target.value.trim())}
                className="h-12 text-base"
              />
            )}
            <Button size="lg" className="h-14 w-full rounded-2xl text-base" onPress={() => void start()}>
              <Camera className="size-5" />
              Start camera and mic
            </Button>
          </div>
        ) : (
          <Button size="lg" variant="danger" className="h-14 w-full rounded-2xl text-base" onPress={stop}>
            <StopFill className="size-5" />
            Stop
          </Button>
        )}
      </div>
    </div>
  );
}

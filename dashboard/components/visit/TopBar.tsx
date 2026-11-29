"use client";

import { Spinner, Tooltip } from "@heroui/react";
import { useState } from "react";
import { usePendingJob } from "@/lib/pending";
import { ArrowsExpand, Check, Link as LinkIcon, Magnifier, Signal, Sliders, Smartphone, Xmark } from "./icons";
import { useVisitCtx } from "./VisitContext";

function IconButton({
  label,
  onPress,
  active,
  children,
}: {
  label: string;
  onPress?: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip delay={150}>
      <Tooltip.Trigger>
        <button type="button" aria-label={label} data-active={active} onClick={onPress} className="icon-btn relative size-12 shadow-sm">
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Content>
        <p>{label}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}

export function TopBar() {
  const { query, setQuery, connection, cloud, backendUrl, error, visitId, openAsk, filter, setFilter } = useVisitCtx();
  const live = connection === "open" || cloud === "on";
  const job = usePendingJob(visitId);
  const [copied, setCopied] = useState(false);

  const liveLabel =
    connection === "fixture"
      ? "Sample data"
      : [
          connection === "open" ? `Backend live (${backendUrl})` : `Backend ${connection === "connecting" ? "connecting" : "reconnecting"}${error ? `: ${error}` : ""}`,
          cloud === "on" ? "Cloud live" : cloud === "connecting" ? "Cloud connecting" : null,
        ]
          .filter(Boolean)
          .join(" · ");

  const copyCaptureLink = async () => {
    const url = `${window.location.origin}/capture?visit=${encodeURIComponent(visitId)}&backend=${encodeURIComponent(backendUrl)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Phone capture link", url);
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  return (
    <div className="grid h-12 shrink-0 grid-cols-[360px_minmax(0,1fr)_400px] items-center gap-5">
      <label className="icon-btn flex h-12 items-center gap-3 px-5 focus-within:border-ink/30 [place-items:normal]">
        <Magnifier className="size-4 shrink-0 text-ink-soft" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search"
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft"
        />
        {query ? (
          <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="text-ink-soft hover:text-ink">
            <Xmark className="size-4" />
          </button>
        ) : (
          <Tooltip delay={150}>
            <Tooltip.Trigger>
              <button
                type="button"
                aria-label="Show open items only"
                onClick={() => setFilter(filter === "open" ? "all" : "open")}
                className={filter === "open" ? "text-ink" : "text-ink-soft hover:text-ink"}
              >
                <Sliders className="size-4" />
              </button>
            </Tooltip.Trigger>
            <Tooltip.Content>
              <p>{filter === "open" ? "Show all items" : "Show open items only"}</p>
            </Tooltip.Content>
          </Tooltip>
        )}
      </label>

      <div className="flex min-w-0 justify-center">
        {job && job.status !== "done" && (
          <span
            className={`flex h-10 items-center gap-2 truncate rounded-full px-4 text-sm font-medium shadow-sm ${
              job.status === "error" ? "bg-danger text-white" : "icon-btn text-ink"
            }`}
          >
            {job.status === "running" && <Spinner size="sm" color="current" />}
            {job.status === "error" ? `Batch failed: ${job.error}` : `${job.label}…`}
          </span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5">
        <IconButton label={liveLabel}>
          <Signal className="size-[18px]" />
          <span
            className={`absolute right-2.5 top-2.5 size-2.5 rounded-full ring-2 ring-white ${
              live ? "animate-pulse bg-danger" : connection === "fixture" ? "bg-ink-soft/50" : "animate-pulse bg-warning"
            }`}
          />
        </IconButton>
        <IconButton label={copied ? "Copied" : "Copy the phone capture link"} onPress={() => void copyCaptureLink()}>
          {copied ? <Check className="size-[18px]" /> : <LinkIcon className="size-[18px]" />}
        </IconButton>
        <IconButton label="Full screen" onPress={toggleFullscreen}>
          <ArrowsExpand className="size-[18px]" />
        </IconButton>
        <button
          type="button"
          onClick={openAsk}
          className="ml-1 flex h-12 items-center gap-2 rounded-full bg-ink pl-4 pr-5 text-sm font-semibold text-white shadow-sm transition hover:bg-ink/85"
        >
          <Smartphone className="size-[18px]" />
          Ask homeowner
        </button>
      </div>
    </div>
  );
}

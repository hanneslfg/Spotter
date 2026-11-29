// Types for the checklist state object. Source of truth: CONTRACTS.md §3–§4.

export type ItemType =
  | "Radio"
  | "Checkbox"
  | "Freetext"
  | "Image"
  | "Signature"
  | "Title"
  | "Description";

export type ItemStatus =
  | "filled"
  | "missing"
  | "conflict"
  | "needs_human"
  | "not_applicable";

export type PhotoEvidence = {
  type: "photo";
  photo_id: string;
  /** Not in the contract yet: the value this photo supports (used by conflict "Use this"). */
  value?: ItemValue;
};

export type TranscriptEvidence = {
  type: "transcript";
  segment_id: number;
  quote: string;
  /** Not in the contract yet: the value this quote supports (used by conflict "Use this"). */
  value?: ItemValue;
};

export type Evidence = PhotoEvidence | TranscriptEvidence;

export type ItemValue = string | string[] | null;

export type ChecklistItem = {
  type: ItemType;
  label: string;
  block: string;
  segment: string;
  options?: string[];
  visible: boolean;
  value: ItemValue;
  status: ItemStatus;
  confidence: number;
  source: "ai" | "human";
  locked: boolean;
  evidence: Evidence[];
  note?: string | null;
};

export type PhotoQuality = {
  blur: boolean;
  reflection: boolean;
  finger: boolean;
  ok: boolean;
};

export type Photo = {
  url: string;
  source: "glasses" | "phone" | "upload" | "homeowner";
  ts: number;
  category: string;
  slot: string | null;
  quality: PhotoQuality;
  description: string;
};

export type TranscriptSegment = {
  id: number;
  speaker: "consultant" | "homeowner" | "unknown";
  start_ms: number;
  end_ms: number;
  text: string;
};

export type FlagLevel = "high" | "medium" | "low";

export type Flag = {
  id: string;
  level: FlagLevel;
  kind: "missing" | "conflict" | "overlooked" | "quality";
  item_id: string | null;
  text: string;
  sources: { title: string; url: string }[];
};

export type VisitEvent = { ts: number; text: string };

export type VisitState = {
  visit_id: string;
  checklist_id: string;
  updated_at: number;
  items: Record<string, ChecklistItem>;
  photos: Record<string, Photo>;
  transcript: TranscriptSegment[];
  flags: Flag[];
  events: VisitEvent[];
  last_say: { ts: number; text: string } | null;
};

// Backend → dashboard socket messages (CONTRACTS.md §4).
export type DashboardMessage =
  | { type: "state"; state: VisitState }
  | { type: "frame"; jpeg_b64: string }
  | { type: "say"; text: string };

// Backend → device socket messages (CONTRACTS.md §2).
export type DeviceInbound =
  | { type: "capture"; request_id: string; reason?: string }
  | { type: "say"; id?: string; text: string; audio_b64?: string; format?: string };

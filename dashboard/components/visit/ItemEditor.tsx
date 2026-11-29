"use client";

import { Button, Checkbox, CheckboxGroup, Input, Radio, RadioGroup, Spinner, TextArea } from "@heroui/react";
import { useRef, useState, type DragEvent } from "react";
import type { ChecklistItem, ItemValue } from "@/lib/types";
import { CloudArrowUpIn } from "./icons";
import { useVisitCtx } from "./VisitContext";

export function ImageDropZone({ itemId, compact = false }: { itemId: string; compact?: boolean }) {
  const { uploadPhoto } = useVisitCtx();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setBusy(true);
    setErr(null);
    try {
      for (const f of list) await uploadPhoto(f, itemId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void send(e.dataTransfer.files);
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm transition ${
          compact ? "h-14 px-4" : "h-24 px-6"
        } ${over ? "border-ink bg-tile text-ink" : "border-black/10 text-ink-soft hover:border-ink/40 hover:text-ink"}`}
      >
        {busy ? <Spinner size="sm" /> : <CloudArrowUpIn className="size-5" />}
        <span>{busy ? "Uploading" : "Add photo"}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void send(e.target.files);
          e.target.value = "";
        }}
      />
      {err && <p className="text-xs text-danger">{err}</p>}
    </div>
  );
}

export function ItemEditor({
  itemId,
  item,
  onDone,
}: {
  itemId: string;
  item: ChecklistItem;
  onDone: () => void;
}) {
  const { editItem } = useVisitCtx();
  const options = item.options ?? [];
  const [radio, setRadio] = useState<string>(typeof item.value === "string" ? item.value : "");
  const [checks, setChecks] = useState<string[]>(Array.isArray(item.value) ? item.value : []);
  const [text, setText] = useState<string>(typeof item.value === "string" ? item.value : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (value: ItemValue) => {
    setBusy(true);
    setErr(null);
    try {
      await editItem(itemId, value);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (item.type === "Image") {
    return (
      <div className="flex flex-col gap-3">
        <ImageDropZone itemId={itemId} />
        <div className="flex justify-end">
          <Button size="sm" variant="tertiary" onPress={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  if (item.type === "Signature") {
    return (
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span>Signed on site.</span>
        <Button size="sm" variant="tertiary" onPress={onDone}>
          Close
        </Button>
      </div>
    );
  }

  let field = null;
  let value: ItemValue = null;
  if (item.type === "Radio") {
    value = radio || null;
    field = (
      <RadioGroup
        aria-label={item.label}
        value={radio}
        onChange={setRadio}
        orientation="horizontal"
        className="flex-wrap gap-x-5 gap-y-2"
      >
        {options.map((o) => (
          <Radio key={o} value={o}>
            <Radio.Content>
              <Radio.Control>
                <Radio.Indicator />
              </Radio.Control>
              {o}
            </Radio.Content>
          </Radio>
        ))}
      </RadioGroup>
    );
  } else if (item.type === "Checkbox") {
    value = checks;
    field = (
      <CheckboxGroup aria-label={item.label} value={checks} onChange={setChecks} className="flex flex-row flex-wrap gap-x-5 gap-y-2">
        {options.map((o) => (
          <Checkbox key={o} value={o}>
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              {o}
            </Checkbox.Content>
          </Checkbox>
        ))}
      </CheckboxGroup>
    );
  } else {
    value = text.trim() ? text.trim() : null;
    field =
      text.length > 60 || text.includes("\n") ? (
        <TextArea aria-label={item.label} value={text} onChange={(e) => setText(e.target.value)} className="w-full" rows={3} />
      ) : (
        <Input
          aria-label={item.label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full max-w-lg"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter") void save(text.trim() ? text.trim() : null);
            if (e.key === "Escape") onDone();
          }}
        />
      );
  }

  return (
    <div className="flex flex-col gap-3">
      {field}
      <div className="flex items-center justify-end gap-2">
        {err && <span className="mr-auto text-xs text-danger">{err}</span>}
        <Button size="sm" variant="tertiary" onPress={onDone} isDisabled={busy}>
          Cancel
        </Button>
        <Button size="sm" onPress={() => void save(value)} isPending={busy}>
          {busy ? <Spinner color="current" size="sm" /> : null}
          Save
        </Button>
      </div>
    </div>
  );
}

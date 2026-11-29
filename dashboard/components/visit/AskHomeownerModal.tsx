"use client";

import { Button, Input, Label, Modal, Spinner, TextField } from "@heroui/react";
import { useMemo, useState } from "react";
import * as api from "@/lib/api";
import { Smartphone } from "./icons";
import { useVisitCtx } from "./VisitContext";

export function AskHomeownerModal({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (o: boolean) => void }) {
  const { state, visitId, backendUrl, fromFixture } = useVisitCtx();
  const [phone, setPhone] = useState("+49 ");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  // What the homeowner will be asked for is decided by the backend; this is only a preview.
  const open = useMemo(
    () =>
      Object.entries(state?.items ?? {}).filter(
        ([, it]) => it.visible && (it.status === "missing" || it.status === "needs_human") && it.type !== "Signature",
      ),
    [state],
  );

  const send = async () => {
    setBusy(true);
    setResult(null);
    try {
      if (fromFixture) throw new Error("Not sent: sample visit has no backend");
      await api.requestHomeowner(backendUrl, visitId, phone.replace(/\s+/g, ""));
      setResult({ ok: true, text: "Sent" });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setResult(null);
      }}
      variant="blur"
    >
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Icon className="bg-accent-soft text-accent-soft-foreground">
              <Smartphone className="size-5" />
            </Modal.Icon>
            <Modal.Heading>Ask the homeowner</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">
            <TextField className="w-full" name="phone" type="tel">
              <Label>Mobile</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+49 151 2345678" />
            </TextField>
            {open.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-[13px] text-muted">They’ll be asked for {open.length} items</p>
                <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm">
                  {open.map(([id, it]) => (
                    <li key={id} className="flex items-center justify-between gap-3 rounded-lg bg-default/60 px-3 py-1.5">
                      <span>{it.label}</span>
                      <span className="shrink-0 text-xs text-muted">{it.block}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result && <p className={`text-sm ${result.ok ? "text-success" : "text-danger"}`}>{result.text}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="secondary">
              Cancel
            </Button>
            <Button onPress={() => void send()} isPending={busy} isDisabled={phone.replace(/\D/g, "").length < 8}>
              {busy ? <Spinner color="current" size="sm" /> : null}
              Send
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

"use client";

import { Tooltip } from "@heroui/react";
import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { ChartColumn, ListCheck, LogoMark, Plus, Smartphone } from "@/components/visit/icons";
import { CONSULTANT } from "@/lib/consultant";

type Section = "visit" | "new" | "capture" | "eval";

function RailLink({
  href,
  label,
  active,
  icon: Icon,
}: {
  href: string;
  label: string;
  active: boolean;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}) {
  return (
    <Tooltip delay={150}>
      <Tooltip.Trigger>
        <Link href={href} aria-label={label} data-active={active} className="icon-btn size-12 shadow-sm">
          <Icon className="size-5" />
        </Link>
      </Tooltip.Trigger>
      <Tooltip.Content placement="right">
        <p>{label}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}

/** Slim icon rail on the left of every desktop page. */
export function Rail({ active, visitId }: { active: Section; visitId?: string }) {
  const v = visitId ?? "demo";
  return (
    <nav className="sticky top-5 flex h-[calc(100dvh-2.5rem)] w-[72px] shrink-0 flex-col items-center gap-3 self-start py-1">
      <Link href="/new" aria-label="Site Visit Copilot" className="icon-btn mb-6 size-12 text-ink shadow-sm">
        <LogoMark className="size-6" />
      </Link>
      <RailLink href={`/visit/${encodeURIComponent(v)}`} label="Visit" active={active === "visit"} icon={ListCheck} />
      <RailLink href="/new" label="New visit" active={active === "new"} icon={Plus} />
      <RailLink href={`/capture?visit=${encodeURIComponent(v)}`} label="Phone capture" active={active === "capture"} icon={Smartphone} />
      <RailLink href="/eval" label="Eval" active={active === "eval"} icon={ChartColumn} />
      <div className="mt-auto" />
      <Tooltip delay={150}>
        <Tooltip.Trigger>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={CONSULTANT.photo} alt={CONSULTANT.name} className="size-12 rounded-full object-cover shadow-sm ring-[3px] ring-white" />
        </Tooltip.Trigger>
        <Tooltip.Content placement="right">
          <p>
            {CONSULTANT.name}, {CONSULTANT.role.toLowerCase()}
          </p>
        </Tooltip.Content>
      </Tooltip>
    </nav>
  );
}

"use client";

// One place for icons. Phosphor Icons (MIT, https://phosphoricons.com), regular weight
// unless noted. The export names are ours, so swapping the set only touches this file.

import {
  ArrowRight as PhArrowRight,
  ArrowSquareOut,
  ArrowUpRight as PhArrowUpRight,
  CalendarBlank,
  Camera as PhCamera,
  ChartBar,
  Check as PhCheck,
  CheckCircle,
  CloudArrowUp,
  CornersOut,
  DeviceMobile,
  Eye as PhEye,
  Eyeglasses,
  Fan,
  FileText as PhFileText,
  HouseLine,
  ImageSquare,
  Info,
  Lightning,
  Link as PhLink,
  ListBullets,
  ListChecks,
  MagnifyingGlass,
  Microphone as PhMicrophone,
  PencilSimple,
  Play,
  Plus as PhPlus,
  Quotes,
  Broadcast,
  Signature,
  SlidersHorizontal,
  SolarPanel,
  SolarRoof,
  SpeakerHigh,
  Stop,
  Warning,
  WarningCircle,
  X,
  type IconProps,
} from "@phosphor-icons/react";
import type { ComponentType } from "react";

type Icon = ComponentType<IconProps>;

const w =
  (C: Icon, weight: IconProps["weight"] = "regular"): Icon =>
  // eslint-disable-next-line react/display-name
  (p) => <C weight={weight} {...p} />;

export const ArrowRight = w(PhArrowRight);
export const ArrowUpRight = w(PhArrowUpRight);
export const ArrowUpRightFromSquare = w(ArrowSquareOut);
export const ArrowsExpand = w(CornersOut);
export const Calendar = w(CalendarBlank);
export const Camera = w(PhCamera);
export const ChartColumn = w(ChartBar);
export const Check = w(PhCheck, "bold");
export const CircleCheck = w(CheckCircle, "fill");
export const CircleExclamationFill = w(WarningCircle, "fill");
export const CircleInfo = w(Info);
export const CloudArrowUpIn = w(CloudArrowUp);
export const Comment = w(Quotes, "fill");
export const Eye = w(PhEye);
export const FileText = w(PhFileText);
export const Flame = w(Fan);
export const Glasses = w(Eyeglasses);
export const House = w(HouseLine);
export const Link = w(PhLink);
export const ListCheck = w(ListChecks);
export const ListUl = w(ListBullets);
export const Magnifier = w(MagnifyingGlass);
export const Microphone = w(PhMicrophone);
export const Pencil = w(PencilSimple);
export const Picture = w(ImageSquare);
export const PlayFill = w(Play, "fill");
export const Plus = w(PhPlus);
export const Signal = w(Broadcast);
export const SignatureIcon = w(Signature);
export const Sliders = w(SlidersHorizontal);
export const Smartphone = w(DeviceMobile);
export const StopFill = w(Stop, "fill");
export const Sun = w(SolarPanel);
export const Thunderbolt = w(Lightning);
export const TriangleExclamationFill = w(Warning, "fill");
export const VolumeFill = w(SpeakerHigh, "fill");
export const Xmark = w(X);

/** Mark: a solar roof in an outlined rounded square, like the reference's logo tile. */
export function LogoMark({ className }: { className?: string }) {
  return <SolarRoof weight="duotone" className={className} />;
}

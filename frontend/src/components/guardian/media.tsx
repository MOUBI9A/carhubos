"use client";

import React, { useEffect, useState } from "react";
import { Camera, Check, Film, Loader2, Plus } from "lucide-react";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { useTx } from "@/i18n/tx";
import type { EvidenceKind, GuardianEvidence } from "./types";

export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
export const VIDEO_TYPES = "video/mp4,video/quicktime";

export const KIND_LABEL: Record<EvidenceKind, string> = {
  VIDEO: "Video around the car",
  OVERVIEW: "Photo of the whole car",
  ODOMETER: "Photo of the kilometers",
  FUEL: "Photo of the fuel",
  DAMAGE: "Damage",
  REPAIR: "Repair",
};

/** Too big a file is stopped here, before a long upload on a phone. */
export function sizeProblem(file: File, kind: EvidenceKind): string | null {
  const limit = kind === "VIDEO" ? 32 : 8;
  if (file.size <= limit * 1048576) return null;
  return kind === "VIDEO"
    ? "This video is too big. Film for about 20 seconds, or choose a lower quality."
    : "This photo is too big. The limit is 8 MB.";
}

/** Shows one photo or video. The link is private and works for a short time only. */
export function Media({
  evidence,
  reportId,
  side,
  className,
}: {
  evidence: GuardianEvidence;
  reportId: string;
  side: "staff" | "customer";
  className?: string;
}) {
  const tx = useTx();
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setUrl("");
    setFailed(false);
    api
      .get<{ url: string }>(`/guardian/${side}/reports/${reportId}/media/${evidence.id}/url`)
      .then(({ data }) => live && setUrl(data.url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [evidence.id, reportId, side]);

  const frame = cn("aspect-video w-full rounded-xl bg-surface-raised", className);
  if (failed)
    return (
      <div className={cn(frame, "flex items-center justify-center p-4 text-center text-sm text-text-muted")}>
        {tx("This file could not be opened.")}
      </div>
    );
  if (!url)
    return (
      <div className={cn(frame, "flex items-center justify-center")}>
        <Loader2 className="h-5 w-5 animate-spin text-text-faint" />
      </div>
    );
  if (evidence.kind === "VIDEO")
    return <video controls playsInline preload="metadata" src={url} className={cn(frame, "bg-black object-contain")} />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title={tx("Open the full photo")}>
      <img src={url} alt={tx(KIND_LABEL[evidence.kind])} className={cn(frame, "object-cover")} />
    </a>
  );
}

/** One thing to film or photograph: a big button first, then the picture with a green tick. */
export function CaptureTile({
  kind,
  label,
  items,
  reportId,
  side,
  onFile,
  busy,
}: {
  kind: EvidenceKind;
  label?: string;
  items: GuardianEvidence[];
  reportId: string;
  side: "staff" | "customer";
  /** Missing when the check is closed: the tile only shows. */
  onFile?: (file: File) => void;
  busy: boolean;
}) {
  const tx = useTx();
  const Icon = kind === "VIDEO" ? Film : Camera;
  const last = items[items.length - 1];
  const input = onFile && (
    <input
      type="file"
      className="sr-only"
      disabled={busy}
      accept={kind === "VIDEO" ? VIDEO_TYPES : IMAGE_TYPES}
      capture="environment"
      aria-label={tx(label ?? KIND_LABEL[kind])}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) onFile(file);
      }}
    />
  );
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <span
          className={cn(
            "flex h-6 w-6 items-center justify-center rounded-full",
            last ? "bg-success/15 text-success" : "bg-surface-raised text-text-faint",
          )}
        >
          {last ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
        </span>
        {tx(label ?? KIND_LABEL[kind])}
      </p>
      {last ? (
        <>
          <Media evidence={last} reportId={reportId} side={side} />
          {input && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              {input}
              <Plus className="h-4 w-4" /> {tx("Add another one")}
            </label>
          )}
        </>
      ) : input ? (
        <label className="flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 text-primary transition-colors hover:bg-primary/10 focus-within:ring-2 focus-within:ring-primary">
          {input}
          {busy ? <Loader2 className="h-7 w-7 animate-spin" /> : <Icon className="h-7 w-7" />}
          <span className="text-sm font-semibold">{tx(kind === "VIDEO" ? "Film the car" : "Take a photo")}</span>
        </label>
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-surface-raised text-sm text-text-muted">
          {tx("Nothing here")}
        </div>
      )}
    </div>
  );
}

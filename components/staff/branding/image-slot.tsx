"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { downsizeImage } from "@/lib/client-resize";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";

type Kind = "logo" | "logo_dark" | "cover" | "doctor";

/** One image (logo, dark-mode logo, cover or a doctor's photo): shows it, uploads a new one, removes it. */
export function ImageSlot({
  kind,
  url,
  upload,
  remove,
  extra = {},
}: {
  kind: Kind;
  url: string | null;
  upload: (fd: FormData) => Promise<FormState>;
  remove: (fd: FormData) => Promise<FormState>;
  /** Extra form values sent with every upload and removal (e.g. the doctor's id). */
  extra?: Record<string, string>;
}) {
  const t = useTranslations("staff.branding.images");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const [saved, setSaved] = useState(false);
  const isLogo = kind === "logo" || kind === "logo_dark";
  const isPhoto = kind === "doctor";
  const withExtra = (fd: FormData) => {
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    return fd;
  };

  const run = (fd: FormData, fn: (fd: FormData) => Promise<FormState>) =>
    start(async () => {
      setError(undefined);
      setSaved(false);
      const result = await fn(fd);
      if (result?.error) setError(result.error);
      else if (fn === upload) setSaved(true);
    });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("file", await downsizeImage(file, isLogo || isPhoto ? 1200 : 2400, isLogo), file.name);
    if (input.current) input.current.value = "";
    run(withExtra(fd), upload);
  };

  return (
    <div className="flex flex-col gap-3" data-testid={`image-${kind}`}>
      <div className="flex flex-col gap-1">
        <h3 className="font-medium">{t(kind)}</h3>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {t(`${kind}Hint`)}
        </p>
      </div>
      <div
        className={cn(
          "flex items-center justify-center overflow-hidden rounded-lg border",
          isLogo ? "h-28 p-3" : isPhoto ? "size-32 rounded-full" : "aspect-[16/9] w-full",
          kind === "logo_dark" ? "bg-[#0b1120]" : "bg-muted",
        )}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
          <img src={url} alt={t(kind)} className={isLogo ? "max-h-full max-w-full object-contain" : "size-full object-cover"} data-testid={`image-${kind}-preview`} />
        ) : (
          <p className={cn("text-sm", kind === "logo_dark" ? "text-slate-300" : "text-muted-foreground")}>{t("none")}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          id={`${id}-file`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="peer sr-only"
          aria-describedby={`${id}-hint`}
          onChange={(e) => onFile(e.target.files?.[0])}
          disabled={pending}
          data-testid={`image-${kind}-input`}
        />
        <Button asChild variant="outline" aria-disabled={pending}>
          <label htmlFor={`${id}-file`} className="cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
            {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {pending ? t("uploading") : url ? t("replace") : t("choose")}
          </label>
        </Button>
        {url ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              const fd = new FormData();
              fd.set("kind", kind);
              run(withExtra(fd), remove);
            }}
          >
            {t("remove")}
          </Button>
        ) : null}
      </div>
      <FormError error={error} />
      {saved && !pending ? (
        <p role="status" className="text-sm text-link">
          {t("saved")}
        </p>
      ) : null}
    </div>
  );
}

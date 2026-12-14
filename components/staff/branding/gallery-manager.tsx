"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downsizeImage } from "@/lib/client-resize";
import type { ErrorKey, FormState } from "@/lib/form-state";

type Photo = { id: string; url: string; width: number; height: number; captionAr: string | null; captionEn: string | null };
type Actions = {
  add: (fd: FormData) => Promise<FormState>;
  update: (fd: FormData) => Promise<FormState>;
  remove: (fd: FormData) => Promise<FormState>;
  move: (fd: FormData) => Promise<FormState>;
};

function CaptionInputs({ prefix, ar, en }: { prefix: string; ar?: string | null; en?: string | null }) {
  const t = useTranslations("staff.branding.gallery");
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id={`${prefix}-captionAr`} label={t("captionAr")}>
        <Input id={`${prefix}-captionAr`} name="captionAr" dir="rtl" defaultValue={ar ?? ""} maxLength={120} />
      </Field>
      <Field id={`${prefix}-captionEn`} label={t("captionEn")}>
        <Input id={`${prefix}-captionEn`} name="captionEn" dir="ltr" className="text-start" defaultValue={en ?? ""} maxLength={120} />
      </Field>
    </div>
  );
}

function PhotoItem({ photo, index, count, actions }: { photo: Photo; index: number; count: number; actions: Actions }) {
  const t = useTranslations("staff.branding.gallery");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const [saved, setSaved] = useState(false);
  const label = t("photo", { n: index + 1 });

  const run = (fd: FormData, fn: (fd: FormData) => Promise<FormState>, onOk?: () => void) =>
    start(async () => {
      setError(undefined);
      setSaved(false);
      fd.set("imageId", photo.id);
      const result = await fn(fd);
      if (result?.error) setError(result.error);
      else onOk?.();
    });
  const simple = (extra: Record<string, string>, fn: (fd: FormData) => Promise<FormState>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    run(fd, fn);
  };
  const onSave = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    run(new FormData(e.currentTarget), actions.update, () => setSaved(true));
  };

  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-card p-3" data-testid="gallery-item">
      {/* eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage */}
      <img src={photo.url} alt={label} width={photo.width} height={photo.height} className="aspect-[4/3] w-full rounded-md bg-muted object-cover" loading="lazy" />
      <form onSubmit={onSave} className="flex flex-col gap-3" aria-label={label}>
        <CaptionInputs prefix={`photo-${photo.id}`} ar={photo.captionAr} en={photo.captionEn} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="outline" disabled={pending}>
            {t("saveCaptions")}
          </Button>
          <Button type="button" variant="ghost" size="icon" disabled={pending || index === 0} onClick={() => simple({ direction: "up" }, actions.move)} aria-label={`${t("moveUp")}: ${label}`}>
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={pending || index === count - 1}
            onClick={() => simple({ direction: "down" }, actions.move)}
            aria-label={`${t("moveDown")}: ${label}`}
          >
            <ArrowDown aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="ms-auto text-destructive"
            disabled={pending}
            onClick={() => {
              if (window.confirm(t("confirmRemove"))) simple({}, actions.remove);
            }}
          >
            <Trash2 aria-hidden />
            {t("remove")}
          </Button>
        </div>
      </form>
      <FormError error={error} />
      {saved && !pending ? (
        <p role="status" className="text-sm text-link">
          {t("saved")}
        </p>
      ) : null}
    </li>
  );
}

function AddPhoto({ add }: { add: Actions["add"] }) {
  const t = useTranslations("staff.branding.gallery");
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      setState(undefined);
      const file = fd.get("file");
      if (file instanceof File && file.size > 0) fd.set("file", await downsizeImage(file, 2400), file.name);
      const result = await add(fd);
      setState(result);
      if (result?.ok) form.current?.reset();
    });
  };
  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-4 rounded-lg border border-dashed p-4" noValidate data-testid="gallery-add">
      <h3 className="font-medium">{t("addTitle")}</h3>
      <Field id="gallery-file" label={t("file")}>
        <input
          id="gallery-file"
          name="file"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
          className="min-h-11 text-sm file:me-3 file:min-h-11 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:text-sm"
        />
      </Field>
      <CaptionInputs prefix="new" />
      <FormError error={state?.error} />
      {state?.ok ? (
        <p role="status" className="text-sm text-link">
          {t("added")}
        </p>
      ) : null}
      <SubmitButton pending={pending}>{t("add")}</SubmitButton>
    </form>
  );
}

/** The website's photo gallery: add (up to `max`), caption, reorder and remove photos. */
export function GalleryManager({ photos, max, actions }: { photos: Photo[]; max: number; actions: Actions }) {
  const t = useTranslations("staff.branding.gallery");
  return (
    <div className="flex flex-col gap-4">
      {photos.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <ol className="grid gap-4 sm:grid-cols-2">
          {photos.map((photo, index) => (
            <PhotoItem key={photo.id} photo={photo} index={index} count={photos.length} actions={actions} />
          ))}
        </ol>
      )}
      {photos.length < max ? <AddPhoto add={actions.add} /> : <p className="text-sm text-muted-foreground">{t("full")}</p>}
    </div>
  );
}

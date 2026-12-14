"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND_PRESETS, SECONDARY_PRESETS, deriveClinicPalette, normalizeHex } from "@/lib/brand-colors";
import type { FormState } from "@/lib/form-state";

const DEFAULTS = { brandPrimary: "#0F766E", brandSecondary: "#1E293B" } as const;

function ColorField({
  name,
  value,
  onChange,
  presets,
  invalid,
}: {
  name: "brandPrimary" | "brandSecondary";
  value: string;
  onChange: (v: string) => void;
  presets: readonly string[];
  invalid: boolean;
}) {
  const t = useTranslations("staff.branding.colors");
  const hex = normalizeHex(value);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{t(name)}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          aria-label={t("picker")}
          value={(hex ?? DEFAULTS[name]).toLowerCase()}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-11 shrink-0 cursor-pointer rounded-md border border-input bg-card p-1"
        />
        <Label htmlFor={name} className="sr-only">
          {t(name)}
        </Label>
        <Input
          id={name}
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          dir="ltr"
          placeholder={DEFAULTS[name]}
          className="w-36 text-start font-mono"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          aria-describedby={`${name}-hint`}
        />
        {value ? (
          <button type="button" onClick={() => onChange("")} className="min-h-11 px-2 text-sm text-link underline-offset-4 hover:underline">
            {t("useDefault")}
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            aria-label={t("preset", { color: p })}
            aria-pressed={hex === p}
            className="size-11 rounded-full border-2 border-card shadow-[0_0_0_1px_var(--border)] aria-pressed:shadow-[0_0_0_2px_var(--ring)]"
            style={{ backgroundColor: p }}
          />
        ))}
      </div>
      <p id={`${name}-hint`} className="text-sm text-muted-foreground">
        {t(`${name}Hint`)}
      </p>
    </fieldset>
  );
}

/** The clinic's two colours, with a live preview of how they will read on the website. */
export function BrandColorsForm({
  initial,
  action,
}: {
  initial: { brandPrimary: string | null; brandSecondary: string | null; showNameWithLogo: boolean };
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("staff.branding.colors");
  const { state, pending, onSubmit } = useServerForm(action);
  const [primary, setPrimary] = useState(initial.brandPrimary ?? "");
  const [secondary, setSecondary] = useState(initial.brandSecondary ?? "");
  const palette = deriveClinicPalette(normalizeHex(primary) ?? DEFAULTS.brandPrimary, normalizeHex(secondary) ?? DEFAULTS.brandSecondary).light;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate data-testid="branding-colors">
      <ColorField name="brandPrimary" value={primary} onChange={setPrimary} presets={BRAND_PRESETS} invalid={state?.field === "brandPrimary"} />
      <ColorField name="brandSecondary" value={secondary} onChange={setSecondary} presets={SECONDARY_PRESETS} invalid={state?.field === "brandSecondary"} />
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="showNameWithLogo" defaultChecked={initial.showNameWithLogo} className="size-5 accent-[var(--accent)]" />
        <span>{t("showNameWithLogo")}</span>
      </label>
      <div className="flex flex-col gap-3 rounded-lg border bg-background p-4" aria-label={t("preview")} role="group">
        <p className="text-sm text-muted-foreground">{t("preview")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-11 items-center rounded-md px-4 text-sm font-medium" style={{ backgroundColor: palette.accent, color: palette.accentForeground }}>
            {t("previewButton")}
          </span>
          <span className="inline-flex h-11 items-center rounded-md px-4 text-sm font-medium" style={{ backgroundColor: palette.primary, color: palette.primaryForeground }}>
            {t("previewSecondary")}
          </span>
          <span className="text-sm underline underline-offset-4" style={{ color: palette.link }}>
            {t("previewLink")}
          </span>
        </div>
      </div>
      <FormError error={state?.error} />
      {state?.ok ? (
        <p role="status" className="text-sm text-link">
          {t("saved")}
        </p>
      ) : null}
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}

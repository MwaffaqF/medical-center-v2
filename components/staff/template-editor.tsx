"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { DEFAULT_TEMPLATES, TEMPLATE_MAX_LENGTH, renderTemplate, type Placeholder, type TemplateKey } from "@/lib/message-templates";

type Samples = Record<"ar" | "en", Partial<Record<Placeholder, string>>>;

/** One WhatsApp template: Arabic and English text side by side with a live preview of each. */
export function TemplateEditor({
  templateKey,
  bodyAr,
  bodyEn,
  isDefault,
  samples,
  save,
  reset,
}: {
  templateKey: TemplateKey;
  bodyAr: string;
  bodyEn: string;
  isDefault: boolean;
  samples: Samples;
  save: (fd: FormData) => Promise<FormState>;
  reset: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("staff.messages");
  const { state, pending, onSubmit } = useServerForm(save);
  const [text, setText] = useState({ ar: bodyAr, en: bodyEn });
  const [resetting, startReset] = useTransition();
  const [resetError, setResetError] = useState<ErrorKey>();

  const onReset = () => {
    if (!window.confirm(t("confirmReset"))) return;
    startReset(async () => {
      const fd = new FormData();
      fd.set("key", templateKey);
      const result = await reset(fd);
      setResetError(result?.error);
      if (!result?.error) setText({ ar: DEFAULT_TEMPLATES[templateKey].ar, en: DEFAULT_TEMPLATES[templateKey].en });
    });
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate data-testid={`template-${templateKey}`}>
      <input type="hidden" name="key" value={templateKey} />
      <div className="grid gap-4 lg:grid-cols-2">
        {(["ar", "en"] as const).map((lang) => {
          const field = lang === "ar" ? "bodyAr" : "bodyEn";
          const id = `template-${templateKey}-${lang}`;
          return (
            <div key={lang} className="flex flex-col gap-2">
              <Label htmlFor={id}>{t(field)}</Label>
              <Textarea
                id={id}
                name={field}
                dir={lang === "ar" ? "rtl" : "ltr"}
                lang={lang}
                rows={5}
                maxLength={TEMPLATE_MAX_LENGTH}
                value={text[lang]}
                onChange={(e) => setText((v) => ({ ...v, [lang]: e.target.value }))}
                aria-invalid={state?.field === field || undefined}
              />
              <div className="flex flex-col gap-1 rounded-lg bg-muted p-3" aria-live="polite">
                <span className="text-xs text-muted-foreground">{t("preview")}</span>
                <p dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} className="text-sm break-words whitespace-pre-line" data-testid={`${id}-preview`}>
                  {renderTemplate(text[lang], samples[lang])}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <FormError error={state?.error ?? resetError} />
      {state?.ok ? (
        <p role="status" className="text-sm text-link">
          {t("saved")}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="sm:w-48">
          <SubmitButton pending={pending}>{t("save")}</SubmitButton>
        </div>
        {!isDefault ? (
          <Button type="button" variant="ghost" onClick={onReset} disabled={resetting}>
            {t("reset")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

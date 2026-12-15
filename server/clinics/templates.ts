import "server-only";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS, TEMPLATE_MAX_LENGTH, unknownPlaceholders, type TemplateKey } from "@/lib/message-templates";
import { audit } from "@/server/audit/audit";
import { ContentError, changes, type Raw } from "@/server/clinics/content-fields";
import { assertManager } from "@/server/clinics/staff";
import { scopedDb } from "@/server/db/client";

/** A clinic's WhatsApp message wording (dashboard → WhatsApp messages). Managers edit; the clinic comes from the guard. */

export type ClinicTemplate = { key: TemplateKey; bodyAr: string; bodyEn: string; isDefault: boolean };

/** The defaults, for a clinic that was just created (call inside or right after its creation). */
export function defaultTemplateRows() {
  return TEMPLATE_KEYS.map((key) => ({ key, bodyAr: DEFAULT_TEMPLATES[key].ar, bodyEn: DEFAULT_TEMPLATES[key].en }));
}

/** All five templates, in a fixed order; any missing one reads as v1's default. */
export async function listTemplates(clinicId: string): Promise<ClinicTemplate[]> {
  const rows = await scopedDb(clinicId).messageTemplate.findMany({ select: { key: true, bodyAr: true, bodyEn: true } });
  return TEMPLATE_KEYS.map((key) => {
    const row = rows.find((r) => r.key === key);
    const bodyAr = row?.bodyAr ?? DEFAULT_TEMPLATES[key].ar;
    const bodyEn = row?.bodyEn ?? DEFAULT_TEMPLATES[key].en;
    return { key, bodyAr, bodyEn, isDefault: bodyAr === DEFAULT_TEMPLATES[key].ar && bodyEn === DEFAULT_TEMPLATES[key].en };
  });
}

function body(raw: Raw, field: "bodyAr" | "bodyEn"): string {
  const value = (raw[field] ?? "").replace(/\r\n?/g, "\n").trim();
  if (!value) throw new ContentError("template_empty", field);
  if (value.length > TEMPLATE_MAX_LENGTH) throw new ContentError("text_too_long", field);
  if (unknownPlaceholders(value).length > 0) throw new ContentError("placeholder_unknown", field);
  return value;
}

async function write(actorId: string, clinicId: string, key: TemplateKey, next: { bodyAr: string; bodyEn: string }, action: string, ip: string | null) {
  const current = (await listTemplates(clinicId)).find((t) => t.key === key)!;
  const diff = changes({ bodyAr: current.bodyAr, bodyEn: current.bodyEn }, next);
  if (!diff.changed) return;
  await scopedDb(clinicId).messageTemplate.upsert({ where: { clinicId_key: { clinicId, key } }, create: { key, ...next }, update: next });
  await audit({ actorId, clinicId, action, targetType: "MessageTemplate", targetId: key, before: diff.before, after: diff.after, ip });
}

export async function saveTemplate(actorId: string, clinicId: string, key: string, raw: Raw, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  if (!(TEMPLATE_KEYS as readonly string[]).includes(key)) throw new ContentError("not_found");
  await write(actorId, clinicId, key as TemplateKey, { bodyAr: body(raw, "bodyAr"), bodyEn: body(raw, "bodyEn") }, "template.updated", ip);
}

/** Puts back v1's wording for one template. */
export async function resetTemplate(actorId: string, clinicId: string, key: string, ip: string | null): Promise<void> {
  await assertManager(actorId, clinicId);
  if (!(TEMPLATE_KEYS as readonly string[]).includes(key)) throw new ContentError("not_found");
  const k = key as TemplateKey;
  await write(actorId, clinicId, k, { bodyAr: DEFAULT_TEMPLATES[k].ar, bodyEn: DEFAULT_TEMPLATES[k].en }, "template.reset", ip);
}

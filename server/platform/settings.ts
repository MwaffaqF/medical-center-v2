import "server-only";
import { cache } from "react";
import { audit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { normalizePhone } from "@/lib/phone";

const ROW_ID = "platform";

/** Used until the owner chooses the platform's name (design §16, Q3). Change them in the console. */
export const DEFAULT_PLATFORM_SETTINGS = { nameAr: "منصة العيادات", nameEn: "Clinic Platform", whatsappNumber: null } as const;

export type PlatformSettings = { nameAr: string; nameEn: string; whatsappNumber: string | null };

/** The platform's name and contact number: the one place they are read from. */
export const getPlatformSettings = cache(async (): Promise<PlatformSettings> => {
  const row = await unscopedDb.platformSetting.findUnique({ where: { id: ROW_ID } });
  return row ? { nameAr: row.nameAr, nameEn: row.nameEn, whatsappNumber: row.whatsappNumber } : { ...DEFAULT_PLATFORM_SETTINGS };
});

export class PlatformSettingsError extends Error {
  constructor(readonly code: "name_required" | "phone_invalid") {
    super(code);
    this.name = "PlatformSettingsError";
  }
}

/** Saves the platform settings (super admin only: the caller checks the role) and audits the change. */
export async function updatePlatformSettings(
  actorId: string,
  input: { nameAr: string; nameEn: string; whatsappNumber: string },
  ip: string | null,
): Promise<PlatformSettings> {
  const nameAr = input.nameAr.trim();
  const nameEn = input.nameEn.trim();
  if (!nameAr || !nameEn || nameAr.length > 80 || nameEn.length > 80) throw new PlatformSettingsError("name_required");
  let whatsappNumber: string | null = null;
  if (input.whatsappNumber.trim()) {
    whatsappNumber = normalizePhone(input.whatsappNumber);
    if (!whatsappNumber) throw new PlatformSettingsError("phone_invalid");
  }
  const before = await getPlatformSettings();
  const after = { nameAr, nameEn, whatsappNumber };
  await unscopedDb.platformSetting.upsert({ where: { id: ROW_ID }, create: { id: ROW_ID, ...after }, update: after });
  await audit({ actorId, action: "platform.settings_updated", targetType: "PlatformSetting", targetId: ROW_ID, before, after, ip });
  return after;
}

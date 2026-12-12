"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form-state";
import { requirePlatformRole } from "@/server/auth/guards";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";
import { updatePlatformSettings } from "@/server/platform/settings";

const settingsSchema = z.object({
  nameAr: z.string().max(200),
  nameEn: z.string().max(200),
  whatsappNumber: z.string().max(40),
});

export async function savePlatformSettingsAction(formData: FormData): Promise<FormState> {
  const admin = await requirePlatformRole("admin");
  const parsed = settingsSchema.safeParse({
    nameAr: formData.get("nameAr") ?? "",
    nameEn: formData.get("nameEn") ?? "",
    whatsappNumber: formData.get("whatsappNumber") ?? "",
  });
  if (!parsed.success) return { error: "invalid_input" };
  try {
    await updatePlatformSettings(admin.id, parsed.data, await requestClientIp());
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  refresh();
  return { ok: true };
}

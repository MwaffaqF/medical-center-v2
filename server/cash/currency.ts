import "server-only";
import type { MoneyCurrency } from "@/lib/money";
import { scopedDb } from "@/server/db/client";

/** The clinic's currency, for showing and parsing amounts. */
export async function clinicCurrency(clinicId: string, code: string): Promise<MoneyCurrency> {
  const row = await scopedDb(clinicId).currency.findFirst({ where: { code }, select: { code: true, decimals: true, symbolAr: true, symbolEn: true } });
  return row ?? { code, decimals: 0, symbolAr: code, symbolEn: code };
}

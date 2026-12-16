"use server";

import { refresh } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { parseMoney } from "@/lib/money";
import { requireClinicAccess } from "@/server/auth/guards";
import { clinicCurrency } from "@/server/cash/currency";
import { closeCashDay, recordPayment, reopenCashDay, voidPayment } from "@/server/cash/payments";
import { errorKeyFor } from "@/server/lib/error-keys";
import { requestClientIp } from "@/server/lib/request-ip";

/** Cash actions (Plan 6). The clinic always comes from the session. */

const text = (fd: FormData, key: string, max: number) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.slice(0, max) : "";
};

type Access = Awaited<ReturnType<typeof requireClinicAccess>>;
type Ctx = Pick<Access, "user" | "clinic" | "member"> & { ip: string | null };

async function run(roles: ("manager" | "receptionist")[], fn: (ctx: Ctx) => Promise<FormState | void>): Promise<FormState> {
  const { user, clinic, member } = await requireClinicAccess({ roles });
  let result: FormState | void;
  try {
    result = await fn({ user, clinic, member, ip: await requestClientIp() });
  } catch (error) {
    return { error: errorKeyFor(error) };
  }
  if (result?.error) return result;
  refresh();
  return { ok: true };
}

const viewerOf = (ctx: Ctx) => ({ userId: ctx.user.id, role: ctx.member.role === "manager" ? ("manager" as const) : ("receptionist" as const) });

export async function recordPaymentAction(fd: FormData): Promise<FormState> {
  return run(["manager", "receptionist"], async (ctx) => {
    const currency = await clinicCurrency(ctx.clinic.id, ctx.clinic.currencyCode);
    const amount = parseMoney(text(fd, "amount", 40), currency.decimals);
    if (amount === null || amount === "invalid" || amount <= 0) return { error: "amount_invalid", field: "amount" };
    await recordPayment(ctx.user.id, ctx.clinic.id, text(fd, "id", 64), { amount, note: text(fd, "note", 400) }, { timeZone: ctx.clinic.timeZone, ip: ctx.ip });
  });
}

export async function voidPaymentAction(fd: FormData): Promise<FormState> {
  return run(["manager", "receptionist"], (ctx) => voidPayment(viewerOf(ctx), ctx.clinic.id, text(fd, "id", 64), text(fd, "reason", 400), { ip: ctx.ip }));
}

export async function closeCashDayAction(fd: FormData): Promise<FormState> {
  return run(["manager"], async (ctx) => {
    await closeCashDay(ctx.user.id, ctx.clinic.id, text(fd, "date", 10), { timeZone: ctx.clinic.timeZone, ip: ctx.ip });
  });
}

export async function reopenCashDayAction(fd: FormData): Promise<FormState> {
  return run(["manager"], (ctx) => reopenCashDay(ctx.user.id, ctx.clinic.id, text(fd, "date", 10), { ip: ctx.ip }));
}

import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { unscopedDb } from "@/server/db/client";
import { env } from "@/server/env";
import { hashClientIp } from "@/server/lib/client-ip";

export type AuditEntry = {
  actorId: string | null;
  clinicId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  isSupportAction?: boolean;
};

/** Writes one AuditLog row. The raw IP is never stored, only SHA-256(ip + AUDIT_SALT). */
export async function audit(entry: AuditEntry): Promise<void> {
  await unscopedDb.auditLog.create({
    data: {
      actorId: entry.actorId,
      clinicId: entry.clinicId ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      before: entry.before === undefined ? undefined : (entry.before as Prisma.InputJsonValue),
      after: entry.after === undefined ? undefined : (entry.after as Prisma.InputJsonValue),
      ipHash: entry.ip ? hashClientIp(entry.ip, env.AUDIT_SALT) : null,
      isSupportAction: entry.isSupportAction ?? false,
    },
  });
}

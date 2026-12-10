import "server-only";
import { audit } from "@/server/audit/audit";
import { unscopedDb } from "@/server/db/client";
import { releaseRateLimit, takeRateLimit } from "@/server/lib/rate-limit";
import { AuthError } from "./errors";
import { hashPassword, isStrongEnough, verifyPassword } from "./password";

/**
 * Changes a user's password after checking the current one, clears `mustChangePassword`, and signs
 * out every other session of the user (both sections). `currentSessionId` keeps the session making
 * the change. Throws AuthError("same_password") if the new password equals the current one: keeping
 * it would clear a forced change while keeping a temporary password someone else knows.
 */
export async function changePassword(input: {
  userId: string;
  current: string;
  next: string;
  currentSessionId: string;
  ip: string | null;
}): Promise<void> {
  // A borrowed signed-in browser must not be able to guess the current password without limit.
  const limitKey = `password:${input.userId}`;
  if (!(await takeRateLimit(limitKey, 5, 15 * 60))) throw new AuthError("rate_limited");
  const user = await unscopedDb.user.findUnique({ where: { id: input.userId } });
  if (!user || !user.isActive || !(await verifyPassword(user.passwordHash, input.current))) {
    throw new AuthError("invalid_credentials");
  }
  await releaseRateLimit(limitKey);
  if (!isStrongEnough(input.next)) throw new AuthError("weak_password");
  if (input.next === input.current) throw new AuthError("same_password");

  const passwordHash = await hashPassword(input.next);
  await unscopedDb.$transaction([
    unscopedDb.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } }),
    unscopedDb.session.deleteMany({ where: { userId: user.id, id: { not: input.currentSessionId } } }),
  ]);
  await audit({ actorId: user.id, action: "auth.password_changed", targetType: "User", targetId: user.id, ip: input.ip });
}

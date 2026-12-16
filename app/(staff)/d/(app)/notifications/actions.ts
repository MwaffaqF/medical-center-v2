"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { requireClinicAccess } from "@/server/auth/guards";
import { markAllSeen, unreadSummary } from "@/server/notifications/feed";
import { PushInputError, hasSubscription, removeSubscription, saveSubscription, vapidKeys } from "@/server/notifications/push";

/** Notifications (Plan 5, Slice 5). The clinic and member come from the session. */

const staff = () => requireClinicAccess({ roles: ["manager", "receptionist"] });

/** The bell's poll, every 20 seconds while the dashboard is open. */
export async function unreadAction(): Promise<{ count: number; latest: number | null }> {
  const { clinic, member } = await staff();
  return unreadSummary(clinic.id, member.id);
}

export async function markAllSeenAction(): Promise<void> {
  const { clinic, member } = await staff();
  await markAllSeen(clinic.id, member.id);
  refresh();
}

/** The public key a browser subscribes with. */
export async function pushKeyAction(): Promise<string> {
  await staff();
  return (await vapidKeys()).publicKey;
}

export async function subscribePushAction(subscription: unknown): Promise<FormState> {
  const { clinic, member } = await staff();
  try {
    await saveSubscription(clinic.id, member.id, subscription, (await headers()).get("user-agent"));
  } catch (error) {
    if (error instanceof PushInputError) return { error: "invalid_input" };
    throw error;
  }
  return { ok: true };
}

export async function unsubscribePushAction(endpoint: string): Promise<void> {
  const { clinic, member } = await staff();
  if (typeof endpoint === "string") await removeSubscription(clinic.id, member.id, endpoint);
}

export async function pushStatusAction(endpoint: string): Promise<boolean> {
  const { clinic, member } = await staff();
  return typeof endpoint === "string" && hasSubscription(clinic.id, member.id, endpoint);
}

import type messages from "@/messages/en.json";

/** A key under `errors` in messages/*.json. */
export type ErrorKey = keyof (typeof messages)["errors"];

/** What a form's server action returns when it does not redirect. */
/** `field` names the input that caused `error`, when there is one. */
export type FormState = { error?: ErrorKey; field?: string; ok?: boolean } | undefined;

/** A new or added account, shown once. `tempPassword` is null when an existing account was added. */
export type AccessResult = { error: ErrorKey } | { ok: true; email: string; tempPassword: string | null; clinicId?: string };

/** A password reset: the new temporary password, shown once. */
export type ResetResult = { error: ErrorKey } | { ok: true; tempPassword: string };

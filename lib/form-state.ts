import type messages from "@/messages/en.json";

/** A key under `errors` in messages/*.json. */
export type ErrorKey = keyof (typeof messages)["errors"];

/** What a form's server action returns when it does not redirect. */
export type FormState = { error?: ErrorKey; ok?: boolean } | undefined;

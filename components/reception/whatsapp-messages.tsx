"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import type { FormState } from "@/lib/form-state";

type Message = { key: "confirmation" | "reminder" | "rescheduled" | "cancelled"; text: string; url: string };

/**
 * One button per template. Each opens WhatsApp (wa.me) in a new tab with the text filled in, and
 * records the message in the appointment's history.
 */
export function WhatsAppMessages({ id, messages, action }: { id: string; messages: Message[]; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("reception.template");
  const [, start] = useTransition();
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {messages.map((m) => (
        <li key={m.key}>
          <a
            href={m.url}
            target="_blank"
            rel="noopener noreferrer"
            title={m.text}
            data-testid={`whatsapp-${m.key}`}
            onClick={() =>
              start(async () => {
                const fd = new FormData();
                fd.set("id", id);
                fd.set("template", m.key);
                await action(fd);
              })
            }
            className="flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium hover:bg-wash"
          >
            <MessageCircle aria-hidden className="size-4 shrink-0 text-success" />
            {t(m.key)}
          </a>
        </li>
      ))}
    </ul>
  );
}

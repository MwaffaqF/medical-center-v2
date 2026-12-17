import { CircleCheck, CircleDashed } from "lucide-react";

export type GoLiveItem = { key: string; ok: boolean; title: string; hint: string };

/** One checklist: a tick or an open circle per line, with what to do next for the open ones. */
export function GoLiveList({ items, doneLabel, todoLabel }: { items: GoLiveItem[]; doneLabel: string; todoLabel: string }) {
  return (
    <ul className="flex flex-col divide-y">
      {items.map((item) => (
        <li key={item.key} data-testid={`check-${item.key}`} data-ok={item.ok ? "1" : "0"} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          {item.ok ? (
            <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
          ) : (
            <CircleDashed aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
          )}
          <div className="flex flex-col gap-1">
            <p className="font-medium">
              <span className="sr-only">{item.ok ? doneLabel : todoLabel}: </span>
              {item.title}
            </p>
            {!item.ok ? <p className="text-sm text-muted-foreground">{item.hint}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

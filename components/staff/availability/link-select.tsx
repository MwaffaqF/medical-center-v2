"use client";

import { useRouter } from "next/navigation";
import { NativeSelect } from "@/components/ui/native-select";

/** A dropdown whose options are addresses: choosing one opens it (planner doctor and booking type). */
export function LinkSelect({ label, value, options, testId }: { label: string; value: string; options: { id: string; name: string; href: string }[]; testId: string }) {
  const router = useRouter();
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <NativeSelect
        value={value}
        onChange={(e) => {
          const next = options.find((o) => o.id === e.target.value);
          if (next) router.push(next.href);
        }}
        data-testid={testId}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

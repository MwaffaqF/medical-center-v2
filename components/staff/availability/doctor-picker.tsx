"use client";

import { useRouter } from "next/navigation";
import { NativeSelect } from "@/components/ui/native-select";

/** Switches the planner to another doctor (each option carries its own address). */
export function DoctorPicker({ label, value, options }: { label: string; value: string; options: { id: string; name: string; href: string }[] }) {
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
        data-testid="planner-doctor"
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

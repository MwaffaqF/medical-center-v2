import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A plain <select> styled like the inputs (works without JavaScript). */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn("h-11 rounded-md border border-input bg-card px-2 text-sm", className)} {...props} />;
}

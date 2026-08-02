import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "flex h-9 w-full rounded-md border border-line-strong bg-surface px-3 text-sm outline-none placeholder:text-muted focus-visible:border-line-strong",
        className,
      )}
      {...props}
    />
  );
}

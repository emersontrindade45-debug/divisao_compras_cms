"use client";

import type { ComponentProps } from "react";
import { Dialog as Base } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";

export const Dialog = Base.Root;

export function DialogContent({ className, children, ...props }: ComponentProps<typeof Base.Popup>) {
  return (
    <Base.Portal>
      <Base.Backdrop className="fixed inset-0 z-50 bg-black/20 supports-backdrop-filter:backdrop-blur-xs" />
      <Base.Popup
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border bg-popover p-6 shadow-lg",
          className as string | undefined,
        )}
        {...props}
      >
        {children}
      </Base.Popup>
    </Base.Portal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-wrap justify-end gap-2", className)} {...props} />;
}

export function DialogTitle(props: ComponentProps<typeof Base.Title>) {
  return <Base.Title className="text-base font-semibold text-foreground" {...props} />;
}

export function DialogDescription(props: ComponentProps<typeof Base.Description>) {
  return <Base.Description className="text-sm text-muted-foreground" {...props} />;
}

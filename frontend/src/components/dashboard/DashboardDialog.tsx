"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export default function DashboardDialog({
  children,
  titleId,
  onDismiss,
  busy = false,
  wide = false,
}: {
  children: ReactNode;
  titleId: string;
  onDismiss: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] ${wide ? "max-w-3xl" : "max-w-md"} overflow-y-auto overscroll-contain rounded-2xl bg-zinc-950 text-white backdrop:bg-black/60`}
    >
      {children}
    </dialog>
  );
}

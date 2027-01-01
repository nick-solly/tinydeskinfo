"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { cn } from "~/lib/utils";

type ModalProps = {
  title: string;
  /** Called after Escape, ✕, a click outside, or a form with method="dialog" inside. */
  onClose: () => void;
  className?: string;
  children: ReactNode;
};

/** A window over the page. It is open while it is rendered. Covers the screen on a phone. */
export function Modal({ title, onClose, className, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    // In development, React runs this twice.
    if (ref.current && !ref.current.open) {
      opener.current = document.activeElement;
      ref.current.showModal();
    }
    return () => {
      // The browser does this too, but not when the Back button removes the window.
      if (opener.current instanceof HTMLElement) {
        opener.current.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        // The content fills the dialog, so a click on the dialog itself is outside.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className={cn(
        "m-0 h-dvh max-h-dvh w-full max-w-none overflow-hidden bg-background text-foreground backdrop:bg-black/60",
        className,
      )}
    >
      {/* Not h-full: in Safari, that has no height when the height of the dialog comes from its content. */}
      <div className="flex max-h-[inherit] min-h-full flex-col">
        {/* Above the content, because YouTube does not allow anything in front of its player. */}
        <form
          method="dialog"
          className="flex items-center justify-between gap-4 border-b px-4 py-2"
        >
          <h2 className="truncate text-lg font-bold">{title}</h2>
          <button
            aria-label="Close"
            className="rounded-full p-2 hover:bg-accent"
          >
            <X className="size-5" />
          </button>
        </form>
        {/* The space for the scrollbar is always there, so that a video does not shrink when it appears. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:[scrollbar-gutter:stable]">
          {children}
        </div>
      </div>
    </dialog>
  );
}

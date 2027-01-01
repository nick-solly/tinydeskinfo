import Link from "next/link";

import { cn } from "~/lib/utils";

export function Footer({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        "flex flex-col items-center gap-2 text-center text-sm text-foreground",
        className,
      )}
    >
      <p>
        Unofficial site, not connected to NPR. Video data comes from{" "}
        <a
          href="https://www.youtube.com/@nprmusic"
          className="underline"
          target="_blank"
        >
          NPR Music on YouTube
        </a>
        .
      </p>
      <p className="flex flex-wrap gap-x-4">
        <Link href="/about" className="underline">
          About
        </Link>
        <Link href="/privacy" className="underline">
          Privacy
        </Link>
        <a
          href="https://www.youtube.com/t/terms"
          className="underline"
          target="_blank"
        >
          YouTube Terms of Service
        </a>
      </p>
    </footer>
  );
}

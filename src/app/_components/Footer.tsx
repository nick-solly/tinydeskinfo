import Link from "next/link";

export function Footer() {
  return (
    <footer className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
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
      <p className="flex gap-4">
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

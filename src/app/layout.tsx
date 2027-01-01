import "~/styles/globals.css";

import { GeistSans } from "geist/font/sans";
import { Info } from "lucide-react";
import { type Metadata } from "next";
import Link from "next/link";

import { TRPCReactProvider } from "~/trpc/react";
import { Footer } from "~/app/_components/Footer";
import { Logo } from "~/app/_components/Logo";
import { Button } from "~/app/_components/ui/button";

export const metadata: Metadata = {
  title: { default: "Tiny Desk Info", template: "%s | Tiny Desk Info" },
  description: "Explore the NPR Tiny Desk Concerts",
  icons: [{ rel: "icon", url: "/favicon.ico" }],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable}`}>
      <body>
        <TRPCReactProvider>
          <div className="min-h-screen bg-white bg-[radial-gradient(ellipse_80%_80%_at_50%_80%,rgba(128,128,128,0.3),rgba(255,255,255,0))]">
            {/* globals.css and the filter panel in Browse.tsx also use the height of the sticky header. */}
            <header className="lg:sticky lg:top-0 lg:z-10 lg:h-16 lg:border-b lg:bg-white">
              <div className="container mx-auto flex items-center justify-between gap-4 px-4 pt-6 lg:h-full lg:pt-0">
                <h1 className="text-xl font-extrabold tracking-tight min-[360px]:text-2xl sm:text-3xl">
                  <Link href="/" className="flex items-center gap-2">
                    <Logo className="h-12 w-4 lg:h-10" />
                    tiny desk concerts
                  </Link>
                </h1>
                <Button
                  variant="outline"
                  className="w-9 shrink-0 px-0 sm:w-auto sm:px-4"
                  asChild
                >
                  <Link href="/about" title="About this site">
                    <Info />
                    <span className="sr-only sm:not-sr-only">About</span>
                  </Link>
                </Button>
              </div>
            </header>
            <div className="container mx-auto flex flex-col gap-6 px-4 py-6 lg:pt-0">
              <main>{children}</main>
              <Footer />
            </div>
          </div>
        </TRPCReactProvider>
      </body>
    </html>
  );
}

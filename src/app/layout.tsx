import "~/styles/globals.css";

import { GeistSans } from "geist/font/sans";
import { type Metadata } from "next";
import Link from "next/link";

import { TRPCReactProvider } from "~/trpc/react";
import { Footer } from "~/app/_components/Footer";
import { Logo } from "~/app/_components/Logo";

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
            <div className="container mx-auto flex flex-col gap-6 px-4 py-6">
              <h1 className="self-start text-2xl font-extrabold tracking-tight sm:text-3xl">
                <Link href="/" className="flex items-center gap-2">
                  <Logo className="h-12 w-4" />
                  tiny desk concerts
                </Link>
              </h1>
              <main>{children}</main>
              <Footer />
            </div>
          </div>
        </TRPCReactProvider>
      </body>
    </html>
  );
}

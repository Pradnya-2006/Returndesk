import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { DeskProvider } from "@/components/layout/DeskContext";
import { AppShell } from "@/components/layout/AppShell";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "ReturnDesk — RMA Operations",
  description:
    "Return Merchandise Authorization dashboard for online store support teams.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        <ToastProvider>
          <DeskProvider>
            <Suspense
              fallback={
                <div className="min-h-screen bg-slate-50 p-6 text-sm text-slate-500">
                  Loading ReturnDesk…
                </div>
              }
            >
              <AppShell>{children}</AppShell>
            </Suspense>
          </DeskProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

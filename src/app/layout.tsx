import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import "./prologue-refinement.css";
import "./design-system.css";
import "./design-dark.generated.css";
import "./design-dark.css";

// Headings only (shared rules): Poppins 600, self-hosted at build time. Exposed as a CSS variable
// so design-system.css puts it first in --ds-font-display, with Segoe UI as the fallback.
const poppins = Poppins({
  subsets: ["latin"],
  weight: "600",
  display: "swap",
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "Prologue Reporting Intelligence",
  description:
    "Executive project financial performance, forecasting, and project-health reporting for Prologue Systems.",
};

// Applies the saved theme before first paint, so dark mode doesn't flash light on load.
const themeScript = `try{if(localStorage.getItem("prologue-theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={poppins.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

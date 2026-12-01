import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./prologue-refinement.css";
import "./design-system.css";
import "./design-dark.generated.css";
import "./design-dark.css";

export const metadata: Metadata = {
  title: "Prologue Reporting Intelligence",
  description:
    "Executive project financial performance, forecasting, and project-health reporting for Prologue Systems.",
};

// Applies the saved theme before first paint, so dark mode doesn't flash light on load.
const themeScript = `try{if(localStorage.getItem("prologue-theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui";
import { APP_NAME, APP_TAGLINE } from "@/lib/domain";
import "./globals.css";

export const metadata: Metadata = { title: { default: APP_NAME, template: `%s · ${APP_NAME}` }, description: APP_TAGLINE, applicationName: APP_NAME };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1b2c74" };

// S'aplica abans de pintar perquè la pantalla no faci un llampec blanc en mode fosc
const THEME = `try{var t=localStorage.getItem("embat-tema")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ca" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head>
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
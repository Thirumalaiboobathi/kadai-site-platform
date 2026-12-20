import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterServiceWorker from "./pwa";

export const metadata: Metadata = {
  title: "Kadai Site", description: "Change your shop website by chatting.",
  appleWebApp: { capable: true, title: "Kadai Site", statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#7a1f3d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<RegisterServiceWorker /></body>
    </html>
  );
}

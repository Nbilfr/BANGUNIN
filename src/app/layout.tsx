import type { Metadata, Viewport } from "next";
import { Barlow, Bebas_Neue } from "next/font/google";
import "./globals.css";
import "@/styles/base.css";
import "@/styles/buttons.css";
import "@/styles/navbar.css";
import "@/styles/billboard.css";
import "@/styles/rails.css";
import "@/styles/cards.css";
import "@/styles/pages.css";
import "@/styles/detail.css";
import "@/styles/search.css";
import "@/styles/watch.css";
import "@/styles/legal.css";
import "@/styles/footer.css";
import "@/styles/loading.css";
import "@/styles/responsive.css";
import { MyListProvider } from "@/components/mylist/MyListProvider";
import { SITE } from "@/lib/site";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

const bebas = Bebas_Neue({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-bebas",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${SITE.name} — Nonton Film & Series`,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#141414",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${barlow.variable} ${bebas.variable}`}>
      <body>
        <MyListProvider>{children}</MyListProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "~/components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cursor Dashboard",
  description: "Cursor クラウドエージェントの進行状況とアウトプットの一覧",
  robots: { index: false, follow: false },
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="ja">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

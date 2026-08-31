import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "모의법정 — 세 개의 격리된 클로드",
  description: "판사·검사·변호인이 각자의 맥락만으로 논증하는 모의재판",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}

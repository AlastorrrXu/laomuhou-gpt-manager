import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "老母猴 GPT 管理站",
  description: "记录撕咬处罚、管理 GPT 使用资格并在线提交申请。",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

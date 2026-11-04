import type { Metadata } from "next";
import "./globals.css";
import "./advisor.css";
import "./wellness.css";
export const metadata: Metadata = { title: "ABL · 从你的日常，开始了解营养", description: "Personalized Supplement V0 中文消费者演示：确认信息，探索生活方式提示与模拟营养组合。" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }

import type { Metadata } from "next";
import { Noto_Serif_SC } from "next/font/google";
import "./globals.css";
import "./advisor.css";
import "./wellness.css";
export const metadata: Metadata = { title: "ABL · 从你的日常，开始了解营养", description: "Personalized Supplement V0 中文消费者演示：确认信息，探索生活方式提示与模拟营养组合。" };
// Display serif for headings and figures; self-hosted by next/font at build time.
const notoSerif = Noto_Serif_SC({ weight: ["500", "600"], subsets: ["latin"], display: "swap", preload: false, variable: "--font-noto-serif" });
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN" className={notoSerif.variable}><body>{children}</body></html>; }

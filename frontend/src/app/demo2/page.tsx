import { DemoApp } from "@/components/demo-app";

export const metadata = {
  title: "ABL · Demo 2.0 营养对话",
  description: "描述日常，直接记录明确信息，按需补问，查看模拟初步方案。",
};

export default function Demo2Page() { return <DemoApp initialExperience="ai"/>; }

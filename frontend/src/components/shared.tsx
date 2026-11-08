"use client";
import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import type { Health, Config, SessionView } from "@/lib/types";
import { observation } from "@/lib/display";

export function Arrow() { return <ArrowRight size={18} aria-hidden="true" />; }
export function Busy({ text = "正在保存…" }: { text?: string }) { return <span className="busy-text" role="status"><LoaderCircle size={17} className="spin" aria-hidden="true" />{text}</span>; }
export function Eyebrow({ children }: { children: React.ReactNode }) { return <div className="eyebrow"><span />{children}</div>; }
export function DataNotice({ health }: { health: Health }) {
  return <div className="data-notice"><ShieldCheck size={18} aria-hidden="true" /><p>{health.language_provider === "mock"
    ? <><strong>当前为 Mock 演示模式</strong>，仅支持下方预设示例描述，不调用外部模型。任意改写可能无法自动整理。</>
    : <><strong>AI 数据提示：</strong>为了理解和回答问题，消息、必要的已确认信息、当前方案和近期对话可能会发送给配置的 AI 服务商（{health.language_provider}）。请勿输入真实医疗报告、身份证明或其他不必要的敏感信息。</>}</p></div>;
}
export function ProfileSummary({ session, config, title = "已经了解的你" }: { session: SessionView; config: Config; title?: string }) {
  const values = session.assessment.profile.fields || {};
  const entries = config.fields.fields.filter(f => values[f.id]);
  return <section className="profile-summary"><div className="section-heading"><h3>{title}</h3><span className="small-label">本次记录</span></div>
    {entries.length ? <dl>{entries.map(field => <div key={field.id}><dt>{field.label}</dt><dd>{observation(field, values[field.id])}{values[field.id].status === "known" && !values[field.id].confirmed && <small> · 待确认</small>}</dd></div>)}</dl> : <p className="muted">从一条日常信息开始，逐步认识你。</p>}
  </section>;
}

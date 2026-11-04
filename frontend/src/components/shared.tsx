"use client";
import { ArrowRight, Leaf, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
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
export function BotanicalArt() {
  return <div className="botanical-art" aria-hidden="true"><div className="art-halo" />
    <svg viewBox="0 0 440 450" className="plant-svg"><g fill="none" stroke="#486452" strokeWidth="2"><path d="M247 397C256 279 250 181 274 60M247 320C190 255 177 226 154 165M251 251C307 220 323 189 342 151" /></g><g fill="#8da789"><path d="M268 140C219 109 229 66 278 46C307 89 296 114 268 140Z"/><path d="M260 219C208 201 207 163 221 142C265 149 275 186 260 219Z"/><path d="M254 281C278 232 313 236 333 244C315 277 287 291 254 281Z"/><path d="M193 243C153 242 130 220 126 190C167 187 190 211 193 243Z"/><path d="M153 177C119 160 123 123 144 109C173 131 174 155 153 177Z"/><path d="M308 202C307 166 326 134 354 125C363 164 341 187 308 202Z"/></g></svg>
    <div className="art-pack"><span className="pack-brand"><Leaf size={22} /> ABL</span><span className="pack-tag">DAILY, PERSONALLY.</span><div className="pack-line"/><strong>你的日常<br/>值得被了解。</strong><small>PERSONALIZED NUTRITION DEMO</small><span className="pack-bottom">从生活出发 · 为你而选</span></div>
    <div className="art-note"><Sparkles size={17}/><span>一点理解，一点适合。</span></div><span className="art-caption">模拟包装 · 非实际商品</span>
  </div>;
}

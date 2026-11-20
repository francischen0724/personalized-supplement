"use client";
import { useEffect, useState } from "react";
import { Watch } from "lucide-react";

/**
 * Demo-only entry points for the next stage: supplement label photos and wearable data.
 * Nothing is uploaded or read from a device. Label "recognition" uses sample labels;
 * the wearable card shows sample numbers and a lifestyle group that is stored in the
 * browser only and never used to pick products.
 */

type Portrait = { device: string; confirmed: boolean | null };
const DEVICES = ["Apple Watch", "WHOOP", "Oura"];

/** Lifestyle group from answers only, as a stand-in for what device data would suggest. */
function lifestyleGroup(answers: Record<string, unknown>) {
  const age = Number(answers.age), sessions = Number(answers.exercise_sessions_per_week);
  if (age >= 60) return "银发族";
  if (age && age <= 24) return "学生作息";
  if (sessions >= 4) return "规律运动型";
  if (["2", "3"].includes(String(answers.sitting)) || ["2", "3"].includes(String(answers.bedtime))) return "久坐上班族";
  return "上班族";
}

export function WearablePortrait({ sessionId, answers, disabled }: { sessionId: string; answers: Record<string, unknown>; disabled: boolean }) {
  const key = `abl-portrait-${sessionId}`;
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  const [asking, setAsking] = useState<string>();
  useEffect(() => { try { setPortrait(JSON.parse(localStorage.getItem(key) || "null")); } catch { setPortrait(null); } }, [key]);
  function save(next: Portrait | null) {
    setPortrait(next);
    try { if (next) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key); } catch { /* Demo state only. */ }
  }
  const steps = 4000 + (Number(answers.exercise_sessions_per_week) || 0) * 1500;
  const sleep = Number(answers.sleep_hours) || 7;
  return <section className="connector-card feature-card wearable" id="wearable-portrait" aria-labelledby="wearable-title">
    <span className="feature-icon" aria-hidden="true"><Watch size={22}/></span>
    <div className="feature-body">
    <h2 id="wearable-title" className="feature-title">你的生活画像</h2>
    <p className="feature-text">连接手表或指环，帮你归到更贴近的人群画像，方便之后制定推荐规则。只用于归类，不用来判断缺什么营养。</p>
    {!portrait && !asking && <div className="chat-options">{DEVICES.map(device => <button type="button" key={device} disabled={disabled} onClick={() => setAsking(device)}>{device}</button>)}</div>}
    {asking && !portrait && <div className="connector-consent">
      <p>授权后读取近 7 天的步数、睡眠和静息心率（演示数据）。只用于给你归类，不会用来推荐或判断营养状况，可以随时断开。</p>
      <div className="chat-options"><button type="button" disabled={disabled} onClick={() => { save({ device: asking, confirmed: null }); setAsking(undefined); }}>同意并连接（模拟）</button><button type="button" onClick={() => setAsking(undefined)}>取消</button></div>
    </div>}
    {portrait && <>
      <dl className="connector-metrics">
        <div><dt>日均步数</dt><dd>{steps.toLocaleString()}</dd></div>
        <div><dt>平均睡眠</dt><dd>{sleep} 小时</dd></div>
        <div><dt>静息心率</dt><dd>64 次/分</dd></div>
      </dl>
      <p className="connector-group">你的画像：<strong>{lifestyleGroup(answers)}</strong>{portrait.confirmed === true && <span className="connector-tag">已确认</span>}</p>
      {portrait.confirmed === null && <div className="chat-options"><button type="button" onClick={() => save({ ...portrait, confirmed: true })}>像我</button><button type="button" onClick={() => save({ ...portrait, confirmed: false })}>不太像</button></div>}
      <p className="connector-note">数据来自 {portrait.device}（演示数据）。<button type="button" className="text-button" onClick={() => save(null)}>断开</button></p>
    </>}
    </div>
  </section>;
}

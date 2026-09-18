"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className="surface offline-card"><h1>页面暂时没能正常显示</h1><p>你的已保存进度仍在服务端，可以重新载入。</p><button className="button primary" onClick={reset}>重新载入</button></main>; }

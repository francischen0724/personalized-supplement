export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
  get uncertain() { return this.status === 0 || this.status >= 500; }
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/backend${path}`, {
      method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "CONNECTION_FAILED", "暂时连不上服务。你的填写仍保留在当前页面，可以重试或同步进度。");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.detail?.code || `HTTP_${response.status}`;
    const messages: Record<string, string> = {
      STALE_PROFILE_VERSION: "信息已在另一处更新，已为你同步最新进度。请检查后重新提交。",
      STALE_QUESTION_INSTANCE: "这道问题已经更新，请使用当前显示的问题。",
      CONFLICT_RESOLUTION_REQUIRED: "请为每项有差异的信息选择处理方式。",
      EXTRACTION_IN_PROGRESS: "这次整理仍在进行，请稍等或查看当前进度。",
      CONFIGURATION_CHANGED: "演示配置已更新，请开始一次新的评估。历史记录仍会保留。",
      INPUT_REVIEW_REQUIRED: "请先处理当前待确认的信息或尚未解析的描述。",
      INPUT_NOT_CURRENT: "这段描述已处理，已同步当前进度。",
      ASSESSMENT_NOT_READY: "还需要补充或确认信息，暂时不能生成方案。",
      SESSION_NOT_FOUND: "没有找到这次评估，请重新开始。",
    };
    // Answer-level rules explain themselves (which saved answer conflicts, what can be skipped).
    const specific = ["ANSWER_CONTRADICTS", "CORE_REQUIRED"].includes(code) && typeof data?.detail?.message === "string" ? data.detail.message : undefined;
    const message = messages[code] || specific || (response.status === 422
      ? "请检查填写内容：需要使用有效选项，首要目标也应属于已选目标。"
      : response.status >= 500 ? "演示服务暂时不可用。请稍后重试，系统不会替你补全信息。"
      : typeof data?.detail?.message === "string" ? data.detail.message : "这次操作未完成，请同步当前进度后重试。");
    throw new ApiError(response.status, code, message);
  }
  return data as T;
}

export const newRequestId = () => crypto.randomUUID();

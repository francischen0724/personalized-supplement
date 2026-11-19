import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
import openapiTS, { astToString } from "openapi-typescript";

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const backend = resolve(frontend, "../backend");
const python = process.env.SUPPLEMENT_PYTHON || resolve(backend, process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python");
const code = `
import json
from app.main import create_app
from app.contracts import load_bundle
from app.domain.expressions import Contract
from app.domain.config import FieldRegistry, QuestionBank, ProductCatalog
class FrontendConfig(Contract):
    fields: FieldRegistry
    questions: QuestionBank
    catalog: ProductCatalog
    config_fingerprint: str
class Health(Contract):
    status: str
    stage: int
    release: str
    version: str
    demo_only: bool
    llm_enabled: bool
    language_provider: str
    model: str | None
    transcription_provider: str | None = None
    transcription_model: str | None = None
    speech_provider: str | None = None
    speech_model: str | None = None
api = create_app().openapi()
for model in [FrontendConfig, Health]:
    schema = model.model_json_schema(ref_template='#/components/schemas/{model}')
    api['components']['schemas'].update(schema.pop('$defs', {}))
    api['components']['schemas'][model.__name__] = schema
bundle = load_bundle()
labels = {'P07': '多候选与预算调整', 'P08': '无需新增补充剂', 'P04': '信息不足', 'P03': '专业确认'}
presets = []
for s in bundle.scenarios.scenarios:
    if s.id in labels:
        presets.append({'id': s.id, 'label': labels[s.id], 'stop': s.id == 'P04',
                        'updates': {k: v.value for k, v in s.checkpoints[0].profile.fields.items() if v.status == 'known' and v.confirmed}})
print(json.dumps({'openapi': api, 'demos': {'mockExamples': [{'id': f.id, 'text': f.text} for f in bundle.mocks.fixtures], 'presets': presets}}, ensure_ascii=True))
`;
const data = JSON.parse(execFileSync(python, ["-c", code], { cwd: backend, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }));
const outputs = {
  "src/lib/api-schema.d.ts": astToString(await openapiTS(data.openapi)),
  "src/lib/demo-data.json": JSON.stringify(data.demos, null, 2) + "\n",
};
for (const [path, content] of Object.entries(outputs)) {
  const full = resolve(frontend, path);
  if (process.argv.includes("--check")) {
    if (readFileSync(full, "utf8").replaceAll("\r\n", "\n") !== content.replaceAll("\r\n", "\n")) throw new Error(`Contract drift: ${path}. Run pnpm contracts.`);
  } else {
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}
console.log(process.argv.includes("--check") ? "Frontend contracts match backend." : "Generated API types and synthetic demo data.");

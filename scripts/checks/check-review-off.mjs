// 일반 실행 스위치 검사 — 시험 약속(계약 x-test-only)이 일반 실행에서 꺼졌는지(판정 표 03b B-7 · 05 A-17)
// 출처: web · admin `gate`의 `check:review-off`(web `scripts/check-review-off.mjs` 1 · 1-1 — 시험 약속 주소마다 → 404)
//   일반 실행 서버(REVIEW_MODE · DEMO_MODE · MOCK_SLOW_MS를 지운 환경)를 실제 `node src/main.ts`로 포트 0에 띄우고,
//   1. 계약에서 x-test-only 표시가 있는 연산마다 404 ROUTE_NOT_FOUND인지(없는 주소)
//   2. 표시가 없는 연산은 어느 것도 ROUTE_NOT_FOUND가 아닌지(일반 실행에서 열려 있음 — 표시를 빠뜨린 시험 약속 · 일반 실행에서 닫힌 연산을 잡는다)
//   를 본 뒤 닫는다. 하나라도 어긋나면 빨강(종료 코드 1)
//   목록은 원문처럼 계약의 x-test-only 연산에서 읽는다(scripts/lib/contract-ops.mjs — D-021 마지막 줄의 「계약이 생기면」)
//   simulator `src/rest.ts`의 시험 약속 경로와 계약이 같은지는 `apps/simulator/test/b2b.test.ts` B-7 · `test/contract.test.ts`가 본다
// 사용: `pnpm check:review-off`(루트 gate)
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

import { contractOps } from "../lib/contract-ops.mjs"

const ops = contractOps()
/** 시험 약속 — 계약 x-test-only */
const TEST_ONLY = ops.filter((o) => o.testOnly)
const OPEN = ops.filter((o) => !o.testOnly)
/** 경로 매개변수 자리 — 꼴(영문 · 숫자 · _ · -)에 맞는 아무 값 */
const concrete = (path) => "/api" + path.replace(/\{[^}]+\}/g, "x")

const appDir = fileURLToPath(new URL("../../apps/simulator/", import.meta.url))
const env = { ...process.env, PORT: "0", HOST: "127.0.0.1" }
for (const name of ["REVIEW_MODE", "DEMO_MODE", "MOCK_SLOW_MS"])
  delete env[name]

const failures = []
if (TEST_ONLY.length === 0)
  failures.push("계약에 x-test-only 연산이 없다 — 검사 대상이 없다")
const child = spawn(process.execPath, ["src/main.ts"], { cwd: appDir, env })
let out = ""
child.stderr.on("data", (b) => (out += b.toString()))
const exited = new Promise((resolve) =>
  child.on("exit", (code) => resolve(code))
)
try {
  const port = await new Promise((resolve, reject) => {
    child.stdout.on("data", (b) => {
      out += b.toString()
      const m = /"event":"listening","port":(\d+)/.exec(out)
      if (m) resolve(Number(m[1]))
    })
    void exited.then((code) =>
      reject(new Error(`listening 전에 끝남(${code}): ${out.slice(0, 500)}`))
    )
  })
  const base = `http://127.0.0.1:${port}`
  const hit = async (o) => {
    const r = await fetch(base + concrete(o.path), {
      method: o.method,
      headers: { "content-type": "application/json" },
      body:
        o.method === "GET" ? undefined : JSON.stringify({ shiftMs: 60_000 }),
    })
    const text = await r.text()
    let code
    try {
      code = JSON.parse(text).code
    } catch {
      code = undefined
    }
    return { status: r.status, code }
  }
  for (const o of TEST_ONLY) {
    const r = await hit(o)
    if (r.status !== 404 || r.code !== "ROUTE_NOT_FOUND")
      failures.push(
        `${o.key}(${o.operationId}) → ${r.status} ${r.code}(기대 404 ROUTE_NOT_FOUND) — 일반 실행에서 시험 약속이 열려 있다`
      )
  }
  for (const o of OPEN) {
    const r = await hit(o)
    if (r.code === "ROUTE_NOT_FOUND")
      failures.push(
        `${o.key}(${o.operationId}) → 404 ROUTE_NOT_FOUND — x-test-only 표시가 없는 연산이 일반 실행에서 닫혀 있다`
      )
  }
} catch (e) {
  failures.push(
    `실행 오류: ${e instanceof Error ? e.message.split("\n")[0] : e}`
  )
} finally {
  child.kill("SIGTERM")
}
const code = await exited
if (code !== 0) failures.push(`서버가 SIGTERM에 ${code}로 끝남(기대 0)`)

if (failures.length) {
  console.error(
    `일반 실행 스위치 검사 실패 ${failures.length}건\n- ${failures.join("\n- ")}`
  )
  process.exit(1)
}
console.log(
  `일반 실행 스위치 검사 통과 — 시험 약속 ${TEST_ONLY.length}개 404 ROUTE_NOT_FOUND · 나머지 연산 ${OPEN.length}개 열림(계약 x-test-only · 일반 실행 node src/main.ts · 포트 0)`
)

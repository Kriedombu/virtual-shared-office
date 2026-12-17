// 판정 표 잠금 — 계약의 버전과 판정 표(계약 · 응답 대조 검사 · 계약 대조 시험)의 해시가 contract/lock.json과 같은가(판정 표 05 A-13)
// 출처: web `scripts/check-lock.mjs`(원문 꼴 그대로 — 1-4번 · --write)
//   고정 계약 버전과 판정 표의 해시를 함께 기록하고, 다르면 게이트를 실패시킨다.
//   계약 변경 기록과 같은 커밋에서만 갱신한다 — 그래서 잠금은 contract/CHANGELOG.md의 마지막 변경 번호(CR-NN)도 적고, 기록과 잠금이 서로 다르면 실패한다
//   1. 계약 info.version = 잠금의 contractVersion
//   2. 파일마다 sha256 = 잠금 값(판정 표를 고치면 잠금도 고쳐야 한다 — 서버를 고치는 쪽이 표를 고쳐 초록을 만들지 못하게)
//   3. 자리만 둔 연산(x-planned)이 0(고정 계약은 모두 실제 연산)
//   4. contract/CHANGELOG.md의 마지막 CR 번호 = 잠금의 record
// 다름: 원문의 판정 표는 web 흐름 검사(check-flow · flow-*.mjs) — 이 레포의 판정 표는 simulator 계약 대조 시험(contract.test.ts · contract-types.test.ts)과 그 도우미 ·
//       변경 번호는 원문 UW-NN(사용자 웹) 대신 CR-NN(계약 변경 기록 — 한 레포라 낸 쪽이 하나)
// 사용: pnpm check:lock(gate에 들어 있다). 계약 변경 절차에서만: pnpm lock:update → 잠금을 다시 쓰고 계약 변경 기록과 같은 커밋에
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { contractOps } from "./lib/contract-ops.mjs"

// 경로는 레포 루트 기준 — 어디서 불러도 같은 파일을 본다
process.chdir(fileURLToPath(new URL("..", import.meta.url)))

const LOCK = "contract/lock.json"
const RECORD = "contract/CHANGELOG.md"
const FILES = [
  "contract/openapi.yaml",
  "scripts/lib/contract-check.mjs",
  "scripts/lib/contract-ops.mjs",
  "apps/simulator/test/contract.test.ts",
  "apps/simulator/test/contract-types.test.ts",
]
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex")
const version = () =>
  readFileSync("contract/openapi.yaml", "utf8").match(
    /^info:\n(?:\s{2}.*\n)*?\s{2}version:\s*(\S+)/m
  )?.[1]
const lastRecord = () =>
  [...readFileSync(RECORD, "utf8").matchAll(/^\|\s*(CR-\d+)\s*\|/gm)]
    .map((m) => m[1])
    .at(-1)

if (process.argv.includes("--write")) {
  const lock = {
    note: "판정 표 잠금(scripts/check-lock.mjs) — 손으로 고치지 않는다. 계약 변경 절차에서 pnpm lock:update 뒤 계약 변경 기록과 같은 커밋에",
    contractVersion: version(),
    record: lastRecord(),
    files: Object.fromEntries(FILES.map((f) => [f, sha(f)])),
  }
  writeFileSync(LOCK, JSON.stringify(lock, null, 2) + "\n")
  console.log(
    `잠금을 다시 썼다 — 계약 ${lock.contractVersion} · 기록 ${lock.record} · 파일 ${FILES.length}`
  )
  process.exit(0)
}

const failures = []
let lock
try {
  lock = JSON.parse(readFileSync(LOCK, "utf8"))
} catch {
  console.error(`판정 표 잠금 실패 — ${LOCK}이 없거나 깨졌다(pnpm lock:update)`)
  process.exit(1)
}
if (version() !== lock.contractVersion)
  failures.push(
    `계약 버전 ${version()} ≠ 잠금 ${lock.contractVersion} — 계약을 바꿨으면 버전 · 기록 · 잠금을 한 커밋에`
  )
for (const f of FILES) {
  if (!lock.files?.[f]) failures.push(`잠금에 ${f}가 없다`)
  else if (sha(f) !== lock.files[f])
    failures.push(
      `${f}가 잠금과 다르다 — 판정 표(또는 계약)를 바꿨다면 계약 변경 절차로(버전 · contract/CHANGELOG.md · pnpm lock:update를 한 커밋에)`
    )
}
for (const f of Object.keys(lock.files ?? {}))
  if (!FILES.includes(f)) failures.push(`잠금에 모르는 파일 ${f}`)
const planned = contractOps().filter((o) => o.planned)
if (planned.length)
  failures.push(
    `고정 계약에 자리만 둔 연산(x-planned) ${planned.length}개 — ${planned.map((o) => o.key).join(" · ")}`
  )
if (lastRecord() !== lock.record)
  failures.push(
    `${RECORD}의 마지막 변경 ${lastRecord()} ≠ 잠금 ${lock.record} — 기록과 잠금은 같은 커밋에서 바뀐다`
  )

if (failures.length) {
  console.error(
    `판정 표 잠금 실패 ${failures.length}건\n- ${failures.join("\n- ")}`
  )
  process.exit(1)
}
console.log(
  `판정 표 잠금 통과 — 계약 ${lock.contractVersion} · 기록 ${lock.record} · 파일 ${FILES.length}개 해시 같음 · 자리만 둔 연산 0`
)

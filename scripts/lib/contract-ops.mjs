// 계약 연산 목록 — contract/openapi.yaml의 paths(메서드 · 경로 · operationId · x-test-only · x-planned)
// 출처: web `scripts/lib/contract-ops.mjs`(연산 목록 · x-planned 표시 · key · re 꼴)
// 다름: 원문은 줄 단위로 읽고 어드민 레포 몫을 가른다 — 이 계약은 한 레포 · 한 서버라 js-yaml로 읽고 operationId · 시험 약속(x-test-only)을 함께 낸다
// 쓰는 곳: scripts/check-lock.mjs(자리만 둔 연산 0) · scripts/checks/check-review-off.mjs(시험 약속 404 · 판정 표 05 A-17) ·
//          apps/simulator `test/contract.test.ts`(모든 연산을 한 번 이상 대조했는지) · `test/contract-types.test.ts`(contractDoc — enum)
import { readFileSync } from "node:fs"

import yaml from "js-yaml"

const CONTRACT = new URL("../../contract/openapi.yaml", import.meta.url)
const METHODS = ["get", "post", "put", "patch", "delete"]

/** 계약 문서 전체(js-yaml로 읽음 — 줄 꼴 · 서식에 기대지 않는다) */
export function contractDoc(file = CONTRACT) {
  return yaml.load(readFileSync(file, "utf8"))
}

export function contractOps(file = CONTRACT) {
  const doc = contractDoc(file)
  const ops = []
  for (const [path, item] of Object.entries(doc.paths ?? {}))
    for (const method of METHODS) {
      const op = item?.[method]
      if (!op) continue
      ops.push({
        method: method.toUpperCase(),
        path,
        operationId: op.operationId,
        testOnly: op["x-test-only"] === true,
        planned: op["x-planned"] === true,
        key: `${method.toUpperCase()} /api${path}`,
        re: new RegExp("^/api" + path.replace(/\{[^}]+\}/g, "[^/]+") + "$"),
      })
    }
  return ops
}

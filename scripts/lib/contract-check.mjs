// 응답 ↔ 계약 대조 — 받은 응답이 계약의 그 연산이 적은 응답인지 본다(판정 표 05 A-2 · A-16)
//   ① 상태 코드가 그 연산의 responses에 있다(또는 머리 설명의 공통 응답) ② 본문 형식(application/json · application/problem+json · 본문 없음)이 같다
//   ③ 본문이 그 응답의 스키마에 맞는다(JSON Schema 2020-12 — OpenAPI 3.1 · ajv) — 형식(date-time …)까지 · 계약에 없는 칸은 additionalProperties로 막는다
// 출처: web `scripts/lib/contract-check.mjs`(원문 꼴 그대로 — ajv 2020 · ajv-formats · js-yaml · 공통 응답 commonOf)
// 다름: 원문의 공통 응답은 정지된 거래처(Suspended) 하나 — 이 계약은 DEMO_LOCKED(x-demo-locked 연산) · IDEMPOTENCY_KEY_REUSED(Idempotency-Key 연산) · INTERNAL(모든 연산)
//       공통 응답을 연산의 응답보다 먼저 본다(403 DEMO_LOCKED가 연산의 403 Forbidden 스키마에 걸리지 않게 — 코드가 맞을 때만 공통 응답)
//       경로 없는 스키마(MQTT 명령 접수 — A-14)를 이름으로 대조하는 schemaChecker를 더했다 [추가]
// 쓰는 곳: apps/simulator `test/contract.test.ts`(연산마다 성공 · 오류 응답 · MQTT 접수 응답)
import { readFileSync } from "node:fs"

import Ajv2020 from "ajv/dist/2020.js"
import addFormats from "ajv-formats"
import yaml from "js-yaml"

const CONTRACT = new URL("../../contract/openapi.yaml", import.meta.url)

const pointer = (...parts) =>
  "#/" +
  parts.map((p) => String(p).replace(/~/g, "~0").replace(/\//g, "~1")).join("/")

function load(file) {
  const doc = yaml.load(readFileSync(file, "utf8"))
  const ajv = new Ajv2020({
    strict: false, // OpenAPI의 example · 설명 칸을 모르는 낱말로 막지 않는다
    validateSchema: false, // 계약 문서 전체는 스키마가 아니다(paths · info …) — 참조한 스키마만 컴파일한다
    allErrors: true,
  })
  addFormats(ajv)
  ajv.addFormat("binary", true)
  ajv.addSchema(doc, "contract")
  const compiled = new Map()
  const validatorFor = (ref) => {
    if (!compiled.has(ref))
      compiled.set(ref, ajv.compile({ $ref: "contract" + ref }))
    return compiled.get(ref)
  }
  return { doc, validatorFor }
}

export function contractChecker(file = CONTRACT) {
  const { doc, validatorFor } = load(file)

  const ops = []
  for (const [p, item] of Object.entries(doc.paths))
    for (const [method, op] of Object.entries(item)) {
      if (!op || typeof op !== "object" || !op.responses) continue
      ops.push({
        method: method.toUpperCase(),
        path: p,
        op,
        re: new RegExp("^/api" + p.replace(/\{[^}]+\}/g, "[^/]+") + "$"),
      })
    }
  // 응답 객체 — components/responses의 $ref는 응답 객체라(스키마가 아니라) 손으로 푼다. 스키마 위치는 JSON 포인터로 돌려준다
  const responseOf = (o, status) => {
    let res = o.op.responses[String(status)]
    let at = pointer(
      "paths",
      o.path,
      o.method.toLowerCase(),
      "responses",
      status
    )
    if (!res) return null
    while (res.$ref) {
      at = res.$ref
      res = res.$ref
        .slice(2)
        .split("/")
        .reduce((x, k) => x[k.replace(/~1/g, "/").replace(/~0/g, "~")], doc)
    }
    return { res, at }
  }

  // 머리 설명의 공통 응답 — 연산마다 적지 않는다(components/responses DemoLocked · IdempotencyKeyReused · ServerError)
  const hasKey = (o) =>
    (o.op.parameters ?? []).some(
      (p) => p.$ref === "#/components/parameters/IdempotencyKey"
    )
  const COMMON = [
    [403, "DEMO_LOCKED", "DemoLocked", (o) => o.op["x-demo-locked"] === true],
    [422, "IDEMPOTENCY_KEY_REUSED", "IdempotencyKeyReused", hasKey],
    [500, "INTERNAL", "ServerError", () => true],
  ]
  const commonOf = (o, status, body) => {
    const hit = COMMON.find(
      ([s, code, name, applies]) =>
        status === s &&
        body?.code === code &&
        applies(o) &&
        doc.components?.responses?.[name]
    )
    return hit
      ? {
          res: doc.components.responses[hit[2]],
          at: `#/components/responses/${hit[2]}`,
        }
      : null
  }

  /** 계약에 없는 주소면 null(주소 대조가 따로 센다) · 있으면 어긋난 것 목록(빈 배열 = 맞음) */
  return function check(method, url, status, contentType, body) {
    const p = new URL(url, "http://x").pathname
    const o = ops.find((x) => x.method === method && x.re.test(p))
    if (!o) return null
    const found = commonOf(o, status, body) ?? responseOf(o, status)
    if (!found)
      return [
        `${o.op.operationId} — 상태 ${status}가 계약 응답(${Object.keys(o.op.responses).join(" · ")})에 없다`,
      ]
    const media = Object.keys(found.res.content ?? {})
    const got = (contentType ?? "").split(";")[0].trim()
    if (!media.length)
      return body === null || body === undefined
        ? []
        : [`${o.op.operationId} ${status} — 계약은 본문이 없는데 본문이 왔다`]
    const want =
      media.find((m) => m === got) ?? (media.includes("*/*") ? "*/*" : null)
    if (!want)
      return [
        `${o.op.operationId} ${status} — 본문 형식 ${got || "(없음)"} · 계약 ${media.join(" · ")}`,
      ]
    if (!/json$/.test(want)) return []
    const schemaAt =
      found.at +
      "/content/" +
      want.replace(/~/g, "~0").replace(/\//g, "~1") +
      "/schema"
    const validate = validatorFor(schemaAt)
    if (validate(body)) return []
    return validate.errors
      .slice(0, 4)
      .map(
        (e) =>
          `${o.op.operationId} ${status} — 본문${e.instancePath || ""} ${e.message}${e.params?.allowedValues ? ` ${JSON.stringify(e.params.allowedValues)}` : ""}${e.params?.additionalProperty ? ` (${e.params.additionalProperty})` : ""}`
      )
  }
}

/** 경로 없는 스키마(components/schemas/<이름>)에 값이 맞는지 — 어긋난 것 목록(빈 배열 = 맞음) [추가] */
export function schemaChecker(file = CONTRACT) {
  const { doc, validatorFor } = load(file)
  return function check(name, value) {
    if (!doc.components?.schemas?.[name])
      return [`계약에 스키마 ${name}이 없다`]
    const validate = validatorFor(pointer("components", "schemas", name))
    if (validate(value)) return []
    return validate.errors
      .slice(0, 4)
      .map(
        (e) =>
          `${name} — ${e.instancePath || "(값)"} ${e.message}${e.params?.allowedValues ? ` ${JSON.stringify(e.params.allowedValues)}` : ""}${e.params?.additionalProperty ? ` (${e.params.additionalProperty})` : ""}`
      )
  }
}

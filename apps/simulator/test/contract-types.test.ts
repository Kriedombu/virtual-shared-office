// 판정 표 05 A-14 — 계약 값 목록(src/contract-types.ts)이 계약 원본(contract/openapi.yaml)의 enum과 순서까지 같은가 · 거절이 겹치면 enum 순서의 첫째 하나
// 출처: backend `test/contract-types.test.ts`(contractEnum · 값 목록 = 계약 enum(순서까지)) — 거절 enum은 「순서가 우선순위」라 순서도 판정이다
// 다름: 원문은 계약을 줄 단위로 읽는다(`enum: [..]` 한 줄 꼴) — 이 레포는 계약도 prettier가 서식을 정해 enum이 여러 줄로 바뀌므로 js-yaml로 읽는다(scripts/lib/contract-ops.mjs contractDoc)
// 이 파일은 판정 표 잠금(contract/lock.json)에 들어 있다 — 고치면 pnpm lock:update와 계약 변경 기록을 한 커밋에
import { describe, expect, test } from "vitest"
import { NO_ROOMS, type Device, type Principal } from "@vso/core"
import { createIntake, intakeCommand } from "@vso/core/sim"
import {
  COMMAND_REJECTION_CODES,
  CONTRACT_ENUMS,
  type CommandRejectionCode,
} from "../src/contract-types.ts"

type Schema = { description?: string; enum?: string[] }
const { contractDoc } = (await import(
  new URL("../../../scripts/lib/contract-ops.mjs", import.meta.url).href
)) as {
  contractDoc: () => { components: { schemas: Record<string, Schema> } }
}
const schemas = contractDoc().components.schemas

/** components.schemas의 이름 → 그 스키마(없으면 빨강) */
function schemaOf(name: string): Schema {
  const s = schemas[name]
  expect(s, `계약에 ${name}이 없다`).toBeDefined()
  return s!
}

/** components.schemas의 이름 → enum 값(원문 contractEnum과 같은 결과) */
function contractEnum(name: string): string[] {
  return schemaOf(name).enum ?? []
}

describe("A-14 계약 enum", () => {
  test("A-14 값 목록 = 계약 enum(순서까지)", () => {
    for (const [name, values] of Object.entries(CONTRACT_ENUMS))
      expect([...values], name).toEqual(contractEnum(name))
  })

  test("A-14 거절 enum은 설명에 「순서가 우선순위」", () => {
    for (const name of Object.keys(CONTRACT_ENUMS).filter((n) =>
      /RejectionCode$|^BadRequestCode$/.test(n)
    )) {
      expect(schemaOf(name).description, name).toMatch(/^순서가 우선순위\./)
    }
  })
})

// ── MQTT 접수 — 사유를 둘씩 겹쳐 core 접수(simulator와 같은 함수)에 넣는다 ──
const G = "gen-now"
const LIGHT: Device = {
  id: "L1",
  kind: "light",
  floorId: "f1",
  zoneId: "z1",
  roomId: "r1",
  shared: false,
  demo: false,
}
const ADMIN: Principal = { role: "admin", userId: "u-admin" }
const KIOSK: Principal = { role: "kiosk", terminalId: "t1", roomId: "r1" }

/** 고른 사유를 모두 일으키는 명령 하나 — 결과 거절 코드(또는 접수) */
function attempt(causes: ReadonlySet<CommandRejectionCode>): string {
  const store = createIntake(G)
  const principal = causes.has("FORBIDDEN") ? KIOSK : ADMIN
  const input = {
    principal,
    permission: NO_ROOMS,
    device: (id: string) => (id === LIGHT.id ? LIGHT : undefined),
    now: 1000,
  }
  // 같은 명령 ID를 먼저 다른 내용으로 보내 둔다(같은 주체)
  if (causes.has("IDEMPOTENCY_KEY_REUSED"))
    intakeCommand(
      store,
      {
        commandId: "c1",
        deviceId: LIGHT.id,
        target: { power: "off" },
        generation: G,
      },
      input
    )
  const result = intakeCommand(
    store,
    {
      commandId: causes.has("MALFORMED") ? "" : "c1",
      deviceId: causes.has("UNKNOWN_DEVICE") ? "nope" : LIGHT.id,
      target: causes.has("INVALID_TARGET") ? { toggle: true } : { power: "on" },
      generation: causes.has("GENERATION_MISMATCH") ? "gen-old" : G,
    },
    input
  )
  return result.ok ? "accepted" : result.reason
}

describe("A-14 MQTT 접수 거절은 「순서가 우선순위」", () => {
  test("A-14 사유 하나면 그 코드 · 없으면 접수", () => {
    expect(attempt(new Set())).toBe("accepted")
    for (const code of COMMAND_REJECTION_CODES)
      expect(attempt(new Set([code])), code).toBe(code)
  })

  test("A-14 사유 둘이 겹치면 계약 enum 순서의 앞 것(15쌍 모두)", () => {
    const codes = COMMAND_REJECTION_CODES
    let pairs = 0
    for (let i = 0; i < codes.length; i += 1)
      for (let j = i + 1; j < codes.length; j += 1) {
        const a = codes[i]!
        const b = codes[j]!
        expect(attempt(new Set([a, b])), `${a} + ${b}`).toBe(a)
        pairs += 1
      }
    expect(pairs).toBe(15)
  })
})

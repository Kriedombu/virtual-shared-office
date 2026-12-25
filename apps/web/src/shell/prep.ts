// 데모 안내 단계 준비(사용자 2026-12-25 「데모안내와 상태가 맞지 않는 경우가 잦아서, 데모 안내 팝업에서 데모를 위한 상태로 지정하는게 좋아보이는데」 · D-094)
// - 안내 카드의 「이 단계 준비」 단추가 그 단계 글이 기대하는 앞 상태를 만든다 — 함께 쓰는 데모라 저절로 바꾸지 않고 사람이 누를 때만
// - 바꾸는 것은 시연용 조명(장애 주입이 걸리는 기기 — D-010 9번) 하나뿐: 걸린 장애 풀기 · 켜고 끄기 · 「아주 늦은 응답」 걸기.
//   다른 기기 · 예약 · 권한은 건드리지 않는다(다른 방문자에게 남는 부작용을 시연용 기기 하나로 가둠)
// - 명령은 화면과 같은 길(live.sendCommand)로 보낸다 — 진행 · 기록이 도면 제어 화면에 그대로 보인다
import type { ApiClient } from "@vso/api"
import { isTerminal } from "@vso/core"
import type { Live } from "../live.ts"
import { DEMO_LIGHT, type StepId } from "./guide.ts"

export type Prepare = (id: StepId) => Promise<void>

/** 준비가 있는 단계 — 글은 messages.ts shell.tour.prep */
export const PREP_STEPS = [
  "command-on",
  "command-timeout",
  "command-retry",
  "live-drop",
] as const satisfies readonly StepId[]

export type PrepStep = (typeof PREP_STEPS)[number]

export const hasPrep = (id: StepId): id is PrepStep =>
  (PREP_STEPS as readonly StepId[]).includes(id)

/** 켜고 끈 뒤 기기 보고가 따라올 때까지 기다리는 상한 — 반영 확인을 기다리는 5초(D-010 2번)보다 조금 길게 */
const SETTLE_MS = 6000
const POLL_MS = 200

const newKey = () => crypto.randomUUID()

function powerOf(live: Live): "on" | "off" | undefined {
  const v = live.getState().snap.data?.devices.get(DEMO_LIGHT)?.state?.values
  return v?.kind === "light" ? v.power : undefined
}

function send(live: Live, power: "on" | "off"): string {
  const r = live.sendCommand(DEMO_LIGHT, { power })
  if (!r.ok) throw new Error(`prep command refused: ${r.reason}`)
  return r.commandId
}

/** 늦은 응답을 건 명령이 시간 초과로 끝날 때까지 — 반영 확인 기다림 5초(D-010 2번) + 넉넉히 */
const TIMEOUT_WAIT_MS = 12_000

/**
 * 명령이 「시간 초과」로 끝날 때까지 기다림 — 앞 판은 보내자마자 「준비했습니다」를 보여, 「다시 시도」가 아직 없는데 다시 시도하라고 했다(D-094 시험 P-4).
 * 다른 방문자의 명령이 걸어 둔 장애를 먼저 쓰면 이 명령은 그냥 반영되어 실패로 알림(함께 쓰는 데모 — 협업 요청 C-101)
 */
async function untilTimedOut(live: Live, commandId: string): Promise<void> {
  const until = Date.now() + TIMEOUT_WAIT_MS
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, POLL_MS))
    const status = live.getState().snap.commands.get(commandId)?.status
    if (status === "timedOut") return
    if (status !== undefined && isTerminal(status))
      throw new Error(`prep: command ended as ${status}`)
  }
  throw new Error("prep: command did not time out")
}

/** 보고한 전원이 want가 될 때까지(상한 SETTLE_MS) — 이미 그렇면 보내지 않는다 */
async function ensurePower(live: Live, want: "on" | "off"): Promise<void> {
  if (powerOf(live) === want) return
  send(live, want)
  const until = Date.now() + SETTLE_MS
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, POLL_MS))
    if (powerOf(live) === want) return
  }
  throw new Error("prep: light did not report the wanted power")
}

/**
 * 단계 준비 함수 — refresh는 장애 목록 · 명령 기록을 다시 읽게 한다(쿼리 캐시 무효화 — 화면이 다음 주기를 기다리지 않음)
 */
export function makePrepare(
  live: Live,
  api: ApiClient,
  refresh: () => void
): Prepare {
  return async (id) => {
    if (!hasPrep(id)) return
    await api.clearFaults(DEMO_LIGHT, newKey())
    refresh()
    if (id === "command-on") await ensurePower(live, "off")
    else if (id === "command-timeout") await ensurePower(live, "on")
    else if (id === "command-retry") {
      // 「다시 시도」할 명령을 만든다 — 늦은 응답을 걸고 지금과 반대로 한 번 보냄(8초 뒤 시간 초과)
      await api.injectFault(
        { deviceId: DEMO_LIGHT, scenario: "very-slow-response" },
        newKey()
      )
      refresh()
      await untilTimedOut(
        live,
        send(live, powerOf(live) === "on" ? "off" : "on")
      )
    }
  }
}

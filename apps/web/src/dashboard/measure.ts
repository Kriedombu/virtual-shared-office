// W1-48 화면 사이 반영 재기 — 기기의 반영 순번(appliedSeq)이 바뀐 값을 W-1이 실제로 그린 때를 적는다
// 그린 때 = 값을 바꾼 커밋 뒤 requestAnimationFrame 안 requestAnimationFrame(0-나 5-14). 받음 → 그려짐 구간은 이 페이지의 단조 시계(performance.now)로만 잰다
// 기록은 performance.mark("vso:painted", { detail }) — 시험(E2E)이 performance.getEntriesByName으로 읽는다. 명령 ID는 시험이 접수 응답의 순번(seq)으로 잇는다
import { useEffect, useRef } from "react"
import type { OfficeData } from "../types.ts"

export const PAINTED_MARK = "vso:painted"

/**
 * 대량 기기 성능 기록(판정 표 17 PF-18)의 브라우저 손잡이 — 측정 실행기(`scripts/perf.mjs`)가 페이지에 심을 때만 있다(평소에는 undefined · 하는 일 없음).
 * 받음(실시간 이벤트가 온 때 — 묶어 적용하기 전) → 적용(스냅숏 데이터가 바뀐 때) → 화면에 넘김(그림 차례에 한 번 — live.ts) → 커밋(W-1이 그 상태로 그림) 네 지점만 알리고,
 * 그려진 때(rAF 안 rAF — W1-48과 같은 재는 법)와 표본 버퍼는 실행기 쪽 기록기가 맡는다
 */
export type PerfHook = {
  /** 본 측정(PF-25)의 판 — before: 묶음 처리 없음 · batch: 묶음 처리 · full(없을 때와 같음): 묶음 + 기기 표 가상화(D-072) */
  readonly variant?: "before" | "batch" | "full"
  readonly received: () => void
  readonly applied: () => void
  readonly published: (state: object) => void
  readonly committed: (state: object) => void
}

export const perfHook = (): PerfHook | undefined =>
  (globalThis as { __vsoPerf?: PerfHook }).__vsoPerf

/** 측정 판이 아니면(평소 · 시험) 묶음 처리와 가상화를 모두 켠다 */
export const perfVariant = (): "before" | "batch" | "full" =>
  perfHook()?.variant ?? "full"

export type PaintedDetail = {
  readonly deviceId: string
  readonly appliedSeq: number
  /** 그 반영 순번이 든 스냅숏을 받은 때(performance.now) */
  readonly receivedAt: number
  /** 그려진 때(performance.now) */
  readonly paintedAt: number
}

/** 앞 데이터와 견줘 반영 순번이 바뀐 기기 */
export function appliedChanges(
  before: OfficeData | undefined,
  after: OfficeData
): { readonly deviceId: string; readonly appliedSeq: number }[] {
  if (before === undefined || before.generation !== after.generation) return []
  const out: { deviceId: string; appliedSeq: number }[] = []
  for (const [id, d] of after.devices) {
    const seq = d.state?.appliedSeq
    if (seq !== undefined && seq !== before.devices.get(id)?.state?.appliedSeq)
      out.push({ deviceId: id, appliedSeq: seq })
  }
  return out
}

/** 두 번 다음 그리기 뒤에 적는다 */
export function markPainted(
  changes: readonly {
    readonly deviceId: string
    readonly appliedSeq: number
  }[],
  receivedAt: ReadonlyMap<string, number>,
  fallback: number
): void {
  if (changes.length === 0) return
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const paintedAt = performance.now()
      for (const c of changes) {
        const detail: PaintedDetail = {
          ...c,
          receivedAt: receivedAt.get(c.deviceId) ?? fallback,
          paintedAt,
        }
        performance.mark(PAINTED_MARK, { detail })
      }
    })
  )
}

/**
 * 그린 때 기록 훅 — 보이는 데이터의 반영 순번이 바뀐 기기를 그린 뒤 적는다. W-1(W1-48)과 W-2(W2-41 — 「다른 화면」이 도면 제어일 때)가 같이 쓴다
 */
export function usePaintedMarks(
  data: OfficeData | undefined,
  appliedAt: ReadonlyMap<string, number>,
  receivedAt: number
): void {
  const shown = useRef<OfficeData | undefined>(undefined)
  useEffect(() => {
    if (data === undefined) return
    markPainted(appliedChanges(shown.current, data), appliedAt, receivedAt)
    shown.current = data
  }, [data, appliedAt, receivedAt])
}

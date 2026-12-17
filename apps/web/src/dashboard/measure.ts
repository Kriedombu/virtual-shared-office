// W1-48 화면 사이 반영 재기 — 기기의 반영 순번(appliedSeq)이 바뀐 값을 W-1이 실제로 그린 때를 적는다
// 그린 때 = 값을 바꾼 커밋 뒤 requestAnimationFrame 안 requestAnimationFrame(0-나 5-14). 받음 → 그려짐 구간은 이 페이지의 단조 시계(performance.now)로만 잰다
// 기록은 performance.mark("vso:painted", { detail }) — 시험(E2E)이 performance.getEntriesByName으로 읽는다. 명령 ID는 시험이 접수 응답의 순번(seq)으로 잇는다
import type { OfficeData } from "../types.ts"

export const PAINTED_MARK = "vso:painted"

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

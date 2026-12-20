// 판정 표 06 U-6 — 「다시 맞추는 중」 표시 · 제어 잠금 신호 · 반쯤 바뀐 값을 보이지 않음(플랜 3장 4번 · 2-0-1절)
// 진행 글은 kriedombu-ui BusyNote(바뀔 때만 읽힘 · 지난 시간은 보이기만). 잠금은 Context — 앱의 제어 단추가 useControlLock()으로 isDisabled를 건다
import { BusyNote } from "kriedombu-ui"
import { createContext, useContext, useState, type ReactNode } from "react"

const LockContext = createContext(false)

/** 안의 제어를 잠근다 — 바깥이 잠겼으면 안도 잠긴다(겹쳐 둘 수 있음) */
export function ControlLock({
  locked,
  children,
}: {
  readonly locked: boolean
  readonly children: ReactNode
}) {
  const outer = useContext(LockContext)
  return <LockContext value={outer || locked}>{children}</LockContext>
}

/** 지금 제어가 잠겼는지 — 다시 맞추는 중 · 끊김 동안 참 */
export function useControlLock(): boolean {
  return useContext(LockContext)
}

/**
 * 다시 맞추는 동안에는 맞추기 전 값을 그대로 돌려준다 — 끝나면 새 값으로 한 번에 바뀐다(반쯤 바뀐 값을 보이지 않음).
 * realtime이 이미 한 번에 바꾸지만(R 표 applySync), 앱이 맞추는 중의 값을 넘겨도 화면에 새지 않게 한 겹 더 막는다.
 *
 * source — 값이 어느 출처(연결 모드 — 서버 · 로컬 시뮬레이션)의 것인가. 붙잡은 값의 출처가 지금 출처와 다르면 붙잡은 값을 내지 않고
 * 지금 값(맞추는 중이면 보통 없음 → 화면은 불러오는 중)을 낸다. 로컬 시뮬레이션에서 서버로 돌아와 다시 맞추는 동안 로컬 값을 붙잡아
 * 서버 값처럼 보였다(판정 표 10 AD-28 · 07 W1-37 · 08 W2-35 · 09 W3-40 「다시 띄우면 로컬 값을 버리고 다시 맞춤」 — 2026-12-19).
 * 반드시 넘긴다 — 빠뜨리면 형 오류(같은 결함이 새 화면에 다시 생기지 않게)
 */
export function useHeldWhileSyncing<T>(
  value: T,
  syncing: boolean,
  source: string
): T {
  const [held, setHeld] = useState<{
    readonly value: T
    readonly source: string
  }>(() => ({ value, source }))
  // 그리는 중의 상태 갱신(React 문서 「이전 렌더의 정보 저장」) — 맞추는 중이 아닐 때만 기억을 새 값 · 새 출처로
  if (!syncing && (!Object.is(held.value, value) || held.source !== source))
    setHeld({ value, source })
  if (!syncing) return value
  return held.source === source ? held.value : value
}

export type SyncingNoticeProps = {
  readonly syncing: boolean
  /** 「최신 상태로 동기화하는 중입니다. 완료될 때까지 제어할 수 없습니다」 */
  readonly title: string
  /** 단계 글(바뀔 때만 읽힘) */
  readonly note?: string
}

/** 다시 맞추는 동안만 진행 글을 보인다 */
export function SyncingNotice({ syncing, title, note }: SyncingNoticeProps) {
  if (!syncing) return null
  return <BusyNote title={title} note={note} data-part="syncing" />
}

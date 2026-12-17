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
 * realtime이 이미 한 번에 바꾸지만(R 표 applySync), 앱이 맞추는 중의 값을 넘겨도 화면에 새지 않게 한 겹 더 막는다
 */
export function useHeldWhileSyncing<T>(value: T, syncing: boolean): T {
  const [held, setHeld] = useState(value)
  // 그리는 중의 상태 갱신(React 문서 「이전 렌더의 정보 저장」) — 맞추는 중이 아닐 때만 기억을 새 값으로
  if (!syncing && !Object.is(held, value)) setHeld(value)
  return syncing ? held : value
}

export type SyncingNoticeProps = {
  readonly syncing: boolean
  /** 「다시 맞추는 중입니다. 끝날 때까지 제어할 수 없습니다」 */
  readonly title: string
  /** 단계 글(바뀔 때만 읽힘) */
  readonly note?: string
}

/** 다시 맞추는 동안만 진행 글을 보인다 */
export function SyncingNotice({ syncing, title, note }: SyncingNoticeProps) {
  if (!syncing) return null
  return <BusyNote title={title} note={note} data-part="syncing" />
}

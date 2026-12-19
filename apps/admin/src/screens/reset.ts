// 「처음 상태로」(AD-15 · AD-16 · AD-24 · AD-25 — 판정 표 10 사람이 정할 것 7번)
// - 한 시도 = 키 하나 + 누른 때 세대. 처음 보낼 때 그 키로 POST /api/admin/reset
// - 401(앞 세대 토큰 — 앞 요청이 이미 처리돼 세대가 바뀌었을 수 있음 · D-021): 새 토큰을 받고 /api/state 세대가 누른 때와 다르면 성공.
//   같으면(정말 토큰이 끝났을 뿐) 같은 키로 한 번 더
// - 다시 시도(끊김 · 시간 초과 · 500 뒤): 먼저 세대를 본다 — 바뀌었으면 성공(보낸 요청이 이미 처리됨). 그대로면 같은 키로 다시 보낸다.
//   세대를 먼저 보는 까닭: 실시간 연결이 처음 상태로 뒤 새 토큰을 스스로 받아 두므로(live.ts), 같은 키를 새 세대 토큰으로 다시 보내면
//   새 세대의 서버는 그 키를 모른다 → 두 번째 되돌림이 된다(세대가 두 번 바뀜 — AD-16 「세대 한 번만」을 어김)
import { isApiError, newIdempotencyKey, type ApiClient } from "@vso/api"
import { useRef, useState } from "react"

export type ResetDone = {
  readonly generation: string
  /** 누른 때 서버 연결 목록의 수(AD-21 타일 값 — AD-25). 모르면 undefined */
  readonly connections: number | undefined
}

export type Attempt = {
  readonly key: string
  readonly before: string | undefined
  readonly connections: number | undefined
  sent: boolean
}

/** 한 시도를 끝까지 — 새 세대를 돌려준다(던지면 실패). 화면 없이 시험한다(reset.test.ts) */
export async function runReset(
  a: Attempt,
  raw: Pick<ApiClient, "getState" | "adminReset">,
  renew: () => Promise<unknown>
): Promise<string> {
  /** 지금 서버 세대(401이면 새 토큰으로 한 번 더) */
  const serverGeneration = async (): Promise<string> => {
    try {
      return (await raw.getState()).generation
    } catch (e) {
      if (!isApiError(e) || e.failure.kind !== "auth") throw e
      await renew()
      return (await raw.getState()).generation
    }
  }
  const changed = async (): Promise<string | undefined> => {
    const g = await serverGeneration()
    return a.before !== undefined && g !== a.before ? g : undefined
  }
  if (a.sent) {
    const g = await changed()
    if (g !== undefined) return g
  }
  a.sent = true
  try {
    return (await raw.adminReset(a.key)).generation
  } catch (e) {
    if (!isApiError(e) || e.failure.kind !== "auth") throw e
    await renew()
    const g = await changed()
    if (g !== undefined) return g
    return (await raw.adminReset(a.key)).generation
  }
}

export function useReset({
  raw,
  renew,
  generation,
  connections,
  onDone,
}: {
  /** 감싸지 않은 REST(401을 스스로 다룬다) */
  readonly raw: ApiClient
  readonly renew: () => Promise<unknown>
  /** 지금 화면이 맞춘 서버 세대 */
  readonly generation: string | undefined
  readonly connections: number | undefined
  readonly onDone: (done: ResetDone) => void
}) {
  const attempt = useRef<Attempt | undefined>(undefined)
  const [failure, setFailure] = useState<unknown>(undefined)

  /** 확인 대화상자의 「처음 상태로 돌리기」 · 「다시 시도」 — 던지면 대화상자가 열린 채 이유를 보인다 */
  const confirm = async (): Promise<void> => {
    const a =
      attempt.current ??
      (attempt.current = {
        key: newIdempotencyKey(),
        before: generation,
        connections,
        sent: false,
      })
    setFailure(undefined)
    try {
      const g = await runReset(a, raw, renew)
      attempt.current = undefined
      onDone({ generation: g, connections: a.connections })
    } catch (e) {
      setFailure(e)
      throw e
    }
  }

  /** 대화상자를 닫음 — 끝나지 않은 시도는 버린다(다음에 누르면 새 키 · 새 「누른 때」) */
  const cancel = () => {
    attempt.current = undefined
    setFailure(undefined)
  }

  return {
    confirm,
    cancel,
    failure,
    retrying: failure !== undefined,
  }
}

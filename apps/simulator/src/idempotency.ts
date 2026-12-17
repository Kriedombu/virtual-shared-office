// REST 명령의 재전송(Idempotency-Key — 머리글 · 선택) — backend `src/idempotency.ts`의 `remembered()` 꼴(판정 표 B-12)
// 같은 범위 · 같은 키 · 같은 본문이면 처음 상태 코드와 본문 그대로, 같은 키를 다른 본문에 쓰면 422 IDEMPOTENCY_KEY_REUSED.
// - 범위(scope)는 주체(사람 계정 · 단말 — core principalScope). 다른 주체의 처음 결과를 받지 않는다
// - 지문은 받은 본문을 JSON으로 읽은 값의 JSON.stringify(키 순서까지 같은 본문만 「같은 본문」) — 여기에 메서드 · 경로를 함께 넣는다 [추가]
// - 처리하다 던지면(서버 오류 — 원문 `Unremembered`) 키를 남기지 않는다 — 같은 키로 다시 보내면 다시 돈다
// - 같은 키가 동시에 오면 둘째는 첫째가 끝날 때까지 기다렸다가 첫째가 남긴 처음 결과를 읽는다(원문은 DB 고유 키가 기다리게 한다)
// - 기록은 한 세대의 메모리에 두고 10분 뒤 지운다(D-010 2번 — 원문은 만료 없음 · 판정 표 「다름」)
import { DEDUP_TTL_MS } from "@vso/core"
import { problem } from "./problems.ts"

export type Reply = { readonly status: number; readonly body: unknown }

type Entry =
  | {
      readonly state: "done"
      readonly fingerprint: string
      readonly reply: Reply
      readonly at: number
    }
  | { readonly state: "running"; readonly done: Promise<void> }

export class IdempotencyStore {
  readonly entries = new Map<string, Entry>()

  /** 범위 · 키로 기록한 처음 응답(시험의 증거) */
  reply(scope: string, key: string): Reply | undefined {
    const e = this.entries.get(`${scope}\n${key}`)
    return e?.state === "done" ? e.reply : undefined
  }

  /** 기록한 지 10분이 지난 것을 지운다(도는 중인 것은 두기) */
  prune(now: number): void {
    for (const [k, e] of this.entries)
      if (e.state === "done" && now - e.at >= DEDUP_TTL_MS)
        this.entries.delete(k)
  }
}

/** 같은 키 · 다른 본문 — 계약 공통 응답 `responses/IdempotencyKeyReused`(backend `src/idempotency.ts:38`) */
export const KEY_REUSED: Reply = {
  status: 422,
  body: problem(
    422,
    "IDEMPOTENCY_KEY_REUSED",
    "같은 Idempotency-Key를 다른 요청에 썼습니다. 새 요청은 새 키로 보내 주십시오"
  ),
}

export async function remembered(
  store: IdempotencyStore,
  scope: string,
  key: string | undefined,
  payload: unknown,
  now: () => number,
  run: () => Promise<Reply>
): Promise<Reply> {
  if (key === undefined || key === "") return run()
  const id = `${scope}\n${key}`
  const fingerprint = JSON.stringify(payload ?? null)
  for (;;) {
    const hit = store.entries.get(id)
    if (hit?.state === "running") {
      await hit.done
      continue
    }
    if (hit !== undefined)
      return hit.fingerprint === fingerprint ? hit.reply : KEY_REUSED
    let finish = () => {}
    const done = new Promise<void>((resolve) => (finish = resolve))
    store.entries.set(id, { state: "running", done })
    try {
      const reply = await run()
      store.entries.set(id, {
        state: "done",
        fingerprint,
        reply,
        at: now(),
      })
      return reply
    } catch (e) {
      store.entries.delete(id)
      throw e
    } finally {
      finish()
    }
  }
}

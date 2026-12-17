// 판정 표 07 W1-7(로그인 뒤 세대가 다르면 「방금 다시 떠」) · W1-9 2번(새로고침에도 세션) · W1-10(다른 탭 로그아웃) — 사람이 정할 것 7 · 9번
import { expect, test } from "vitest"
import { createSessionStore } from "./session.ts"

function memory() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

function pair() {
  const ends: {
    onmessage: ((e: { data: unknown }) => void) | null
    postMessage(m: unknown): void
    close(): void
  }[] = []
  const make = () => {
    const end = {
      onmessage: null as ((e: { data: unknown }) => void) | null,
      postMessage: (m: unknown) => {
        for (const o of ends) if (o !== end) o.onmessage?.({ data: m })
      },
      close: () => {},
    }
    ends.push(end)
    return end
  }
  return make
}

const login = (generation: string) => ({
  token: "t",
  expiresAt: "2026-12-18T10:15:00+09:00",
  generation,
  account: {
    userId: "demo-user",
    role: "user" as const,
    label: "일반 사용자",
    name: "가상 인물",
  },
})

test("W1-9 2번 세션은 저장소에 남아 새로 만든 저장소(새로고침)에서도 읽힌다", () => {
  const storage = memory()
  createSessionStore(storage).signIn(login("g1"))
  expect(createSessionStore(storage).get()?.account.userId).toBe("demo-user")
})

test("W1-7 앞서 본 세대와 로그인 세대가 다르면 restarted · 같거나 처음이면 아님", () => {
  const storage = memory()
  const s = createSessionStore(storage)
  expect(s.signIn(login("g1")).restarted).toBe(false)
  s.signOut()
  expect(s.signIn(login("g1")).restarted).toBe(false)
  s.signOut()
  expect(s.signIn(login("g2")).restarted).toBe(true)
  // 맞춘 세대를 적어 두면 다음 로그인은 그 세대와 견준다
  s.rememberGeneration("g3")
  s.signOut()
  expect(s.signIn(login("g3")).restarted).toBe(false)
})

test("W1-10 한 탭에서 로그아웃하면 다른 탭의 세션도 지워진다", () => {
  const make = pair()
  const a = createSessionStore(memory(), make())
  const b = createSessionStore(memory(), make())
  a.signIn(login("g1"))
  b.signIn(login("g1"))
  let heard = 0
  b.subscribe(() => (heard += 1))
  a.signOut()
  expect(b.get()).toBeUndefined()
  expect(heard).toBe(1)
})

test("W1-9 다시 받은 토큰은 세션을 바꾸되 restarted 표시는 그대로", () => {
  const storage = memory()
  const s = createSessionStore(storage)
  s.signIn(login("g1"))
  s.signOut()
  s.signIn(login("g2"))
  s.renew({ ...login("g2"), token: "t2" })
  expect(s.get()?.token).toBe("t2")
  expect(s.get()?.restarted).toBe(true)
})

test("깨진 저장 값은 세션 없음으로 읽는다", () => {
  const storage = memory()
  storage.setItem("vso-web-session", "{")
  expect(createSessionStore(storage).get()).toBeUndefined()
  storage.setItem("vso-web-session", JSON.stringify({ token: 1 }))
  expect(createSessionStore(storage).get()).toBeUndefined()
})

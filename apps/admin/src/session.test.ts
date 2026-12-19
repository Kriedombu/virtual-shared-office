// 판정 표 10 AD-3(거절) · AD-4(방금 다시 뜸) · AD-5(새로고침에도 세션 · 다른 탭 로그아웃) — web session.test.ts 꼴
import { expect, test } from "vitest"
import { createSessionStore, parseStored, SESSION_KEY } from "./session.ts"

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
  return () => {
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
}

const login = (
  generation: string,
  role: "admin" | "operator" | "user" = "admin"
) => ({
  token: "t",
  expiresAt: "2026-12-18T10:15:00+09:00",
  generation,
  account: {
    userId: `demo-${role}`,
    role,
    label: role,
    name: "가상 인물",
    zoneIds: [],
  },
})

test("AD-5 세션은 저장소에 남아 새로 만든 저장소(새로고침)에서도 읽힌다", () => {
  const storage = memory()
  createSessionStore(storage).signIn(login("g1"))
  expect(createSessionStore(storage).get()?.account.userId).toBe("demo-admin")
})

test("AD-4 앞서 본 세대와 로그인 세대가 다르면 restarted · 같거나 처음이면 아님", () => {
  const s = createSessionStore(memory())
  expect(s.signIn(login("g1"))?.restarted).toBe(false)
  s.signOut()
  expect(s.signIn(login("g1"))?.restarted).toBe(false)
  s.signOut()
  expect(s.signIn(login("g2"))?.restarted).toBe(true)
  s.rememberGeneration("g3")
  s.signOut()
  expect(s.signIn(login("g3"))?.restarted).toBe(false)
})

test("AD-5 한 탭에서 로그아웃하면 다른 탭의 세션도 지워진다", () => {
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

test("AD-3 다른 앱의 일반 사용자 세션 · 단말 세션이 저장소에 있으면 거절(세션 없음 · 거절 참)", () => {
  // web 세션 꼴(역할 user) · 키오스크 단말 세션 꼴(계약 TerminalSession — token · terminal)
  expect(parseStored(JSON.stringify(login("g1", "user"))).kind).toBe("rejected")
  expect(
    parseStored(
      JSON.stringify({
        token: "k",
        expiresAt: "2026-12-18T10:15:00+09:00",
        generation: "g1",
        terminal: { terminalId: "kiosk-trial" },
      })
    ).kind
  ).toBe("rejected")
  const storage = memory()
  storage.setItem(SESSION_KEY, JSON.stringify(login("g1", "user")))
  const s = createSessionStore(storage)
  expect(s.get()).toBeUndefined()
  expect(s.rejected()).toBe(true)
  // 로그아웃(데모 로그인으로)은 거절된 값도 지운다
  s.signOut()
  expect(s.rejected()).toBe(false)
  expect(storage.getItem(SESSION_KEY)).toBeNull()
})

test("AD-3 · AD-33 새로 받은 토큰의 역할이 관리자 · 운영자가 아니면(다른 관리자가 바꿈) 거절로 바뀌고 새로고침해도 거절", () => {
  const storage = memory()
  const s = createSessionStore(storage)
  s.signIn(login("g1", "operator"))
  s.renew({ ...login("g1", "user"), token: "t2" })
  expect(s.get()).toBeUndefined()
  expect(s.rejected()).toBe(true)
  expect(createSessionStore(storage).rejected()).toBe(true)
})

test("AD-5 다시 받은 토큰은 세션을 바꾸되 restarted 표시는 그대로", () => {
  const s = createSessionStore(memory())
  s.signIn(login("g1"))
  s.signOut()
  s.signIn(login("g2"))
  s.renew({ ...login("g2"), token: "t2" })
  expect(s.get()?.token).toBe("t2")
  expect(s.get()?.restarted).toBe(true)
})

test("깨진 저장 값은 세션 없음으로 읽는다(거절도 아님)", () => {
  const storage = memory()
  storage.setItem(SESSION_KEY, "{")
  expect(createSessionStore(storage).get()).toBeUndefined()
  expect(createSessionStore(storage).rejected()).toBe(false)
  storage.setItem(SESSION_KEY, JSON.stringify({ token: 1 }))
  expect(createSessionStore(storage).get()).toBeUndefined()
})

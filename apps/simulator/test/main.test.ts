// [추가] 실행 진입점 — Vitest의 변환이 아니라 실제 `node src/main.ts`(Node 타입 지우기)로 떠서 REST에 답하는지.
// Vitest는 TypeScript를 자체 변환으로 돌려 Node가 받지 않는 문법을 가린다 — 그 틈을 막는다(D-016)
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { expect, test } from "vitest"

const appDir = fileURLToPath(new URL("..", import.meta.url))

test("node src/main.ts로 떠서 데모 계정 · 전체 상태에 답하고 SIGTERM에 0으로 끝남", async () => {
  const child = spawn(process.execPath, ["src/main.ts"], {
    cwd: appDir,
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
  })
  let out = ""
  child.stderr.on("data", (b: Buffer) => (out += b.toString()))
  const exited = new Promise<number | null>((resolve) =>
    child.on("exit", (code) => resolve(code))
  )
  try {
    const port = await new Promise<number>((resolve, reject) => {
      child.stdout.on("data", (b: Buffer) => {
        out += b.toString()
        const m = /"event":"listening","port":(\d+)/.exec(out)
        if (m) resolve(Number(m[1]))
      })
      void exited.then((code) =>
        reject(new Error(`listening 전에 끝남(${code}): ${out}`))
      )
    })
    const base = `http://127.0.0.1:${port}`
    const accounts = (await (
      await fetch(`${base}/api/demo-accounts`)
    ).json()) as { accounts: { userId: string }[] }
    expect(accounts.accounts.length).toBeGreaterThan(0)
    const login = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: accounts.accounts[0]?.userId }),
    })
    expect(login.status).toBe(200)
    const { token } = (await login.json()) as { token: string }
    const state = await fetch(`${base}/api/state`, {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(state.status).toBe(200)
    expect(state.headers.get("cache-control")).toBe("no-store")
    // 로그에 토큰을 찍지 않는다
    expect(out.includes(token)).toBe(false)
  } finally {
    child.kill("SIGTERM")
  }
  expect(await exited).toBe(0)
}, 30_000)

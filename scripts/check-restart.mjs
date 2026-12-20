// 다시 뜰 때 처음 상태로(판정 표 13 DR-18) — 사람이 부르거나 세션이 부르는 한 번짜리 명령 · 게이트 · CI에 넣지 않는다(DR-7)
// 두 단계: --before 표 줄마다 만든다(예약 하나 · 단말 등록 하나 · 데모 계정 권한 변경 시도 — 데모 모드는 403 DEMO_LOCKED)
//   → 서버가 다시 뜨게 둔다(Render 무료는 15분 넘게 아무것도 들이지 않으면 잠들고 다음 요청에 다시 뜬다 · 대시보드 Manual Deploy도 같음)
//   → --after 새 세대 · 만든 것이 모두 사라짐 · 권한은 시드 그대로 · 옛 토큰 거절을 본다
// 상태는 .measure-runs/restart-state.json(레포 밖 · git이 무시) · 결과는 .measure-runs/<시각>-restart-요약.txt
// 사용: pnpm check:restart --before → 15분 넘게 공개 주소를 부르지 않음 → pnpm check:restart --after · --server <주소>(기본 targets.mjs)
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { SERVER_URL } from "./deploy/targets.mjs"
import { ROOT } from "./deploy/vercel-config.mjs"
import { login, wake } from "./lib/server-probe.mjs"

const MIN = 60_000
const SLOT_MS = 15 * MIN
const SEOUL_MS = 9 * 60 * MIN
const IDLE_MS = 15 * MIN

const { values } = parseArgs({
  options: {
    before: { type: "boolean" },
    after: { type: "boolean" },
    server: { type: "string" },
  },
})
if (values.before === values.after) {
  console.error("--before 또는 --after 하나를 줍니다")
  process.exit(2)
}
const server = (values.server ?? SERVER_URL).replace(/\/$/, "")
const runDir = join(ROOT, ".measure-runs")
const stateFile = join(runDir, "restart-state.json")
mkdirSync(runDir, { recursive: true })

const seoulIso = (t) =>
  `${new Date(t + SEOUL_MS).toISOString().slice(0, 19)}+09:00`

async function call(method, path, token, body) {
  const r = await fetch(`${server}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined
        ? {}
        : {
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
          }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(60_000),
  })
  const text = await r.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    // 본문 없음
  }
  return { status: r.status, json }
}

async function before() {
  const w = await wake(server)
  const { token, generation } = await login(server)
  // 예약 — 두 시간 뒤 첫 15분 칸(시작 전이라 자동화가 돌지 않음) · 겹치면 다른 방
  const startMs = Math.ceil((Date.now() + 2 * 60 * MIN) / SLOT_MS) * SLOT_MS
  let reservation
  for (const roomId of ["room-a", "room-b", "room-c", "room-d"]) {
    const r = await call("POST", "/api/reservations", token, {
      roomId,
      startAt: seoulIso(startMs),
      endAt: seoulIso(startMs + SLOT_MS),
      title: "DR-18 다시 뜰 때 확인",
    })
    if (r.status === 409) continue
    if (r.status !== 201) throw new Error(`예약 만들기 ${r.status}`)
    reservation = { id: r.json.reservation.id, roomId }
    break
  }
  if (reservation === undefined) throw new Error("방 넷 모두 그 칸이 겹침")
  const t = await call("POST", "/api/admin/terminals", token, {
    name: "DR-18 확인 단말",
    roomId: reservation.roomId,
    abilities: { instant: true, extend: false, cancel: false },
  })
  if (t.status !== 201) throw new Error(`단말 등록 ${t.status}`)
  const accounts = await call("GET", "/api/admin/accounts", token)
  const seedRole = accounts.json?.accounts?.find(
    (a) => a.userId === "demo-user"
  )?.role
  const patch = await call("PATCH", "/api/admin/accounts/demo-user", token, {
    role: "operator",
  })
  const state = {
    server,
    at: Date.now(),
    generation,
    token,
    reservationId: reservation.id,
    terminalId: t.json.terminal.terminalId ?? t.json.terminal.id,
    seedRole,
    patch: { status: patch.status, code: patch.json?.code ?? null },
  }
  writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`)
  const lines = [
    `DR-18 --before ${new Date(state.at).toISOString()} · 서버 ${server} · 깨우기 ${w.ms}ms · 세대 ${generation.slice(0, 8)}`,
    `예약 ${reservation.id}(${reservation.roomId} · ${seoulIso(startMs)}) · 단말 ${state.terminalId} · demo-user 권한 바꾸기 ${patch.status} ${state.patch.code ?? ""}(시드 역할 ${seedRole})`,
    `다음: ${new Date(state.at + IDLE_MS + MIN).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul" })} 뒤 pnpm check:restart --after — 그때까지 공개 주소(서버 · 세 앱 탭)를 부르지 않음`,
  ]
  console.log(lines.join("\n"))
}

async function after() {
  if (!existsSync(stateFile)) {
    console.error("먼저 pnpm check:restart --before")
    process.exit(2)
  }
  const s = JSON.parse(readFileSync(stateFile, "utf8"))
  if (s.server !== server) {
    console.error(`--before의 서버(${s.server})와 다릅니다`)
    process.exit(2)
  }
  const idleMin = (Date.now() - s.at) / MIN
  const w = await wake(server)
  const { token, generation } = await login(server)
  const rows = []
  const ok = (cond, label, detail) => rows.push({ ok: cond, label, detail })
  const restarted = generation !== s.generation
  ok(
    restarted,
    "새 세대(다시 뜸)",
    `${s.generation.slice(0, 8)} → ${generation.slice(0, 8)} · 쉰 시간 ${idleMin.toFixed(1)}분 · 깨우기 ${(w.ms / 1000).toFixed(1)}초`
  )
  const list = await call("GET", "/api/reservations", token)
  ok(
    list.status === 200 &&
      !list.json.reservations.some((r) => r.id === s.reservationId),
    "예약이 사라짐(시드)",
    `${s.reservationId} · 목록 ${list.status}`
  )
  const terms = await call("GET", "/api/admin/terminals", token)
  ok(
    terms.status === 200 &&
      !terms.json.terminals.some(
        (t) => (t.terminalId ?? t.id) === s.terminalId
      ),
    "단말 등록이 사라짐(시드)",
    `${s.terminalId} · 목록 ${terms.status}`
  )
  const accounts = await call("GET", "/api/admin/accounts", token)
  const role = accounts.json?.accounts?.find(
    (a) => a.userId === "demo-user"
  )?.role
  ok(
    role === s.seedRole &&
      (s.patch.status === 403 ? s.patch.code === "DEMO_LOCKED" : true),
    "권한은 시드 그대로",
    `demo-user ${role}(시드 ${s.seedRole}) · 바꾸기 시도 ${s.patch.status} ${s.patch.code ?? ""}`
  )
  const old = await call("GET", "/api/state", s.token)
  ok(
    old.status === 401,
    "옛 토큰 거절",
    `${old.status}(토큰 수명도 15분이라 다시 뜨지 않아도 401 — 판정은 새 세대 줄)`
  )
  const pass = rows.every((r) => r.ok)
  const pad = (v) => String(v).padStart(2, "0")
  const d = new Date()
  const id = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  const lines = [
    `DR-18 다시 뜰 때 처음 상태로 ${id} — ${pass ? "통과" : restarted ? "실패" : "확인 불가 — 서버가 다시 뜨지 않음(15분 넘게 쉬지 않았거나 누가 깨워 둠)"} · 서버 ${server}`,
    ...rows.map((r) => `${r.ok ? "○" : "✗"} ${r.label} — ${r.detail}`),
  ]
  writeFileSync(join(runDir, `${id}-restart-요약.txt`), `${lines.join("\n")}\n`)
  console.log(lines.join("\n"))
  process.exit(pass ? 0 : restarted ? 1 : 3)
}

await (values.before ? before() : after())

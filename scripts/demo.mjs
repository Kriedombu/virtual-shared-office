// 사람 디자인 확인용 — simulator(검토 모드 · 8787)와 web 개발 서버를 한 명령으로 띄우고, 화면 상태를 키 하나로 만든다(D-027)
// 실행: 루트에서 `pnpm demo` · 끝내기: q 입력 또는 Ctrl+C(띄운 것을 모두 닫는다 — 레포 CLAUDE.md 「금지 사항」)
// 서버 띄우기는 화면 흐름 E2E와 같은 도우미(scripts/lib/flow-env.mjs)를 쓴다
import { createInterface } from "node:readline"
import { WEB, load, startSimulator } from "./lib/flow-env.mjs"

const PORT = 8787
// --lan: 같은 와이파이의 휴대폰에서도 열리게(맥의 개발 서버를 그 와이파이에 연다 — 확인 뒤 q로 닫는다)
const LAN = process.argv.includes("--lan")
let sim = await startSimulator(PORT)
let simUp = true

const createServer = await load("vite", "createServer")
const proxy = {
  "/api": { target: sim.url, changeOrigin: true },
  "/mqtt": { target: sim.url, ws: true, changeOrigin: true },
}
const vite = await createServer({
  root: WEB,
  logLevel: "warn",
  server: {
    port: 5173,
    host: LAN ? "0.0.0.0" : "127.0.0.1",
    strictPort: false,
    proxy,
  },
})
await vite.listen()
const webUrl = vite.resolvedUrls.local[0]
// 같은 와이파이의 휴대폰(아이폰 사파리 — 점검 16)으로 열 주소
const lanUrls = vite.resolvedUrls.network

const call = async (method, path, { token, body } = {}) => {
  const r = await fetch(`${sim.url}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await r.text()
  if (r.status >= 400)
    throw new Error(`${method} ${path} → ${r.status} ${text.slice(0, 120)}`)
  return text ? JSON.parse(text) : undefined
}
const adminToken = async () =>
  (await call("POST", "/login", { body: { userId: "demo-admin" } })).token
const fault = async (deviceId, scenario) =>
  call("POST", "/faults", {
    token: await adminToken(),
    body: { deviceId, scenario },
  })

const ACTIONS = {
  1: [
    "회의실 A 미세먼지 80 ㎍/㎥(경고 — 기준 50 초과)",
    () =>
      call("POST", "/review/devices/room-a-env/values", {
        body: { values: { pm25: 80 } },
      }),
  ],
  2: [
    "회의실 A 온도 31℃ · 습도 70%(경고 — 18-28℃ · 40-60% 밖)",
    () =>
      call("POST", "/review/devices/room-a-env/values", {
        body: { values: { temperature: 31, humidity: 70 } },
      }),
  ],
  3: [
    "회의실 A 조명 1이 10초 끊겼다 돌아옴(기기 끊김 · 마지막 수신 시각)",
    () => fault("room-a-light-1", "drop-and-return"),
  ],
  4: [
    "회의실 A 재실 센서 60초 보고 멈춤(재실 알 수 없음)",
    () => fault("room-a-occ", "sensor-silence"),
  ],
  5: [
    "회의실 A 인원 3명",
    () => call("POST", "/review/rooms/room-a/people", { body: { count: 3 } }),
  ],
  6: [
    "회의실 A 인원 시드로 되돌림",
    () =>
      call("POST", "/review/rooms/room-a/people", { body: { count: null } }),
  ],
  7: [
    "서버 끄기 · 켜기(화면 연결 끊김 → 다시 맞추는 중)",
    async () => {
      if (simUp) {
        await sim.stop()
        simUp = false
        return "서버를 껐습니다. 화면의 연결 표시를 보고, 다시 7을 누르면 켭니다"
      }
      sim = await startSimulator(PORT)
      simUp = true
      return "서버를 켰습니다(서버 세대가 바뀌어 처음 상태입니다)"
    },
  ],
  8: [
    "서버 값 보기 — 역할 셋이 받는 기기 수 · 회의실 A 기기 · 방 재실(W1-27 · W1-28 화면과 견주기)",
    async () => {
      const lines = []
      for (const role of ["user", "operator", "admin"]) {
        const { token } = await call("POST", "/login", {
          body: { userId: `demo-${role}` },
        })
        const s = await call("GET", "/state", { token })
        lines.push(`[${role}] 기기 ${s.devices.length}대`)
        if (role !== "admin") continue
        for (const d of s.devices.filter((x) => x.roomId === "room-a")) {
          const { kind, ...values } = d.state.values
          const seen = d.state.lastReportAt.slice(11, 19)
          const cut = d.fault ? ` · 장애 ${JSON.stringify(d.fault)}` : ""
          lines.push(
            `  ${d.id} ${kind} ${JSON.stringify(values)} · 마지막 수신 ${seen}${cut}`
          )
        }
        for (const r of s.rooms)
          lines.push(
            `  ${r.name} 재실 ${r.occupancy.view} ${r.occupancy.count ?? "-"}명`
          )
      }
      return lines.join("\n")
    },
  ],
  0: [
    "처음 상태로(모든 값 · 시계 · 장애를 시드로)",
    () => call("POST", "/review/reset"),
  ],
}

const help = () => {
  console.log(`\n열 주소: ${webUrl}`)
  for (const u of lanUrls)
    console.log(`휴대폰에서 열 주소(같은 와이파이): ${u}`)
  console.log("상태 만들기 — 번호를 넣고 Enter:")
  for (const [k, [label]] of Object.entries(ACTIONS))
    console.log(`  ${k}  ${label}`)
  console.log("  q  끝내기(서버를 모두 닫습니다)\n")
}

let closing = false
const close = async () => {
  if (closing) return
  closing = true
  await vite.close().catch(() => {})
  if (simUp) await sim.stop().catch(() => {})
  console.log("닫았습니다.")
  process.exit(0)
}

help()
const rl = createInterface({ input: process.stdin })
rl.on("line", async (line) => {
  const key = line.trim()
  if (key === "q") return close()
  const action = ACTIONS[key]
  if (!action) return help()
  try {
    const out = await action[1]()
    console.log(
      `→ ${typeof out === "string" ? out : `${action[0]} — 넣었습니다`}`
    )
  } catch (e) {
    console.log(`→ 실패: ${e.message}`)
  }
})
rl.on("close", close)

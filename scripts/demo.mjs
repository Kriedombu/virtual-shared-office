// 사람 디자인 확인 · 독립 검증용 — simulator(검토 모드 · 8787)와 web · admin · kiosk 개발 서버(5173 · 5174 · 5175)를 한 명령으로 띄우고,
// 화면 상태를 키 하나로 만들며, 저장된 값(관리자 · 단말 토큰 REST)을 키 하나로 찍는다(D-027 · 판정 표 07-11의 「사람」 독립 검증 줄)
// 실행: 루트에서 `pnpm demo` · 끝내기: q 입력 또는 Ctrl+C(띄운 것을 모두 닫는다 — 레포 CLAUDE.md 「금지 사항」)
// 서버 띄우기는 화면 흐름 E2E와 같은 도우미(scripts/lib/flow-env.mjs)를 쓴다
import { createInterface } from "node:readline"
import { ADMIN, KIOSK, WEB, load, startSimulator } from "./lib/flow-env.mjs"

const PORT = 8787
// --lan: 같은 와이파이의 휴대폰에서도 열리게(맥의 개발 서버를 그 와이파이에 연다 — 확인 뒤 q로 닫는다)
const LAN = process.argv.includes("--lan")
// 실행 설정(14번 키가 MOCK_SLOW_MS를 바꿈) — 서버를 다시 띄울 때(7 · 14) 같은 값으로
let simEnv = {}
let sim = await startSimulator(PORT, simEnv)
let simUp = true

const createServer = await load("vite", "createServer")

// W-2 상태 만들기(판정 표 08) — 개발 서버 앞에서 화면이 받는 것만 바꾼다(simulator · 앱 코드는 그대로)
// state: 전체 상태(/api/state)를 "hold"(15초 붙잡음 → 로딩 · 동기화하는 중) · "empty"(기기 0대 → 빈) · "error"(500 → 오류)
// cut: REST · WebSocket을 모두 끊음(로컬 시뮬레이션) · wsBlock: WebSocket만 막음(연결 끊김 — 서버는 그대로 · 같은 세대)
// rooms: 예약 목록(GET /api/reservations)을 "hold"(15초 붙잡음 → W-3 로딩) · "error"(500 → W-3 오류)
const gates = { state: undefined, cut: false, wsBlock: false, rooms: undefined }
const HOLD_MS = 15_000
const sockets = new Set()
const cutSockets = () => {
  for (const s of sockets) s.destroy()
  sockets.clear()
}
const demoGates = {
  name: "vso-demo-gates",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith("/api/")) return next()
      if (gates.cut) return void req.socket.destroy()
      if (
        gates.rooms !== undefined &&
        req.method === "GET" &&
        req.url.startsWith("/api/reservations")
      ) {
        if (gates.rooms === "hold") {
          await new Promise((r) => setTimeout(r, HOLD_MS))
          return next()
        }
        res.writeHead(500, {
          "content-type": "application/problem+json; charset=utf-8",
        })
        return void res.end(
          JSON.stringify({
            type: "/problems/internal",
            title: "demo",
            status: 500,
            code: "INTERNAL",
            detail: "demo",
          })
        )
      }
      if (!req.url.startsWith("/api/state") || gates.state === undefined)
        return next()
      if (gates.state === "hold") {
        await new Promise((r) => setTimeout(r, HOLD_MS))
        return next()
      }
      if (gates.state === "error") {
        res.writeHead(500, {
          "content-type": "application/problem+json; charset=utf-8",
        })
        return void res.end(
          JSON.stringify({
            type: "/problems/internal",
            title: "demo",
            status: 500,
            code: "INTERNAL",
            detail: "demo",
          })
        )
      }
      // empty — 서버 응답에서 기기만 비운다
      const up = await fetch(`${sim.url}${req.url}`, {
        headers: { authorization: req.headers.authorization ?? "" },
      })
      const body = await up.json()
      res.writeHead(up.status, { "content-type": "application/json" })
      res.end(JSON.stringify(up.ok ? { ...body, devices: [] } : body))
    })
  },
}
const proxy = {
  "/api": { target: sim.url, changeOrigin: true },
  "/mqtt": {
    target: sim.url,
    ws: true,
    changeOrigin: true,
    configure: (p) =>
      p.on("proxyReqWs", (_req, _in, socket) => {
        if (gates.cut || gates.wsBlock) return void socket.destroy()
        sockets.add(socket)
        socket.on("close", () => sockets.delete(socket))
      }),
  },
}
const vite = await createServer({
  root: WEB,
  logLevel: "warn",
  plugins: [demoGates],
  server: {
    port: 5173,
    host: LAN ? "0.0.0.0" : "127.0.0.1",
    strictPort: false,
    proxy,
  },
})
await vite.listen()
const webUrl = vite.resolvedUrls.local[0]
// 관리자 웹 · 키오스크 — 같은 상태 손잡이(끊김 34 · 로컬 41)와 같은 simulator를 쓴다
const appServer = async (root, port) => {
  const v = await createServer({
    root,
    logLevel: "warn",
    plugins: [demoGates],
    server: {
      port,
      host: LAN ? "0.0.0.0" : "127.0.0.1",
      strictPort: false,
      proxy,
    },
  })
  await v.listen()
  return v
}
const adminVite = await appServer(ADMIN, 5174)
const kioskVite = await appServer(KIOSK, 5175)
const adminUrl = adminVite.resolvedUrls.local[0]
const kioskUrl = kioskVite.resolvedUrls.local[0]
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
/** 거절도 그대로 받는 부름 — 독립 검증 키가 상태 코드를 찍는다 */
const raw = async (method, path, { token, body } = {}) => {
  const r = await fetch(`${sim.url}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : undefined }
}
const adminToken = async () =>
  (await call("POST", "/login", { body: { userId: "demo-admin" } })).token
const fault = async (deviceId, scenario) =>
  call("POST", "/faults", {
    token: await adminToken(),
    body: { deviceId, scenario },
  })

// W-2 상태 키가 쓰는 시연용 조명 — 주소에 기기 ID가 남는다(판정 표 08 사람이 정할 것 4번)
const LIGHT = "room-a-light-1"
const controlUrl = () => `${webUrl}control?device=${LIGHT}`
const faultFor = (scenario, then) => async () => {
  await fault(LIGHT, scenario)
  return `${scenario} 장애를 ${LIGHT}에 넣었습니다. ${controlUrl()}에서 ${then}`
}
const toggle = (key, on, label) => () => {
  gates[key] =
    gates[key] === on ? (typeof on === "boolean" ? false : undefined) : on
  const active = gates[key] === on
  if (key === "cut" || key === "wsBlock") cutSockets()
  return `${label} ${active ? "켰습니다" : "껐습니다"}`
}

// W-3 회의실 예약(판정 표 09) — 시계는 검토 모드 시험 시계 건너뛰기(shiftMs — D-021)
const SEOUL = 9 * 3_600_000
const roomsUrl = (q = "room=room-a") => `${webUrl}rooms?${q}`
const clockNow = async () =>
  Date.parse((await call("GET", "/review/clock")).now)
const shiftBy = async (ms) => {
  const c = await call("GET", "/review/clock")
  return call("POST", "/review/clock", { body: { shiftMs: c.shiftMs + ms } })
}
const shiftTo = async (ms) => {
  const now = await clockNow()
  if (ms > now) await shiftBy(ms - now)
}
const seoulDay = (ms) => new Date(ms + SEOUL).toISOString().slice(0, 10)
const tokenFor = async (role) =>
  (await call("POST", "/login", { body: { userId: `demo-${role}` } })).token
const reservation = async (id) =>
  (
    await call("GET", "/reservations", { token: await adminToken() })
  ).reservations.find((r) => r.id === id)
/** 0명 셈이 끊기지 않게 20초씩 걸어 옮김(한 번에 건너뛰면 「알 수 없음」으로 셈이 다시 시작 — flow-helpers walkTo와 같은 꼴) */
const walkBy = async (ms) => {
  const end = (await clockNow()) + ms
  for (;;) {
    const now = await clockNow()
    if (now >= end) return
    await shiftBy(Math.min(20_000, end - now))
  }
}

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
    "회의실 A 인원 초기 데이터로 되돌림",
    () =>
      call("POST", "/review/rooms/room-a/people", { body: { count: null } }),
  ],
  7: [
    "서버 끄기 · 켜기(화면 연결 끊김 → 동기화하는 중)",
    async () => {
      if (simUp) {
        await sim.stop()
        simUp = false
        return "서버를 껐습니다. 화면의 연결 표시를 보고, 다시 7을 누르면 켭니다"
      }
      sim = await startSimulator(PORT, simEnv)
      simUp = true
      return "서버를 켰습니다(초기화 회차가 바뀌어 데모가 초기화되었습니다)"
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
    "초기화(모든 값 · 시계 · 장애를 초기 데이터로)",
    () => call("POST", "/review/reset"),
  ],
  // ── W-2 도면 제어(판정 표 08 — 화면 정리 W-2 상태 열) ──
  9: [
    "W-2 기본 — 도면 제어 주소 보기(관리자로 들어간 뒤 열기 · 전원 Switch를 켜면 성공까지)",
    async () =>
      `${controlUrl()} — 전원 Switch를 누르면 보냄 → 접수됨 → 응답 받음 → 반영 확인(성공)`,
  ],
  10: [
    "W-2 로딩 — 전체 상태를 15초 붙잡음(켜고 W-2를 새로고침 · 다시 누르면 끔)",
    toggle("state", "hold", "전체 상태 15초 붙잡기를"),
  ],
  11: [
    "W-2 빈 — 기기 0대(켜고 새로고침 · 다시 누르면 끔)",
    toggle("state", "empty", "기기 0대 보내기를"),
  ],
  12: [
    "W-2 오류 — 전체 상태 500(켜고 새로고침 · 「다시 시도」는 끈 뒤 · 다시 누르면 끔)",
    toggle("state", "error", "전체 상태 500을"),
  ],
  13: [
    "W-2 거절 — 일반 사용자로 들어가 회의실 A 조명 2 전원 Switch 켜기(권한 없음 · 서버 거절)",
    async () =>
      `「일반 사용자로 들어가기」 → ${webUrl}control?device=room-a-light-2 → 전원 Switch 켜기 → 실패 · 「이 기기를 제어할 권한이 없습니다」`,
  ],
  14: [
    "W-2 명령 상태 「보냄」 길게 — 서버를 접수 응답 2초 늦춤으로 다시 띄움(초기화 회차가 바뀜 · 다시 누르면 기본 600ms)",
    async () => {
      simEnv = simEnv.MOCK_SLOW_MS === "2000" ? {} : { MOCK_SLOW_MS: "2000" }
      if (simUp) await sim.stop()
      sim = await startSimulator(PORT, simEnv)
      simUp = true
      return `서버를 MOCK_SLOW_MS ${simEnv.MOCK_SLOW_MS ?? "600(기본)"}로 다시 띄웠습니다. ${controlUrl()}에서 전원 Switch 켜기`
    },
  ],
  15: [
    "W-2 명령 상태 「접수됨」 길게 — 기기 응답 3초 늦춤(slow-response)",
    faultFor("slow-response", "전원 Switch 켜기 → 접수됨 약 3초 → 성공"),
  ],
  16: [
    "W-2 명령 상태 「응답 받음(반영 전)」 → 시간 초과 — 응답만 먼저 · 적용 8초 뒤(ack-no-apply)",
    faultFor(
      "ack-no-apply",
      "전원 Switch 켜기 → 응답 받음 경고 → 5초 뒤 시간 초과 → 8초에 기기 켜짐(성공 + 경고)"
    ),
  ],
  17: [
    "W-2 명령 상태 「실패」 — 기기가 실패로 답함(fail-response)",
    faultFor("fail-response", "전원 Switch 켜기 → 실패 · 「다시 시도」"),
  ],
  18: [
    "W-2 명령 상태 「시간 초과」 · 성공 + 경고 — 기기 응답 8초(very-slow-response)",
    faultFor(
      "very-slow-response",
      "전원 Switch 켜기 → 접수됨 5초 → 시간 초과 → 8초에 기기 켜짐 · 「시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다」"
    ),
  ],
  19: [
    "W-2 명령 상태 「알 수 없음」 — 8초 응답을 넣음(전원 Switch를 켠 뒤 0으로 초기화)",
    faultFor(
      "very-slow-response",
      "전원 Switch를 켜고 5초 안에 0(초기화) → 알 수 없음(서버가 재시작되었습니다)"
    ),
  ],
  20: [
    "W-2 연결 끊김 — WebSocket만 막음(서버 그대로 · 같은 초기화 회차 · 다시 누르면 풀어 다시 동기화)",
    toggle("wsBlock", true, "WebSocket 막기를"),
  ],
  21: [
    "W-2 동기화하는 중 — 전체 상태 15초 붙잡고 WebSocket을 한 번 끊음(같은 초기화 회차로 다시 연결되어 동기화하는 동안)",
    async () => {
      gates.state = "hold"
      cutSockets()
      setTimeout(() => {
        if (gates.state === "hold") gates.state = undefined
      }, HOLD_MS + 5_000)
      return "끊었습니다. 다시 붙은 뒤 15초 동안 「동기화하는 중」 · 20초 뒤 붙잡기를 저절로 끕니다"
    },
  ],
  22: [
    "W-2 오프라인 모드 — REST · WebSocket을 모두 끊음(10초 넘으면 로컬로 · 다시 누르면 풀어 서버로)",
    toggle("cut", true, "REST · WebSocket 끊기를"),
  ],
  23: [
    "W-2 잇단 명령의 순서 바뀜 — 다음 명령 둘을 바꿔 처리(reorder · 전원 Switch 켜기 뒤 곧 다른 창 방 카드 「모두 끄기」)",
    faultFor(
      "reorder",
      "전원 Switch를 켜고 곧 다른 창의 방 카드 「모두 끄기」 → 끄기가 먼저 반영 · 켜기는 「반영 확인 — 나중 명령이 적용됨」"
    ),
  ],
  24: [
    "W-2 같은 값을 다른 사람이 — 기기 응답 3초 늦춤을 넣음(두 창에서 같은 기기 전원 Switch 켜기)",
    faultFor(
      "slow-response",
      "창 둘(관리자 · 운영자)에서 같은 기기를 열고 한 창 전원 Switch 켜기 → 접수됨인 동안 다른 창도 켜기 → 각 창은 자기 순번의 보고로만 반영 확인"
    ),
  ],
  // ── W-3 회의실 예약(판정 표 09 — 화면 정리 W-3 상태 열) ──
  25: [
    "W-3 기본 — 회의실 예약 주소 보기(방 표 · 고른 방의 하루 · 실행 기록)",
    async () =>
      `${roomsUrl()} — 방 표(재실 · 지금 예약 · 다음 예약 · 자동 제어 상태) · 회의실 A의 하루`,
  ],
  26: [
    "W-3 로딩 — 예약 목록을 15초 붙잡음(켜고 W-3을 새로고침 · 다시 누르면 끔)",
    toggle("rooms", "hold", "예약 목록 15초 붙잡기를"),
  ],
  27: [
    "W-3 빈 — 초기 데이터 예약이 없는 날(사흘 뒤) 주소",
    async () =>
      `${roomsUrl(`date=${seoulDay((await clockNow()) + 3 * 86_400_000)}&room=room-b`)} — 「…회의실 B에는 예약이 없습니다」`,
  ],
  28: [
    "W-3 오류 — 예약 목록 500(켜고 새로고침 · 「다시 시도」는 끈 뒤 · 다시 누르면 끔)",
    toggle("rooms", "error", "예약 목록 500을"),
  ],
  29: [
    "W-3 거절: 겹침 — 내일 10:00-11:00 회의실 B를 운영자 이름으로 먼저 예약해 둠(같은 시각으로 「예약하기」)",
    async () => {
      const day = seoulDay((await clockNow()) + 86_400_000)
      await call("POST", "/reservations", {
        token: await tokenFor("operator"),
        body: {
          roomId: "room-b",
          title: "먼저 잡은 예약",
          startAt: `${day}T10:00:00+09:00`,
          endAt: `${day}T11:00:00+09:00`,
        },
      })
      return `${roomsUrl(`date=${day}&room=room-b`)}에서 「예약하기」 → 회의실 B · ${day} 10:00-11:00 → 「같은 시간에 이미 예약이 있습니다…」`
    },
  ],
  30: [
    "W-3 거절: 권한 — 일반 사용자로 들어가 남의 예약(회의실 B 초기 데이터 — 운영자)을 봄",
    async () =>
      `「일반 사용자로 들어가기」 → ${roomsUrl("room=room-b")} → 남의 예약에는 시간 변경 · 연장 · 취소 단추가 없음(서버 403 문구 「이 예약을 바꿀 권한이 없습니다」는 E2E 37이 응답을 고쳐 봄)`,
  ],
  31: [
    "W-3 거절: 버전 충돌 — 회의실 C 초기 데이터 예약을 서버에서 취소(먼저 「시간 변경」 대화상자를 열어 둔 뒤 누름)",
    async () => {
      await call("POST", "/reservations/rsv-seed-3/cancel", {
        token: await adminToken(),
      })
      return `취소했습니다. ${roomsUrl("room=room-c")}에서 열어 둔 「시간 변경」을 보내면 「취소된 예약이라 바꿀 수 없습니다」`
    },
  ],
  32: [
    "W-3 성공 — 「예약하기」로 예약(토스트 「14:00-15:00 회의실 B를 예약했습니다」)",
    async () =>
      `${roomsUrl("room=room-b")} → 「예약하기」 → 방 · 시각을 넣고 「예약」 → 성공 토스트 · 표 갱신`,
  ],
  33: [
    "W-3 성공 + 경고 — 예약 토스트의 「서버가 잠들어 있으면…」 · 시작 때 「이미 켜져 있던 기기는 그대로 두었습니다」(운영자로 W-2에서 회의실 A 조명 1을 켠 뒤 35)",
    async () =>
      `① 예약 성공 토스트 설명 글 ② 운영자로 ${controlUrl()} 전원 Switch 켜기 → 35(예약 시작) → ${roomsUrl()} 실행 기록 「…그대로 두었습니다 · 조명 1」`,
  ],
  34: [
    "W-3 연결 끊김 — WebSocket만 막음(예약은 됨 · 재실은 「연결이 끊겨 재실 정보가 멈췄습니다」 · 10초 넘으면 로컬 · 다시 누르면 풀림)",
    toggle("wsBlock", true, "WebSocket 막기를"),
  ],
  35: [
    "W-3 예약 시작 — 시계를 회의실 A 초기 데이터 예약 시작 + 1초로(조명 둘 · 냉난방 켬 · 「자동으로 켰습니다」)",
    async () => {
      const r = await reservation("rsv-seed-1")
      await shiftTo(Date.parse(r.startAt) + 1000)
      return `시계를 ${r.startAt} 뒤로 옮겼습니다. ${roomsUrl()}`
    },
  ],
  36: [
    "W-3 예약 종료 — 시계를 회의실 A 초기 데이터 예약 끝 + 1초로(「자동으로 껐습니다」)",
    async () => {
      const r = await reservation("rsv-seed-1")
      await shiftTo(Date.parse(r.endAt) + 1000)
      return `시계를 ${r.endAt} 뒤로 옮겼습니다. ${roomsUrl()}`
    },
  ],
  37: [
    "W-3 0명 10분 끄기 — 회의실 A 인원 0 → 시계를 20초씩 10분 30초 걸음(먼저 35로 예약을 시작)",
    async () => {
      await call("POST", "/review/rooms/room-a/people", { body: { count: 0 } })
      await walkBy(10.5 * 60_000)
      return `「재실 0명 10분이라 껐습니다」 — ${roomsUrl()} (인원 되돌리기는 6)`
    },
  ],
  38: [
    "W-3 수동 제어 우선 — 예약 중(35 뒤) 운영자로 W-2에서 회의실 A 조명 1 전원 Switch 끄기",
    async () =>
      `운영자로 ${controlUrl()} 전원 Switch 끄기 → ${roomsUrl()} 방 표 「수동 제어 우선…」 · 예약 칸 안내`,
  ],
  39: [
    "W-3 재실 알 수 없음 — 회의실 A 재실 센서 60초 보고 멈춤 + 시계 31초(「알 수 없음 · 마지막 정상 보고」)",
    async () => {
      await fault("room-a-occ", "sensor-silence")
      await shiftBy(31_000)
      return `${roomsUrl()} — 「알 수 없음인 동안에는 재실 0명 자동 끄기가 실행되지 않습니다」`
    },
  ],
  40: [
    "W-3 서버 재시작 — 관리자 「초기화」(새 초기화 회차 · 회의실 B 초기 데이터 예약 「자동화가 실행되지 않았습니다」)",
    async () => {
      await call("POST", "/admin/reset", { token: await adminToken() })
      return `${roomsUrl("room=room-b")} — 동기화하는 중 → 「데모가 초기화되었습니다…」 · 「서버가 재시작되어 hh:mm 예약의 자동화가 실행되지 않았습니다」`
    },
  ],
  41: [
    "W-3 오프라인 모드 — REST · WebSocket을 모두 끊음(10초 넘으면 로컬 · 여기서 만든 예약은 저장되지 않음 · 다시 누르면 풀림)",
    toggle("cut", true, "REST · WebSocket 끊기를"),
  ],
  // ── 웹 시연 녹화(판정 표 13 DR-54 · DR-56 — 차례는 docs/녹화-차례.md) ──
  60: [
    "녹화 준비 — 초기화(값 · 시계 · 장애를 초기 데이터로) · 세 주소와 녹화 차례 문서 · 기록할 조건(초기화 회차 · 초기 데이터 판)",
    async () => {
      await call("POST", "/review/reset")
      const status = await call("GET", "/admin/status", {
        token: await adminToken(),
      })
      return [
        "초기화했습니다(장애 주입 꺼짐). 차례: docs/녹화-차례.md",
        `사용자 웹 ${webUrl} · 관리자 웹 ${adminUrl} · 키오스크 ${kioskUrl}`,
        `녹화 조건 칸에 적을 것 — 초기화 회차 ${status.generation} · 시작 시각 ${status.startedAt} · 초기 데이터 판은 apps/simulator/src/seed.ts SEED_VERSION · 커밋은 git log -1`,
      ].join("\n")
    },
  ],
  50: [
    "키오스크 K-1 등록 — 관리자가 회의실 C 문 앞 단말을 내줌(등록 코드를 키오스크 등록 칸에 넣음 · 10분 · 한 번)",
    async () => {
      const made = await call("POST", "/admin/terminals", {
        token: await adminToken(),
        body: {
          roomId: "room-c",
          abilities: { instant: true, extend: true, cancel: true },
        },
      })
      return `등록 코드 ${made.registrationCode} — ${kioskUrl} 「등록 코드」 칸에 넣고 「등록」(단말 ${made.terminal.terminalId})`
    },
  ],
  51: [
    "독립 검증 — 저장된 예약(관리자 토큰 GET /api/reservations): 방 · 시각 · 상태 · 버전 · 체크인 · 주최 · 만든 주체(W3-53 · KI-69)",
    async () => {
      const list = await call("GET", "/reservations", {
        token: await adminToken(),
      })
      const lines = list.reservations.map((r) =>
        [
          r.id,
          r.roomId,
          `${r.startAt}-${r.endAt}`,
          r.status,
          `rev ${r.revision}`,
          r.cancelled ? "취소됨" : "",
          r.checkIn ? `체크인 ${JSON.stringify(r.checkIn)}` : "체크인 없음",
          `주최 ${JSON.stringify(r.organizer)}`,
          `만든 주체 ${JSON.stringify(r.createdBy)}`,
          `키오스크 연장 ${r.kioskExtensions}`,
        ]
          .filter(Boolean)
          .join(" · ")
      )
      return `초기화 회차 ${list.generation} · 예약 ${lines.length}건\n${lines.join("\n")}`
    },
  ],
  52: [
    "독립 검증 — 단말 토큰의 거절 · 개인정보(체험 문 앞 토큰으로 맡지 않은 방 연장 · 지정 방의 남이 만든 예약 취소 · 관리자 연산 · 단말이 받는 예약 칸 — KI-70)",
    async () => {
      const door = (await call("POST", "/terminal/trial", { body: {} })).token
      const admin = await adminToken()
      const terminals = await call("GET", "/admin/terminals", { token: admin })
      const room = terminals.terminals.find(
        (t) => t.terminalId === "kiosk-trial"
      ).roomId
      const all = (await call("GET", "/reservations", { token: admin }))
        .reservations
      const live = all.filter((r) => !r.cancelled)
      const other = live.find((r) => r.roomId !== room)
      const notMine = live.find(
        (r) => r.roomId === room && r.createdBy?.kind !== "terminal"
      )
      const out = [`체험 문 앞 단말 — 지정 방 ${room}`]
      if (other)
        out.push(
          `맡지 않은 방(${other.roomId}) 예약 ${other.id} 연장 → ${(await raw("POST", `/reservations/${other.id}/extend`, { token: door, body: { minutes: 30 } })).status}(기대 403)`
        )
      if (notMine)
        out.push(
          `지정 방의 남이 만든 예약 ${notMine.id} 취소 → ${(await raw("POST", `/reservations/${notMine.id}/cancel`, { token: door, body: {} })).status}(기대 403)`
        )
      else out.push("지정 방에 남이 만든 예약이 없습니다(취소 거절은 건너뜀)")
      out.push(
        `관리자 연산 GET /api/admin/status → ${(await raw("GET", "/admin/status", { token: door })).status}(기대 403)`
      )
      const seen = (await call("GET", "/reservations", { token: door }))
        .reservations
      out.push(
        `단말이 받는 예약 ${seen.length}건 — 칸: ${[...new Set(seen.flatMap((r) => Object.keys(r)))].join(", ")}`
      )
      for (const r of seen)
        out.push(
          `  ${r.id} · ${r.roomId} · 주최 ${JSON.stringify(r.organizer)}`
        )
      out.push(
        "브라우저 개발자 도구 — 네트워크(응답 · WebSocket 프레임)에 이름 원문 · 연락처가 없는지, Application 저장소에 vso-kiosk-refresh 한 칸 말고 없는지 봅니다(docs/키오스크-자격.md 2절)"
      )
      return out.join("\n")
    },
  ],
  53: [
    "독립 검증 — 단말 목록(관리자 GET /api/admin/terminals): 꼴 · 지정 방 · 폐기 · 허용 기능 · 마지막 갱신(KI-71 · AD-64)",
    async () => {
      const list = await call("GET", "/admin/terminals", {
        token: await adminToken(),
      })
      return list.terminals
        .map((t) =>
          [
            t.terminalId,
            t.name,
            t.kind,
            t.roomId ?? `층 ${t.floorId}`,
            t.revoked ? "폐기됨" : "등록됨",
            t.trial ? "체험" : "",
            t.seed ? "초기 데이터" : "",
            `허용 기능 ${JSON.stringify(t.abilities)}`,
            `마지막 갱신 ${t.lastRefreshedAt ?? "없음"}`,
          ]
            .filter(Boolean)
            .join(" · ")
        )
        .join("\n")
    },
  ],
  54: [
    "독립 검증 — 서버 상태(관리자 GET /api/admin/status): 초기화 회차 · 시작 시각 · 연결 · 계정 · 단말(AD-65)",
    async () =>
      JSON.stringify(
        await call("GET", "/admin/status", { token: await adminToken() }),
        null,
        2
      ),
  ],
  55: [
    "독립 검증 — 계정 · 권한(관리자 GET /api/admin/accounts): 역할 · 담당 구역(AD-63 · W1-27)",
    async () =>
      (
        await call("GET", "/admin/accounts", { token: await adminToken() })
      ).accounts
        .map(
          (a) =>
            `${a.userId} · ${a.label ?? a.name} · ${a.role} · 구역 ${JSON.stringify(a.zoneIds)}`
        )
        .join("\n"),
  ],
}

const help = () => {
  console.log(
    `\n열 주소: 사용자 웹 ${webUrl} · 관리자 웹 ${adminUrl} · 키오스크 ${kioskUrl}`
  )
  for (const u of lanUrls)
    console.log(`휴대폰에서 열 주소(같은 와이파이): ${u}`)
  console.log("34(WebSocket 막기) · 41(모두 끊기)는 세 앱 모두에 걸립니다")
  console.log("상태 만들기 — 번호를 넣고 Enter:")
  for (const [k, [label]] of Object.entries(ACTIONS))
    console.log(`  ${k}  ${label}`)
  console.log("  q  끝내기(서버를 모두 닫습니다)\n")
}

let closing = false
const close = async () => {
  if (closing) return
  closing = true
  for (const v of [vite, adminVite, kioskVite]) await v.close().catch(() => {})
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

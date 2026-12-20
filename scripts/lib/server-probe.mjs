// 배포된 simulator를 부르는 도우미 — 연기 시험(scripts/smoke.mjs)과 Render 측정(scripts/measure-render.mjs)이 같이 쓴다
// 사람이 부르는 명령만 쓴다(게이트 · CI는 서버를 깨우지 않는다 — 판정 표 13 DR-7)

const WAKE_LIMIT_MS = 180_000
const CONNACK_MS = 30_000

/** 서버가 답할 때까지 — 처음 부른 때부터 첫 200까지(DR-15 재료) */
export async function wake(server, limitMs = WAKE_LIMIT_MS) {
  const started = Date.now()
  let tries = 0
  for (;;) {
    tries += 1
    try {
      const r = await fetch(`${server}/api/demo-accounts`, {
        signal: AbortSignal.timeout(60_000),
      })
      if (r.status === 200) return { ms: Date.now() - started, tries }
    } catch {
      // 잠든 서버 — 다시
    }
    if (Date.now() - started > limitMs)
      throw new Error(`서버가 ${limitMs / 1000}초 안에 깨지 않음`)
    await new Promise((r) => setTimeout(r, 2_000))
  }
}

/** 데모 로그인 — 토큰과 서버 세대(다시 뜨면 바뀜) */
export async function login(server, userId = "demo-admin") {
  const r = await fetch(`${server}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId }),
    signal: AbortSignal.timeout(60_000),
  })
  if (r.status !== 200) throw new Error(`로그인 ${r.status}`)
  const body = await r.json()
  return { token: body.token, generation: body.generation }
}

/** MQTT 5 CONNECT(사용자 이름 vso · 비밀번호 토큰 — packages/realtime client.ts와 같은 꼴) */
export function connectPacket(token, keepAlive = 10) {
  const utf8 = (s) => {
    const b = Buffer.from(s, "utf8")
    return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b])
  }
  const body = Buffer.concat([
    utf8("MQTT"),
    // 판 5 · 사용자 이름 · 비밀번호 · 새로 시작 · Keep Alive · 속성 0
    Buffer.from([5, 0xc2, keepAlive >> 8, keepAlive & 255, 0]),
    utf8(""),
    utf8("vso"),
    utf8(token),
  ])
  return Buffer.concat([
    Buffer.from([0x10, ...remainingLength(body.length)]),
    body,
  ])
}

function remainingLength(n) {
  const out = []
  for (;;) {
    let byte = n % 128
    n = Math.floor(n / 128)
    if (n > 0) byte |= 128
    out.push(byte)
    if (n === 0) return out
  }
}

/**
 * MQTT over WebSocket 연결 하나 — CONNACK을 받고, 0이면 Keep Alive마다 PINGREQ를 보낸다
 * 브로커(aedes)는 패킷을 여러 WebSocket 메시지로 나눠 보낸다(잰 것: 1바이트씩) — 이어 붙여 패킷 단위로 읽는다
 * 돌려줌: connack(이유 코드 약속) · closed(닫힌 때 · 우리가 닫았는지 · 서버 DISCONNECT 이유 코드 — 없으면 null) · counts() · close()
 */
export function openMqtt(server, token, { keepAlive = 10 } = {}) {
  const ws = new WebSocket(`${server.replace(/^http/, "ws")}/mqtt`, ["mqtt"])
  ws.binaryType = "arraybuffer"
  const counts = { pingSent: 0, pingGot: 0 }
  let byUs = false
  let serverReason = null
  let acked = false
  let timer
  let ack
  let fail
  const connack = new Promise((resolve, reject) => {
    ack = resolve
    fail = reject
  })
  const giveUp = setTimeout(
    () => fail(new Error("CONNACK 시간 초과")),
    CONNACK_MS
  )
  const closed = new Promise((resolve) => {
    ws.onclose = (e) => {
      clearInterval(timer)
      clearTimeout(giveUp)
      fail(new Error("CONNACK 전에 닫힘"))
      resolve({ at: Date.now(), code: e.code, byUs, serverReason })
    }
  })
  ws.onerror = () => fail(new Error("WebSocket 오류"))
  ws.onopen = () => ws.send(connectPacket(token, keepAlive))
  let got = Buffer.alloc(0)
  ws.onmessage = (e) => {
    const read = readPackets(Buffer.concat([got, Buffer.from(e.data)]))
    got = read.rest
    for (const p of read.packets) {
      if (p.type !== 0x20 && !acked)
        fail(new Error(`CONNACK이 아닌 첫 패킷 ${p.type}`))
      if (p.type === 0x20) {
        acked = true
        clearTimeout(giveUp)
        ack(p.reason)
        if (p.reason === 0)
          timer = setInterval(() => {
            if (ws.readyState !== WebSocket.OPEN) return
            ws.send(new Uint8Array([0xc0, 0]))
            counts.pingSent += 1
          }, keepAlive * 1000)
      } else if (p.type === 0xd0) counts.pingGot += 1
      else if (p.type === 0xe0) serverReason = p.reason
    }
  }
  return {
    connack,
    closed,
    counts: () => ({ ...counts }),
    close() {
      byUs = true
      clearInterval(timer)
      clearTimeout(giveUp)
      if (ws.readyState === WebSocket.OPEN) ws.send(new Uint8Array([0xe0, 0]))
      ws.close()
    },
  }
}

/**
 * 이어 붙인 바이트에서 다 온 MQTT 패킷만 꺼낸다 — 종류(윗 4비트)와 이유 코드
 * CONNACK은 셋째 바이트(이유 코드) · DISCONNECT는 남은 길이가 0이면 0(정상), 아니면 첫 바이트(MQTT 5 3.14.2.1)
 */
export function readPackets(buf) {
  const packets = []
  let got = buf
  for (;;) {
    if (got.length < 2) break
    let i = 1
    let len = 0
    let mul = 1
    while (i < got.length) {
      len += (got[i] & 127) * mul
      mul *= 128
      if ((got[i] & 128) === 0) break
      i += 1
    }
    if (i >= got.length || got.length < i + 1 + len) break
    const type = got[0] & 0xf0
    const body = got.subarray(i + 1, i + 1 + len)
    const reason =
      type === 0x20 ? (body[1] ?? null) : type === 0xe0 ? (body[0] ?? 0) : null
    packets.push({ type, reason })
    got = got.subarray(i + 1 + len)
  }
  return { packets, rest: got }
}

/**
 * DR-13 「MQTT 연결만」 판정 — 연결이 쉬는 시간 끝까지 붙어 있었을 때만 잠듦 · 깨어 있음을 가른다
 * 서버가 먼저 끊었으면(예: 붙어 있는 동안 토큰 만료 0x87 — 토큰 15분 = Render 수면 기준 15분) 그 뒤로는 연결이 없었으므로 「판정 불가」
 */
export function mqttVerdict({ slept, dropped }) {
  if (dropped !== null) {
    const why =
      dropped.serverReason === 0x87
        ? "토큰 만료 0x87"
        : dropped.serverReason === null
          ? `DISCONNECT 없음 · 닫힘 ${dropped.code}`
          : `DISCONNECT 0x${dropped.serverReason.toString(16)}`
    return {
      verdict: `판정 불가 — 서버가 ${dropped.afterMin}분에 끊음(${why})`,
      urgent: false,
    }
  }
  return slept
    ? { verdict: "잠듦", urgent: false }
    : { verdict: "깨어 있음", urgent: true }
}

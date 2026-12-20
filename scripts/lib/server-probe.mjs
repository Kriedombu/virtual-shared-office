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
 * 돌려줌: connack(이유 코드 약속) · closed(닫힌 때 · 우리가 닫았는지) · counts() · close()
 */
export function openMqtt(server, token, { keepAlive = 10 } = {}) {
  const ws = new WebSocket(`${server.replace(/^http/, "ws")}/mqtt`, ["mqtt"])
  ws.binaryType = "arraybuffer"
  const counts = { pingSent: 0, pingGot: 0 }
  let byUs = false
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
      resolve({ at: Date.now(), code: e.code, byUs })
    }
  })
  ws.onerror = () => fail(new Error("WebSocket 오류"))
  ws.onopen = () => ws.send(connectPacket(token, keepAlive))
  let got = Buffer.alloc(0)
  ws.onmessage = (e) => {
    got = Buffer.concat([got, Buffer.from(e.data)])
    for (;;) {
      if (got.length < 2) return
      let i = 1
      let len = 0
      let mul = 1
      while (i < got.length) {
        len += (got[i] & 127) * mul
        mul *= 128
        if ((got[i] & 128) === 0) break
        i += 1
      }
      if (i >= got.length || got.length < i + 1 + len) return
      const type = got[0] & 0xf0
      if (type !== 0x20 && !acked)
        fail(new Error(`CONNACK이 아닌 첫 패킷 ${got[0]}`))
      if (type === 0x20) {
        acked = true
        clearTimeout(giveUp)
        const code = got[i + 2]
        ack(code)
        if (code === 0)
          timer = setInterval(() => {
            if (ws.readyState !== WebSocket.OPEN) return
            ws.send(new Uint8Array([0xc0, 0]))
            counts.pingSent += 1
          }, keepAlive * 1000)
      } else if (type === 0xd0) counts.pingGot += 1
      got = got.subarray(i + 1 + len)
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

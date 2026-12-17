// 판정 표 07 W1-48 — 화면 사이 반영: W-1이 「다른 화면」일 때(크롬 · 측정)
// 다른 화면(W-2 자리 — 화면은 먼저 순서 8)은 이 시험의 MQTT 클라이언트(운영자 토큰)가 명령을 낸다. 접수 결과의 순번(seq)으로 명령 ID를 잇고,
// W-1이 그 기기의 반영 순번(appliedSeq)을 실제로 그린 때(performance.mark "vso:painted" — rAF 안 rAF)를 읽어 받음 → 그려짐 구간을 W-1의 단조 시계로만 잰다
// 판정(시간 한도)은 W2-41-W2-43(측정 줄) — 여기서는 잰 값과 조건을 기록한다
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

export const name = "W1-48 화면 사이 반영(측정)"
export const only = "chromium"

const DEVICE = "lounge-light-1"
const COMMANDS = 10

const mqtt = createRequire(
  fileURLToPath(new URL("../../simulator/package.json", import.meta.url))
)("mqtt")

function connect(url, token) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(url, {
      protocolVersion: 5,
      clientId: "",
      reconnectPeriod: 0,
      connectTimeout: 4000,
      keepalive: 10,
      username: "demo",
      password: token,
    })
    const messages = []
    client.on("message", (topic, payload) =>
      messages.push({ topic, body: JSON.parse(payload.toString()) })
    )
    client.once("connect", (ack) =>
      resolve({
        client,
        id: ack.properties?.assignedClientIdentifier ?? "",
        messages,
      })
    )
    client.once("error", reject)
  })
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const login = await ctx.api.login("demo-operator")
  const other = await connect(
    `${ctx.sim.simUrl.replace(/^http/, "ws")}/mqtt`,
    login.token
  )
  try {
    await other.client.subscribeAsync(`vso/resp/${other.id}/#`, { qos: 1 })
    const results = []
    let power = "off"
    for (let i = 1; i <= COMMANDS; i++) {
      const commandId = `w1-48-${i}`
      await other.client.publishAsync(
        `vso/cmd/${DEVICE}`,
        JSON.stringify({
          commandId,
          target: { power },
          generation: login.generation,
        }),
        { qos: 1 }
      )
      const accepted = await ctx.waitFor(
        `W1-48 ${commandId} 접수`,
        () =>
          other.messages.find(
            (m) => m.body.commandId === commandId && m.body.type === "accepted"
          )?.body
      )
      const mark = await ctx.waitFor(
        `W1-48 ${commandId} 순번 ${accepted.seq} 그려짐`,
        () =>
          page.evaluate(
            ({ deviceId, seq }) =>
              performance
                .getEntriesByName("vso:painted")
                .map((e) => e.detail)
                .find((d) => d.deviceId === deviceId && d.appliedSeq === seq) ??
              null,
            { deviceId: DEVICE, seq: accepted.seq }
          ),
        { timeout: 20_000 }
      )
      results.push({
        commandId,
        seq: accepted.seq,
        ms: mark.paintedAt - mark.receivedAt,
      })
      power = power === "off" ? "on" : "off"
    }
    const ms = results.map((r) => r.ms).sort((a, b) => a - b)
    const median = (ms[COMMANDS / 2 - 1] + ms[COMMANDS / 2]) / 2
    ctx.note(
      `W1-48 다른 화면(MQTT 운영자) 명령 ${COMMANDS}번 · ${DEVICE} · 받음 → 그려짐 중앙값 ${median.toFixed(1)}ms · 최소 ${ms[0].toFixed(1)} · 최대 ${ms.at(-1).toFixed(1)} · 명령 ID ↔ 순번 ${results.map((r) => `${r.commandId}:${r.seq}`).join(" ")}`
    )
    ctx.check(
      results.every((r) => r.ms >= 0),
      "W1-48 그려진 때가 받은 때보다 앞섬"
    )
  } finally {
    other.client.end(true)
  }
}

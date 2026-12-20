// server-probe — 패킷 읽기(이어 붙인 바이트 · 나뉘어 온 패킷)와 DR-13 「MQTT 연결만」 판정(검증기록 13 §11-6)
import assert from "node:assert/strict"
import { test } from "node:test"

import { mqttVerdict, readPackets } from "./server-probe.mjs"

test("readPackets — CONNACK 이유 코드 · PINGRESP · DISCONNECT 이유 코드를 차례로", () => {
  const buf = Buffer.from([0x20, 3, 0, 0, 0, 0xd0, 0, 0xe0, 1, 0x87])
  const { packets, rest } = readPackets(buf)
  assert.deepEqual(packets, [
    { type: 0x20, reason: 0 },
    { type: 0xd0, reason: null },
    { type: 0xe0, reason: 0x87 },
  ])
  assert.equal(rest.length, 0)
})

test("readPackets — 남은 길이 0인 DISCONNECT는 정상(0) · 덜 온 패킷은 rest로 남김", () => {
  const whole = Buffer.from([0xe0, 0])
  assert.deepEqual(readPackets(whole).packets, [{ type: 0xe0, reason: 0 }])
  // aedes는 1바이트씩 보냄 — 한 바이트씩 이어 붙여도 같은 결과
  const bytes = [0xd0, 0, 0xe0, 1, 0x87]
  let got = Buffer.alloc(0)
  const seen = []
  for (const b of bytes) {
    const r = readPackets(Buffer.concat([got, Buffer.from([b])]))
    got = r.rest
    seen.push(...r.packets)
  }
  assert.deepEqual(seen, [
    { type: 0xd0, reason: null },
    { type: 0xe0, reason: 0x87 },
  ])
})

test("mqttVerdict — 서버가 먼저 끊으면 잠듦 · 깨어 있음을 가르지 않고 바로 보고도 하지 않음", () => {
  const dropped = { afterMin: "15.3", code: 1006, serverReason: 0x87 }
  for (const slept of [true, false]) {
    const v = mqttVerdict({ slept, dropped })
    assert.equal(v.urgent, false)
    assert.match(
      v.verdict,
      /^판정 불가 — 서버가 15\.3분에 끊음\(토큰 만료 0x87\)$/
    )
  }
  assert.match(
    mqttVerdict({ slept: false, dropped: { ...dropped, serverReason: null } })
      .verdict,
    /DISCONNECT 없음 · 닫힘 1006/
  )
})

test("mqttVerdict — 끝까지 붙어 있었으면 깨어 있음은 바로 보고 · 잠듦은 아님", () => {
  assert.deepEqual(mqttVerdict({ slept: false, dropped: null }), {
    verdict: "깨어 있음",
    urgent: true,
  })
  assert.deepEqual(mqttVerdict({ slept: true, dropped: null }), {
    verdict: "잠듦",
    urgent: false,
  })
})

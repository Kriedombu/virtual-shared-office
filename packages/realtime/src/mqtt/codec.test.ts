// 판정 표 04 R-27 보조 — 두 어댑터가 함께 쓰는 MQTT 5 패킷 꼴(OASIS MQTT 5.0 명세 2 · 3장)
import { describe, expect, test } from "vitest"
import {
  decodeClientPacket,
  encodeConnect,
  encodePublish,
  encodeSubscribe,
  PacketDecoder,
  serverPackets,
  utf8Decode,
  utf8Encode,
} from "./codec.ts"

describe("MQTT 5 패킷 꼴", () => {
  test("R-27(꼴) UTF-8 — 한글 · 4바이트 글자를 되돌림", () => {
    const s = "회의실 A — 🙂 ok"
    expect(utf8Decode(utf8Encode(s))).toBe(s)
    expect([...utf8Encode("가")]).toEqual([0xea, 0xb0, 0x80])
  })

  test("R-27(꼴) CONNECT · SUBSCRIBE · PUBLISH를 쓰고 읽으면 같은 값", () => {
    expect(
      decodeClientPacket(
        encodeConnect({ keepaliveS: 10, username: "vso", password: "t" })
      )
    ).toEqual({
      type: "connect",
      keepaliveS: 10,
      clientId: "",
      username: "vso",
      password: "t",
    })
    // CONNECT 고정 머리글: 0x10 · 프로토콜 이름 MQTT · 판 5 · 깨끗한 시작
    const c = encodeConnect({ keepaliveS: 10 })
    expect([...c.slice(0, 2)]).toEqual([0x10, c.length - 2])
    expect([...c.slice(2, 10)]).toEqual([0, 4, 0x4d, 0x51, 0x54, 0x54, 5, 0x02])
    expect(
      decodeClientPacket(encodeSubscribe(7, ["vso/gen", "vso/state/f1/+"]))
    ).toEqual({
      type: "subscribe",
      packetId: 7,
      filters: ["vso/gen", "vso/state/f1/+"],
    })
    const big = "x".repeat(300) // 남은 길이가 2바이트(varint)
    const p = decodeClientPacket(
      encodePublish({
        topic: "vso/cmd/L1",
        payload: utf8Encode(big),
        packetId: 9,
      })
    )
    expect(p).toMatchObject({
      type: "publish",
      topic: "vso/cmd/L1",
      qos: 1,
      packetId: 9,
    })
    expect(p.type === "publish" && utf8Decode(p.payload)).toBe(big)
  })

  test("R-27(꼴) 받은 바이트가 나뉘어 오거나 여럿이 붙어 와도 패킷으로", () => {
    const a = serverPackets.connack(0, {
      assignedClientIdentifier: "conn-9",
      serverKeepAlive: 10,
      maximumPacketSize: 16384,
    })
    const b = serverPackets.publish("vso/gen", utf8Encode('{"g":1}'), {
      qos: 1,
      packetId: 3,
      retain: true,
    })
    const c = serverPackets.disconnect(0x8b)
    const all = Uint8Array.from([...a, ...b, ...c])
    const d = new PacketDecoder()
    const out = []
    for (const byte of all) out.push(...d.push(Uint8Array.of(byte)))
    expect(out.map((p) => p.type)).toEqual(["connack", "publish", "disconnect"])
    expect(out[0]).toMatchObject({
      reasonCode: 0,
      properties: {
        assignedClientIdentifier: "conn-9",
        serverKeepAlive: 10,
        maximumPacketSize: 16384,
      },
    })
    expect(out[1]).toMatchObject({
      topic: "vso/gen",
      qos: 1,
      packetId: 3,
      retain: true,
    })
    expect(out[2]).toMatchObject({ reasonCode: 0x8b })
    expect(new PacketDecoder().push(all).map((p) => p.type)).toEqual([
      "connack",
      "publish",
      "disconnect",
    ])
  })
})

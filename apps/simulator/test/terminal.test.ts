// 판정 표 밖 [추가] — 단말 자격의 한살이 · 키오스크 권한(D-010 5번) · 붙어 있는 동안 토큰 만료(플랜 3장 3번 「만료」)
// 판정 표 03에 줄이 없어 S 번호를 붙이지 않는다. 키오스크 화면의 판정은 먼저 순서 11번 항목에서 한다
import { describe, expect, test } from "vitest"
import {
  api,
  connect,
  login,
  start,
  sub,
  trialToken,
  tryConnect,
  waitFor,
} from "./helpers.ts"

describe("[추가] 단말 · 키오스크", () => {
  test("[추가] 등록 코드는 한 번만 · 10분 · 갱신 자격으로 새 토큰 · 폐기하면 열린 연결이 곧바로 끊기고 갱신 거절", async () => {
    const { server, clock } = await start()
    const admin = await login(server, "demo-admin")
    const made = await api(server, "/api/admin/terminals", {
      token: admin,
      body: { name: "회의실 C 입구", roomId: "room-c" },
    })
    expect(made.status).toBe(201)
    const code = made.body.registrationCode as string
    const reg = await api(server, "/api/terminal/register", { body: { code } })
    expect(reg.status).toBe(200)
    expect(
      await api(server, "/api/terminal/register", { body: { code } })
    ).toMatchObject({ status: 401, body: { error: "bad_code" } })
    // 다시 내주기 → 새 코드 · 옛 갱신 자격 무효
    const re = await api(
      server,
      `/api/admin/terminals/${(made.body.terminal as { terminalId: string }).terminalId}/reissue`,
      { token: admin, body: {} }
    )
    expect(
      (
        await api(server, "/api/terminal/refresh", {
          body: { refreshCredential: reg.body.refreshCredential },
        })
      ).status
    ).toBe(401)
    // 등록 코드 10분이 지나면 못 씀
    await clock.advance(10 * 60 * 1000 + 1)
    expect(
      (
        await api(server, "/api/terminal/register", {
          body: { code: re.body.registrationCode },
        })
      ).status
    ).toBe(401)
    // 새로 내준 코드로 등록 → 붙음 → 폐기 → 곧바로 끊김(다른 연결은 그대로)
    const re2 = await api(
      server,
      `/api/admin/terminals/${(made.body.terminal as { terminalId: string }).terminalId}/reissue`,
      { token: admin, body: {} }
    )
    const reg2 = await api(server, "/api/terminal/register", {
      body: { code: re2.body.registrationCode },
    })
    const kiosk = await connect(server, reg2.body.token as string)
    const other = await connect(server, await trialToken(server))
    expect(await sub(kiosk, "vso/occupancy/room-c")).toBe(1)
    const refreshed = await api(server, "/api/terminal/refresh", {
      body: { refreshCredential: reg2.body.refreshCredential },
    })
    expect(refreshed.status).toBe(200)
    await api(
      server,
      `/api/admin/terminals/${(made.body.terminal as { terminalId: string }).terminalId}/revoke`,
      { token: admin, body: {} }
    )
    await waitFor(() => kiosk.closed(), "폐기한 단말의 연결이 끊김")
    expect(kiosk.disconnectReason()).toBe(0x98)
    expect(other.client.connected).toBe(true)
    expect(
      await api(server, "/api/terminal/refresh", {
        body: { refreshCredential: reg2.body.refreshCredential },
      })
    ).toMatchObject({
      status: 401,
      body: { message: "단말 등록이 없습니다" },
    })
    expect(await tryConnect(server, refreshed.body.token as string)).toEqual({
      connected: false,
      code: 134,
    })
    // 체험 단말은 시드에 고정 — 폐기할 수 없다
    expect(
      (
        await api(server, "/api/admin/terminals/kiosk-trial/revoke", {
          token: admin,
          body: {},
        })
      ).status
    ).toBe(403)
  })

  test("[추가] 키오스크 자격에는 이름 원문 · 연락처 칸이 없음 · 즉시 예약 30/60분 · 연장 30분 2번 · 그 키오스크가 만든 예약만 취소", async () => {
    const { server } = await start()
    const kiosk = await trialToken(server) // 회의실 B
    const watcher = await connect(server, kiosk)
    await sub(watcher, "vso/reservation/room-b")
    const list = await api(server, "/api/reservations", { token: kiosk })
    const seed = (list.body.reservations as Record<string, unknown>[]).find(
      (r) => r.id === "rsv-seed-2"
    )!
    expect(seed.organizer).toBe("윤○○")
    expect(JSON.stringify(list.body)).not.toContain("내선")
    expect(JSON.stringify(list.body)).not.toContain("윤서진")
    expect(
      (list.body.reservations as { roomId: string }[]).every(
        (r) => r.roomId === "room-b"
      )
    ).toBe(true)
    // 시드 예약(09:30 끝)과 겹쳐 지금은 즉시 예약이 안 됨 · 길이는 30/60만
    expect(
      (
        await api(server, "/api/kiosk/reservations", {
          token: kiosk,
          body: { minutes: 45 },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await api(server, "/api/kiosk/reservations", {
          token: kiosk,
          body: { minutes: 30 },
        })
      ).status
    ).toBe(409)
    // 시드 예약은 이 키오스크가 만든 것이 아니라 취소 못 함
    expect(
      (
        await api(server, "/api/reservations/rsv-seed-2/cancel", {
          token: kiosk,
          body: {},
        })
      ).status
    ).toBe(403)
    // 연장: 30분씩 2번까지
    expect(
      (
        await api(server, "/api/reservations/rsv-seed-2/extend", {
          token: kiosk,
          body: {},
        })
      ).status
    ).toBe(200)
    expect(
      (
        await api(server, "/api/reservations/rsv-seed-2/extend", {
          token: kiosk,
          body: {},
        })
      ).status
    ).toBe(200)
    expect(
      await api(server, "/api/reservations/rsv-seed-2/extend", {
        token: kiosk,
        body: {},
      })
    ).toMatchObject({ status: 409, body: { error: "extend_limit" } })
    // 실시간 예약 알림에도 연락처 · 이름 원문이 없다
    await waitFor(() => watcher.messages.length >= 2, "예약 알림")
    expect(JSON.stringify(watcher.messages)).not.toContain("내선")
    expect(JSON.stringify(watcher.messages)).not.toContain("윤서진")
    // 사람 계정은 이름 · 연락처를 본다
    const adminView = await api(server, "/api/reservations", {
      token: await login(server, "demo-admin"),
    })
    expect(
      (
        adminView.body.reservations as { id: string; organizer: unknown }[]
      ).find((r) => r.id === "rsv-seed-2")?.organizer
    ).toEqual({
      name: "윤서진",
      contact: "내선 2102",
    })
    // 키오스크는 사람 계정 · 관리자 API에 닿지 못한다
    expect(
      (await api(server, "/api/admin/accounts", { token: kiosk })).status
    ).toBe(403)
    expect(
      (
        await api(server, "/api/reservations", {
          token: kiosk,
          body: { roomId: "room-b" },
        })
      ).status
    ).toBe(403)
  })

  test("[추가] 붙어 있는 동안 토큰이 만료되면 서버가 끊음(DISCONNECT 135)", async () => {
    const { server, clock } = await start()
    const c = await connect(server, await login(server, "demo-user"))
    await clock.advance(15 * 60 * 1000 - 1)
    expect(c.closed()).toBe(false)
    await clock.advance(1)
    await waitFor(() => c.closed(), "만료로 끊김")
    expect(c.disconnectReason()).toBe(0x87)
  })
})

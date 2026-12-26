// 판정 표 08 W2-52 — 기기 카드가 열린 동안의 공통 상태 가운데 31(끊김 · 동기화하는 중) · 33(토큰 만료)이 보지 않는 것(엔진 셋)
// (가) 초기화 회차 바뀜 — 카드를 연 채 관리자 초기화 → 카드 안에 「데모가 초기화되었습니다」(페이지 공통 줄이 카드 뒤에 가려도) · 카드는 열린 채
// (나) 권한 바뀜 — 일반 사용자가 공용 기기 카드를 연 채 운영자로 바뀜 → 카드 안에 「권한이 바뀌어 연결을 다시 맺었습니다」 · 카드는 열린 채
// (다) 권한이 바뀌어 그 기기가 사라짐 — 운영자로 연 방 기기 카드가 일반 사용자로 돌아가 범위 밖 → 카드를 닫고 본문 알림 「이 기기를 찾을 수 없습니다」
// (라) 인증 거절 — 카드를 연 채 토큰이 끝나고 새 토큰도 거절(07 W1-42와 같은 법) → 카드를 닫고 07 인증 거절 화면
export const name = "W2-52 카드가 열린 동안 초기화 · 권한 바뀜 · 인증 거절"

const LIGHT = "room-a-light-1"
const SHARED = "lounge-light-1"
const ROOM_B = "room-b-light-1"

/** 열린 기기 카드 안의 그 알림 글 — 없으면 null */
const cardNotice = (page, deviceId, part) =>
  page.evaluate(
    ({ deviceId, part }) =>
      document
        .querySelector(
          `[data-part="device-detail"][data-device="${deviceId}"] [data-part="${part}"]`
        )
        ?.textContent?.replace(/\s+/g, " ")
        .trim() ?? null,
    { deviceId, part }
  )

const cardCount = (page) => page.locator('[data-part="device-detail"]').count()

export async function run(ctx) {
  // ── (가) 초기화 회차 바뀜 ──
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)
  await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
  await ctx.waitFor(
    "W2-52(가) 카드 안 초기화 알림",
    async () =>
      (await cardNotice(page, LIGHT, "card-generation"))?.includes(
        "데모가 초기화되었습니다"
      ) === true,
    { timeout: 20_000 }
  )
  ctx.check(
    /device=room-a-light-1/.test(page.url()),
    `W2-52(가) 초기화 뒤 주소에서 device가 빠짐 — ${page.url()}`
  )

  // ── (나) 권한 바뀜 — 카드는 열린 채 · 카드 안 알림 ──
  // 초기화는 앞 토큰을 지운다 — 새 세대의 관리자 토큰으로
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const user = (await ctx.open()).page
  await ctx.signIn(user, ctx.base, "user")
  await ctx.openControl(user, ctx.base, SHARED)
  ctx.check(
    (await cardNotice(user, SHARED, "card-permission")) === null,
    "W2-52(나) 바꾸기 전에 카드 안 권한 알림이 있음"
  )
  await ctx.api.updateAccount(admin, "demo-user", {
    role: "operator",
    zoneIds: ["z-east"],
  })
  await ctx.waitFor(
    "W2-52(나) 카드 안 권한 알림",
    async () =>
      (await cardNotice(user, SHARED, "card-permission"))?.includes(
        "권한이 바뀌어 연결을 다시 맺었습니다"
      ) === true,
    { timeout: 20_000 }
  )
  await ctx.waitControl(user, 45_000)

  // ── (다) 권한이 바뀌어 그 기기가 사라짐 → 카드를 닫고 본문 알림 ──
  // 운영자가 된 뒤에는 방 기기도 보임 — 그 카드를 연 채 일반 사용자로 되돌림(회의실 B는 예약하지 않은 방 · 범위 밖)
  await ctx.openDevice(user, ROOM_B)
  await ctx.api.updateAccount(admin, "demo-user", { role: "user" })
  await ctx.waitFor(
    "W2-52(다) 사라진 기기 → 카드 닫힘 · 본문 알림",
    async () =>
      (await cardCount(user)) === 0 &&
      // 한 번 읽기 — 없으면 빈 글(locator.innerText는 나타날 때까지 기다려 버린다)
      (
        await user.evaluate(
          () =>
            document.querySelector('[data-part="device-not-found"]')
              ?.textContent ?? ""
        )
      ).includes("이 기기를 찾을 수 없습니다"),
    { timeout: 20_000 }
  )
  const userState = await ctx.api.state(await ctx.tokenOf(ctx.api, "user"))
  ctx.check(
    !userState.devices.some((d) => d.id === ROOM_B),
    "W2-52(다) 일반 사용자 범위에 회의실 B 기기가 남음(시험 전제)"
  )

  // ── (라) 인증 거절 — 카드를 연 채 토큰이 끝나고 새 토큰도 거절 → 카드를 닫고 인증 거절 화면 ──
  await ctx.openControl(page, ctx.base, LIGHT)
  let refused = 0
  await page.route("**/api/login", (route) => {
    refused += 1
    return route.fulfill({
      status: 401,
      contentType: "application/problem+json",
      body: JSON.stringify({
        type: "/problems/unauthorized",
        title: "인증 필요",
        status: 401,
        code: "UNAUTHORIZED",
        detail: "시험이 넣은 401입니다",
      }),
    })
  })
  await ctx.api.shift(15 * 60_000 + 5_000)
  await ctx.waitFor(
    "W2-52(라) 카드 닫힘 · 인증 거절 화면",
    async () =>
      (await cardCount(page)) === 0 &&
      (await page.locator("body").innerText()).includes(
        "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다"
      ),
    { timeout: 30_000 }
  )
  ctx.check(refused >= 1, "W2-52(라) 로그인을 다시 부르지 않음")
  ctx.note(
    `W2-52 (가) 관리자 초기화 · (나) demo-user → 운영자(z-east) · (다) → 일반 사용자(${ROOM_B} 범위 밖) · (라) 시계 +15분 5초 · /api/login 401 ${refused}번`
  )
}

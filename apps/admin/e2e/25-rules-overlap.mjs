// 판정 표 18 AR-23(E2E·크롬 몫) — 영업 시작 규칙과 예약 자동화가 같은 방 같은 때에 겹침(크롬)
// 준비: 회의실 D에 15분 예약(다음 15분 칸 S - E — 먼저 만들어 예약 시작이 먼저 돎) · 시드 영업 시작 규칙 시각을 S(한국 시간)로 고침 · 회의실 D 인원 2(시작 뒤 체크인 — 풀림이 끼지 않게)
// ① S: 영업 시작 켜기와 예약 시작 켜기가 겹침 → 회의실 D 조명 · 냉난방 모두 켜짐 · 예약 시작 기록 · 규칙 실행 기록(회의실 D 칸)이 따로 ·
//    A-4 「마지막 실행」 = 서버 규칙 실행 기록 · A-8 제어 기록(검색 「회의실 D」) = 서버 줄 · 그때 낸 명령은 모두 「켜기」(깜박임 없음) ·
//    상세 「이유」가 줄마다 서버 까닭(영업 시작 · 규칙 이름 / 예약 시작 · 예약 제목)
// ② E - 10분에 인원 0 → E: 예약 종료 끄기와 재실 0명 10분 끄기가 겹침 → 모두 꺼짐 · 예약 종료 기록 · 인원 0 뒤 낸 명령은 모두 「끄기」(다시 켜는 깜박임 없음) ·
//    A-8 줄 = 서버 줄 · 상세 「이유」 = 서버 까닭
// 0명 셈을 이어 재는 동안은 시계를 20초씩 걸어 옮긴다(walkTo — 한 번에 건너뛰면 「알 수 없음」으로 셈이 다시 시작)
export const name = "AR-23 영업 시작 · 예약 자동화 · 재실 0명 겹침"
export const only = "chromium"
// 시드 「영업 시작」 규칙을 켠 채 시작한다(이 모듈은 그 규칙이 예약 시작과 겹쳐 도는 것을 본다)
export const openingRule = true

const ROOM = "room-d"
const ROOM_NAME = "회의실 D"
const TITLE = "겹침 확인 회의"
const MIN = 60_000
const SEOUL = 9 * 3_600_000
const COLS = ["시각", "누가", "기기", "목표", "결과", "구분"]
const RESULT = {
  accepted: "접수됨",
  responded: "응답 받음",
  applied: "반영 확인",
  failed: "실패",
  timedOut: "시간 초과",
  rejected: "거절됨",
}

/** 서울 「HH:MM」 */
const seoulHm = (ms) => new Date(ms + SEOUL).toISOString().slice(11, 16)

/** 서울 날짜 · 시각 수 [월, 일, 시, 분] — 앱 함수가 아니라 ISO 글에서 따로 뽑은 기대 */
const seoulNums = (iso) =>
  new Date(Date.parse(iso) + SEOUL)
    .toISOString()
    .match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
    .slice(1)
    .map(Number)

/** 서버 까닭 → 상세 「이유」 글(계약 값에서 따로 만든 기대) */
function causeText(c) {
  if (c === null) return "없음"
  const title = c.reservationTitle ?? "이름 없음"
  const rule = c.ruleName ?? "이름 없음"
  return {
    start: `예약 시작 · ${title}`,
    end: `예약 종료 · ${title}`,
    release: `예약 자동 해제 · ${title}`,
    emptyOff: `재실 0명 끄기 · ${rule}`,
    openingTime: `영업 시작 · ${rule}`,
  }[c.kind]
}

async function serverRules(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(r.status === 200, `GET /rules → ${r.status}`)
  return { rules: r.body.rules, token }
}

/** 회의실 D 기기 가운데 자동화가 다루는 것(조명 · 냉난방) */
async function roomDevices(ctx) {
  const s = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  return s.devices
    .filter((d) => d.roomId === ROOM && ["light", "hvac"].includes(d.kind))
    .map((d) => ({ id: d.id, power: d.state?.values?.power }))
}

/** A-4 규칙 줄의 「마지막 실행」 칸이 서버 기록과 맞을 때까지(2초 주기 받기) */
async function lastRunMatch(ctx, page, id, where) {
  let cell
  await ctx.waitFor(`${where} A-4 ${id} 마지막 실행 = 서버`, async () => {
    const rule = (await serverRules(ctx)).rules.find((r) => r.id === id)
    if (rule?.lastRun == null) throw new Error(`${id} 서버 실행 기록 없음`)
    const row = (await ctx.adminRows(page, "rules-table")).find(
      (r) => r.id === id
    )
    cell = row?.cells?.["마지막 실행"]
    if (cell === undefined) throw new Error(`${id} 넓은 표 줄이 아님`)
    const [m, d, h, mi] = seoulNums(rule.lastRun.at)
    const got = cell.match(/(\d+)월 (\d+)일 (오전|오후) (\d+):(\d{2})/)
    const got24 =
      got === null
        ? undefined
        : [
            +got[1],
            +got[2],
            (+got[4] % 12) + (got[3] === "오후" ? 12 : 0),
            +got[5],
          ]
    if (JSON.stringify(got24) !== JSON.stringify([m, d, h, mi]))
      throw new Error(`「${cell}」 · 서버 서울 ${m}/${d} ${h}:${mi}`)
    const changed = rule.lastRun.rooms.filter(
      (x) => x.commands.length > 0
    ).length
    const want =
      changed === 0
        ? "바꾼 기기 없음"
        : `방 ${changed}곳 ${rule.power === "on" ? "켬" : "끔"}`
    if (!cell.includes(want)) throw new Error(`「${cell}」에 「${want}」 없음`)
    return true
  })
  return cell
}

/** A-8 검색 「회의실 D」 줄 = 서버의 회의실 D 줄(시각 · 누가 · 기기 · 목표 · 결과 · 구분) — 결과가 서버를 따라올 때까지 */
async function logMatch(ctx, page, where) {
  let last
  await ctx.waitFor(`${where} A-8 회의실 D 줄 = 서버`, async () => {
    const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/control-log", {
      token: await ctx.tokenOf(ctx.api, "admin"),
    })
    // 검색은 기기 이름 · 누가 · 이유 글에 「회의실 D」가 든 줄 — 자동화가 다루는 회의실 D 기기 줄과 같다(예약 제목 · 규칙 이름에 방 이름 없음)
    last = r.body.entries.filter((e) => e.roomId === ROOM)
    const rows = await ctx.adminRows(page, "control-log-table")
    if (rows.length !== last.length)
      throw new Error(`줄 ${rows.length} · 서버 ${last.length}`)
    for (const [i, e] of last.entries()) {
      const row = rows[i]
      if (row.id !== e.id) throw new Error(`${i}번 줄 ${row.id} · 서버 ${e.id}`)
      if (row.cells === null) throw new Error(`${e.id} 넓은 표 줄이 아님`)
      if (JSON.stringify(Object.keys(row.cells)) !== JSON.stringify(COLS))
        throw new Error(`머리 ${Object.keys(row.cells).join(" · ")}`)
      const want = {
        시각: ctx.hms(e.at),
        누가: "자동화",
        목표: e.target.power === "on" ? "켜기" : "끄기",
        결과: RESULT[e.result],
        구분: "자동화",
      }
      for (const [k, v] of Object.entries(want))
        if (row.cells[k] !== v)
          throw new Error(`${e.id} ${k} 「${row.cells[k]}」 · 서버 「${v}」`)
      if (!row.cells["기기"].startsWith(ROOM_NAME))
        throw new Error(`${e.id} 기기 「${row.cells["기기"]}」`)
    }
    return true
  })
  return last
}

const drawer = (page) => page.locator('[data-part="control-log-drawer"]')

/** 줄마다 상세를 열어 「이유」가 서버 까닭과 같은지(까닭 갈래마다 한 줄씩) */
async function causesMatch(ctx, page, entries, where) {
  const seen = new Set()
  for (const e of entries) {
    const key = JSON.stringify(e.cause)
    if (seen.has(key)) continue
    seen.add(key)
    await page.goto(`${ctx.base}/control-log?entry=${encodeURIComponent(e.id)}`)
    await ctx.waitAdmin(page)
    await drawer(page).waitFor()
    const want = causeText(e.cause)
    await ctx.waitFor(`${where} 상세 이유 「${want}」`, async () => {
      const d = (await drawer(page).innerText()).replace(/\s+/g, " ")
      if (!d.includes(`이유 ${want}`))
        throw new Error(`${e.id} 상세에 「이유 ${want}」 없음 — ${d}`)
      return true
    })
    await page.keyboard.press("Escape")
    await drawer(page).waitFor({ state: "detached" })
  }
  return [...seen].length
}

async function searchRoom(page) {
  const search = page
    .locator('[data-part="control-log-search"]')
    .getByRole("searchbox")
  await search.fill(ROOM_NAME)
  await search.focus()
  await page.keyboard.press("Enter")
}

export async function run(ctx) {
  // 앞으로 옮길 시간(예약 칸까지 30분 남짓 + 15분) 안에 매일 04:00 되돌림이 끼면 먼저 지나 둔다
  await ctx.clearDailyReset(ctx.api, 90)
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const S = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 20 * MIN)
  const E = S + 15 * MIN

  // ── 준비 — 회의실 D 예약 S - E · 영업 시작 규칙 시각을 S로 · 인원 2 ──
  // 예약을 먼저 만든다 — 같은 때의 작업은 건 차례대로 돌아 예약 시작이 먼저 켜고, 영업 시작은 이미 켜진 기기를 만난다
  // (영업 시작이 목표 상태가 아니라 뒤집기면 여기서 끈다 — 위반 주입)
  const rsv = (
    await ctx.api.reserve(admin, {
      roomId: ROOM,
      title: TITLE,
      startAt: ctx.seoulIso(S),
      endAt: ctx.seoulIso(E),
    })
  ).reservation
  const { rules } = await serverRules(ctx)
  const opening = rules.find((r) => r.id === "rule-opening")
  ctx.check(
    opening?.enabled === true && opening.roomIds.includes(ROOM),
    `AR-23 준비 — 시드 영업 시작 규칙이 켜져 있지 않거나 회의실 D가 없음 — ${JSON.stringify(opening)}`
  )
  const moved = await ctx.adminCall(
    ctx.sim.simUrl,
    "PUT",
    "/rules/rule-opening",
    {
      token: admin,
      key: crypto.randomUUID(),
      body: {
        revision: opening.revision,
        name: opening.name,
        condition: { kind: "openingTime", time: seoulHm(S) },
        roomIds: opening.roomIds,
        kinds: opening.kinds,
      },
    }
  )
  ctx.check(
    moved.status === 200,
    `AR-23 준비 — 영업 시작 시각을 ${seoulHm(S)}로 → ${moved.status}`
  )
  await ctx.api.setPeople(ROOM, 2)
  const devices = (await roomDevices(ctx)).map((d) => d.id)
  ctx.check(
    devices.length >= 2,
    `AR-23 준비 — 회의실 D 조명 · 냉난방 ${devices.join(" · ")}`
  )

  const { page } = await ctx.open()
  await ctx.adminSignIn(page, ctx.base, "admin", "/rules")

  // ── ① S — 영업 시작 켜기 · 예약 시작 켜기가 겹침 ──
  await ctx.shiftTo(ctx.api, S + 1000)
  await ctx.waitRecords(ctx.api, rsv.id, 1)
  for (const id of devices) await ctx.waitPower(ctx.api, id, "on")
  // 체크인(시작 뒤 첫 재실 보고) — 없으면 S + 10분 풀림이 끼어 기기를 끈다(waitCheckedIn 설명)
  await ctx.waitCheckedIn(ctx.api, rsv.id)
  const started = (await ctx.reservationNow(ctx.api, rsv.id)).automation
  const startEntry = started.find((a) => a.kind === "start")
  const openRun = (await serverRules(ctx)).rules.find(
    (r) => r.id === "rule-opening"
  ).lastRun
  const openRoom = openRun?.rooms.find((x) => x.roomId === ROOM)
  ctx.check(
    startEntry !== undefined &&
      openRun !== null &&
      openRoom !== undefined &&
      // 같은 때 — 두 작업이 같은 시계 걸음(S를 지난 첫 때)에서 돎
      Date.parse(startEntry.at) >= S &&
      Date.parse(openRun.at) === Date.parse(startEntry.at),
    `AR-23 ① 기록이 따로 남지 않음 — 예약 ${JSON.stringify(startEntry)} · 규칙 ${JSON.stringify(openRun)}`
  )
  // 두 기록을 합치면 회의실 D 기기마다 「켜짐」 명령 또는 「그대로 둠」이 있다(빠진 기기 없음 · 끄는 명령 없음)
  const onCmds = [...startEntry.commands, ...openRoom.commands]
  ctx.check(
    onCmds.every((c) => c.power === "on") &&
      devices.every(
        (id) =>
          onCmds.some((c) => c.deviceId === id) ||
          (startEntry.kept.includes(id) && openRoom.kept.includes(id))
      ),
    `AR-23 ① 명령 ${JSON.stringify(onCmds)} · 예약 그대로 ${JSON.stringify(startEntry.kept)} · 규칙 그대로 ${JSON.stringify(openRoom.kept)}`
  )
  const openCell = await lastRunMatch(ctx, page, "rule-opening", "AR-23 ①")

  await ctx.goAdmin(page, "/control-log")
  await searchRoom(page)
  const first = await logMatch(ctx, page, "AR-23 ①")
  ctx.check(
    first.length > 0 &&
      first.every((e) => e.target.power === "on") &&
      devices.every((id) => first.some((e) => e.deviceId === id)),
    `AR-23 ① 제어 기록 — 켜기만 · 기기마다 — ${JSON.stringify(first.map((e) => [e.deviceId, e.target, e.cause?.kind]))}`
  )
  const causes1 = await causesMatch(ctx, page, first, "AR-23 ①")

  // ── ② E - 10분에 인원 0 → E에 예약 종료 끄기 · 재실 0명 10분 끄기가 겹침 ──
  await ctx.shiftTo(ctx.api, E - 10 * MIN - 2000)
  await ctx.settleRoom(ctx.api, ROOM)
  const zeroFrom = await ctx.serverNow(ctx.api)
  await ctx.api.setPeople(ROOM, 0)
  await ctx.waitFor("AR-23 ② 인원 0 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "absent" && o.count === 0
  })
  await ctx.walkTo(ctx.api, E + 3000)
  for (const id of devices) await ctx.waitPower(ctx.api, id, "off")
  const ended = await ctx.waitFor("AR-23 ② 예약 종료 기록", async () => {
    const r = await ctx.reservationNow(ctx.api, rsv.id)
    return r?.automation.some((a) => a.kind === "end") ? r.automation : false
  })
  // 기록의 때는 시계 걸음이 E를 지난 때 — 상한은 기록을 본 뒤 읽은 서버 시각
  const seenEnd = await ctx.serverNow(ctx.api)
  const endEntry = ended.find((a) => a.kind === "end")
  const emptyEntry = ended.find((a) => a.kind === "emptyOff")
  ctx.check(
    Date.parse(endEntry.at) >= E &&
      Date.parse(endEntry.at) <= seenEnd &&
      [...endEntry.commands, ...(emptyEntry?.commands ?? [])].every(
        (c) => c.power === "off"
      ),
    `AR-23 ② 예약 종료 기록 ${JSON.stringify(endEntry)} · 0명 끄기 기록 ${JSON.stringify(emptyEntry)}`
  )
  await ctx.goAdmin(page, "/control-log")
  await searchRoom(page)
  const all = await logMatch(ctx, page, "AR-23 ②")
  const after = all.filter((e) => Date.parse(e.at) >= zeroFrom)
  ctx.check(
    after.length > 0 &&
      after.every((e) => e.target.power === "off") &&
      devices.every((id) => after.some((e) => e.deviceId === id)) &&
      all.filter((e) => Date.parse(e.at) < zeroFrom).length === first.length,
    `AR-23 ② 인원 0 뒤 제어 기록 — 끄기만 · 기기마다 — ${JSON.stringify(after.map((e) => [e.deviceId, e.target, e.cause?.kind]))}`
  )
  const causes2 = await causesMatch(ctx, page, after, "AR-23 ②")
  // 재실 0명 끄기가 명령을 냈으면 그 규칙 실행 기록(회의실 D 칸)이 따로 있고 A-4 「마지막 실행」이 그 기록이다.
  // 종료와 같은 시계 걸음에 돌면 예약이 끝난 뒤라 예약 실행 기록에는 붙지 않는다(진행 중 예약이 없음) — 규칙 실행 기록 · 제어 기록 까닭에만
  let emptyCell = "명령 없음(종료가 먼저 끔)"
  if (after.some((e) => e.cause?.kind === "emptyOff")) {
    await ctx.goAdmin(page, "/rules")
    const emptyRun = (await serverRules(ctx)).rules.find(
      (r) => r.id === "rule-empty"
    ).lastRun
    const emptyRoom = emptyRun?.rooms.find((x) => x.roomId === ROOM)
    ctx.check(
      emptyRoom !== undefined &&
        emptyRoom.commands.length > 0 &&
        emptyRoom.commands.every((c) => c.power === "off"),
      `AR-23 ② 0명 끄기 줄은 있는데 규칙 실행 기록에 회의실 D 칸이 없음 — ${JSON.stringify(emptyRun)}`
    )
    emptyCell = await lastRunMatch(ctx, page, "rule-empty", "AR-23 ②")
  }
  ctx.note(
    `AR-23 S ${ctx.hms(ctx.seoulIso(S))} 마지막 실행 「${openCell}」 · ① 켜기 ${first.length}줄(까닭 ${causes1}갈래 — ${[...new Set(first.map((e) => e.cause?.kind))].join(" · ")}) · ` +
      `② 인원 0 ${ctx.hms(ctx.seoulIso(zeroFrom))} → 끄기 ${after.length}줄(까닭 ${causes2}갈래 — ${[...new Set(after.map((e) => e.cause?.kind))].join(" · ")}) · ` +
      `예약 종료 ${ctx.hms(endEntry.at)} 「${endEntry.note}」 · 예약에 붙은 0명 끄기 ${emptyEntry ? ctx.hms(emptyEntry.at) : "없음"} · 0명 규칙 마지막 실행 「${emptyCell}」`
  )
  await ctx.api.setPeople(ROOM, null)
}

// 판정 표 08 W2-15 · W2-21 · W2-22 — 응답 · 보고의 순서가 뒤바뀜(엔진 셋 +3폭)
// W2-15 · W2-21 reorder(다음 명령 둘의 순서 바꿈): 「켜기」 → 곧 「끄기」 → 기기는 끄기를 먼저 적용 · 보고(순번 n+1) → 앞 명령(켜기 · n)은 그 보고로 반영 확인
//   D-068 — 기기 카드의 전원 Switch는 명령이 끝날 때까지 진행 중이라 같은 카드에서 곧 「끄기」를 낼 수 없다 → 「끄기」는 다른 관리자 창의 방 카드 「모두 끄기」로
//   (승인 방식 — appliedSeq ≥ 내 순번) + 성공 + 경고 「뒤 명령이 결과를 덮었습니다」 · 기기가 늦게 낸 앞 명령 응답(superseded)은 끝난 명령이라 기록만 ·
//   명령마다 자기 응답으로만 바뀜(뒤 명령의 진행 표시를 앞 응답이 바꾸지 않음) · 끝 표시 꺼짐
// W2-22 late-old-report: 「켜기」 반영 뒤 옛 「켜짐」 보고를 5초 뒤 다시 보냄 → 「끄기」 반영 → 시험 시계를 5.5초 옮겨 옛 보고가 나가게 함 →
//   서버가 거절(S-21) · 표시는 꺼짐에서 되돌아가지 않음. 「옛 보고 뒤의 메시지가 화면에 닿았다」는 같은 연결로 넣은 다른 기기 값이 그려진 것으로 확인(장벽)
export const name = "W2-15 · W2-21 · W2-22 순서 바뀜"

const LIGHT = "room-a-light-1"
const ENV = "room-a-env"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)

  // ── W2-15 · W2-21 ──
  await ctx.injectFault(ctx.api, LIGHT, "reorder")
  const other = (await ctx.open()).page
  await ctx.signIn(other, ctx.base, "admin")
  await ctx.openControl(other, ctx.base)
  await ctx.openRoomCard(other, "room-a")
  await ctx.watchControl(page, LIGHT)
  await ctx.flipPower(page, "on")
  const first = await ctx.waitFor("W2-15 켜기 명령", async () => {
    const c = await ctx.latestCommand(page)
    return c?.text.startsWith("켜기") ? c : false
  })
  await other.locator('[data-part="room-off"]').click()
  // 뒤 명령(다른 창 · 이 기기 줄)의 진행 — 앞으로만(보냄 … 반영 확인) · 앞 명령 응답으로 실패 · 다른 상태가 끼지 않음
  const order = ["sent", "accepted", "responded", "applied"]
  const seq2 = []
  const second = await ctx.waitFor(
    "W2-15 뒤 명령(모두 끄기) 반영 확인",
    async () => {
      const row = await other.evaluate((id) => {
        const el = document.querySelector(
          `[data-part="room-row"][data-device="${id}"]`
        )
        return el === null
          ? null
          : {
              status: el.getAttribute("data-status"),
              commandId: el.getAttribute("data-command"),
              text:
                el
                  .querySelector('[data-part="room-row-progress"]')
                  ?.textContent?.trim() ?? "",
            }
      }, LIGHT)
      if (row?.status && seq2.at(-1) !== row.status) seq2.push(row.status)
      return row?.status === "applied" ? row : false
    }
  )
  ctx.check(second.text.startsWith("끄기"), `W2-15 뒤 명령 글 — ${second.text}`)
  await ctx.waitFor("W2-21 앞 명령도 반영 확인(덮음)", async () => {
    const rows = await ctx.historyRows(page)
    const a = rows.find((r) => r.commandId === first.commandId)
    return a?.status === "applied" && a.text.includes("나중 명령이 적용됨")
      ? rows
      : false
  })
  const idx2 = seq2.map((st) => order.indexOf(st))
  ctx.check(
    idx2.every((v, i) => v >= 0 && (i === 0 || v >= idx2[i - 1])),
    `W2-15 뒤 명령 진행이 앞뒤로 흔들림 — ${seq2.join(",")}`
  )
  await other.context().close()
  const server = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(
    server.state.values.power === "off" &&
      (await ctx.shownPower(page, LIGHT)).detail === "off",
    "W2-15 끝 기기 표시가 꺼짐이 아님"
  )
  // 앞 명령이 가장 새 명령일 때의 얼럿은 단위 시험(model.test W2-21) — 화면에서는 기록 줄 글로 본다
  const faultLog = (
    await (
      await fetch(`${ctx.sim.simUrl}/api/faults`, {
        headers: {
          authorization: `Bearer ${await ctx.tokenOf(ctx.api, "admin")}`,
        },
      })
    ).json()
  ).log.filter((e) => e.deviceId === LIGHT)
  ctx.check(
    faultLog.some((e) => e.step.kind === "reorder" && /↔/.test(e.condition)),
    `W2-15 순서가 실제로 바뀌지 않음 — ${JSON.stringify(faultLog)}`
  )
  await ctx.wide(ctx, page, "W2-21 뒤 명령이 결과를 덮음")

  // ── W2-22 늦은 옛 보고 ──
  await ctx.powerFor(page, "on")
  await ctx.waitFor(
    "W2-22 켜짐 보고가 서버에 있음",
    async () =>
      (await ctx.deviceNow(ctx.api, LIGHT)).state.values.power === "on"
  )
  await ctx.injectFault(ctx.api, LIGHT, "late-old-report")
  await ctx.powerFor(page, "off")
  const offState = await ctx.deviceNow(ctx.api, LIGHT)
  await ctx.watchControl(page, LIGHT)
  await ctx.api.shift(5_500)
  // 장벽 — 옛 보고 뒤에 넣은 다른 기기 값이 그려질 때까지(같은 연결 · 차례대로 옴)
  await ctx.api.setValues(ENV, { temperature: 29.9 })
  await ctx.waitFor("W2-22 장벽 값이 그려짐", async () =>
    (await ctx.markerName(page, ENV)).includes("29.9")
  )
  const after = await ctx.deviceNow(ctx.api, LIGHT)
  const flips = (await ctx.watched(page)).filter(
    (s) => s.detail === "on" || s.plan === "on"
  )
  ctx.check(
    flips.length === 0,
    `W2-22 옛 보고로 표시가 켜짐으로 되돌아감 — ${JSON.stringify(flips[0])}`
  )
  ctx.check(
    after.state.values.power === "off" &&
      after.state.stateVersion >= offState.state.stateVersion,
    `W2-22 서버 상태 — ${after.state.values.power} · 버전 ${offState.state.stateVersion} → ${after.state.stateVersion}`
  )
  const log22 = (
    await (
      await fetch(`${ctx.sim.simUrl}/api/faults`, {
        headers: {
          authorization: `Bearer ${await ctx.tokenOf(ctx.api, "admin")}`,
        },
      })
    ).json()
  ).log.filter((e) => e.step.kind === "lateOldReport")
  ctx.note(
    `W2-15 · W2-21 장애 기록 ${faultLog.map((e) => e.condition).join(" / ")} · W2-22 ${log22.map((e) => e.condition).join(" / ")} · 시계 +5.5초 뒤 표시 꺼짐 그대로`
  )
}

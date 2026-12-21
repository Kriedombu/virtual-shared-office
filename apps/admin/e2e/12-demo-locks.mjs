// 판정 표 10 AD-34 · AD-48 — 데모 모드(공개 데모 배포 꼴)의 잠금(크롬)
// 이 모듈은 simulator를 DEMO_MODE=1(검토 모드 끔 — 둘을 함께 켜면 멈춤)로 띄우고 admin 데모 배포 빌드(vite --mode demo · dist-demo)를 쓴다.
// 시험 약속(/api/review/*)이 없으므로 실행기가 앞에서 simulator를 다시 띄워 처음 상태로 시작한다
// AD-34 시드 계정 권한 저장 → 403 DEMO_LOCKED → 화면이 problem detail(이유 + 다음에 할 일)을 그대로 · 값 그대로 · 문구 둘(AD-13)은 그대로(사람이 정할 것 6)
// AD-48 체험 단말은 두 단추가 잠기고 「체험 단말은 초기 데이터에 고정되어 폐기하거나 재발급할 수 없습니다」 · REST 직접 → 403 DEMO_LOCKED · 바뀌지 않음
export const name = "AD-34 · AD-48 데모 모드 잠금"
export const only = "chromium"
export const simEnv = { DEMO_MODE: "1", REVIEW_MODE: "0" }

export async function run(ctx) {
  const base = ctx.bases.adminDemo
  const { page } = await ctx.open()
  await ctx.adminSignIn(page, base, "admin", "/users")
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const before = await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/accounts", {
    token: admin,
  })
  const opBefore = before.body.accounts.find(
    (a) => a.userId === "demo-operator"
  )

  // ── AD-34 시드 계정 저장 → 403 DEMO_LOCKED ──
  await ctx.goAdmin(page, "/users", "?user=demo-operator")
  const section = page.locator('[data-part="role-section"]')
  await section.getByRole("button", { name: "역할 · 담당 구역 수정" }).click()
  const west = section.getByRole("checkbox", { name: "서쪽 구역", exact: true })
  await west.locator("xpath=ancestor::label[1]").click()
  await ctx.waitFor("AD-34 서쪽 구역 켬", () => west.isChecked())
  const saved = page.waitForResponse(
    (r) =>
      /\/api\/admin\/accounts\/demo-operator$/.test(r.url()) &&
      r.request().method() === "PATCH"
  )
  await section.getByRole("button", { name: "저장", exact: true }).click()
  const res = await saved
  const problem = await res.json()
  ctx.check(
    res.status() === 403 && problem.code === "DEMO_LOCKED",
    `AD-34 응답 ${res.status()} ${problem.code}`
  )
  await ctx.waitFor("AD-34 problem detail 그대로", async () => {
    const t = (await section.innerText()).replace(/\s+/g, " ")
    return (
      t.includes("이 사용자의 권한을 바꿀 수 없습니다") &&
      t.includes(problem.detail.replace(/\s+/g, " "))
    )
  })
  const after = await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/accounts", {
    token: admin,
  })
  ctx.check(
    JSON.stringify(
      after.body.accounts.find((a) => a.userId === "demo-operator")
    ) === JSON.stringify(opBefore),
    "AD-34 데모 잠금인데 값이 바뀜"
  )
  const text = await ctx.bodyText(page)
  for (const line of ctx.CHANGES_NOTE)
    ctx.check(text.includes(line), `AD-34 문구 둘이 사라짐 — ${line}`)
  await ctx.wide(ctx, page, "AD-34 데모 잠금")
  ctx.note(
    `AD-34 DEMO_MODE=1 · PATCH demo-operator → ${res.status()} ${problem.code} 「${problem.detail}」`
  )

  // ── AD-48 체험 단말 ──
  await ctx.goAdmin(page, "/terminals", "?terminal=kiosk-trial")
  for (const part of ["revoke-open", "reissue-open"])
    ctx.check(
      await ctx.isLocked(page.locator(`[data-part="${part}"]`)),
      `AD-48 데모 배포인데 ${part}가 열림`
    )
  ctx.check(
    (
      await page.locator('[data-part="terminal-lock-reason"]').innerText()
    ).includes(
      "체험 단말은 초기 데이터에 고정되어 폐기하거나 재발급할 수 없습니다"
    ),
    "AD-48 잠금 글"
  )
  await ctx.wide(ctx, page, "AD-48 체험 단말 잠금")
  const rest = []
  for (const op of ["revoke", "reissue"]) {
    const r = await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      `/admin/terminals/kiosk-trial/${op}`,
      {
        token: admin,
        key: `ad48-${op}-${Date.now()}`,
      }
    )
    ctx.check(
      r.status === 403 && r.body?.code === "DEMO_LOCKED",
      `AD-48 REST ${op} ${r.status} ${r.body?.code}`
    )
    rest.push(`${op} ${r.status} ${r.body?.code}`)
  }
  const trial = (
    await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/terminals", {
      token: admin,
    })
  ).body.terminals.find((t) => t.terminalId === "kiosk-trial")
  ctx.check(trial.revoked === false, "AD-48 데모 잠금인데 체험 단말이 바뀜")
  ctx.note(
    `AD-48 데모 배포 빌드 — 두 단추 잠김 · REST 직접 ${rest.join(" · ")} · 체험 단말 그대로`
  )
}

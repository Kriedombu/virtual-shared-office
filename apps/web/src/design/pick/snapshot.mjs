// 시안 고르기 쪽(S5 · 개발 전용)의 임시 원고 — 모의 서버 시드를 한 번 떠서 office.json으로 둔다(로렘 대신 업종 글 · 안끼리 같은 내용)
// 실행: 레포 루트에서 `node apps/web/src/design/pick/snapshot.mjs` — 서버는 이 스크립트 안에서 띄우고 끝나면 닫는다
// 이상 목록이 비지 않게 시험 약속으로 기기 값 둘 · 방 인원 둘만 바꾼다(검토 모드 — 시드 규칙 그대로)
import { writeFileSync } from "node:fs"
import { startSimulator } from "../../../../../scripts/lib/flow-env.mjs"

const sim = await startSimulator(0)
const api = (path, init = {}) =>
  fetch(`${sim.url}/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  }).then(async (r) => {
    if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`)
    return r.json()
  })

try {
  await new Promise((r) => setTimeout(r, 3000))
  await api("/review/devices/room-c-env/values", {
    method: "POST",
    body: JSON.stringify({ values: { temperature: 29.4 } }),
  })
  await api("/review/devices/room-a-outlet-2/values", {
    method: "POST",
    body: JSON.stringify({ values: { watts: 1480 } }),
  })
  await api("/review/rooms/room-a/people", {
    method: "POST",
    body: JSON.stringify({ count: 4 }),
  })
  await api("/review/rooms/room-c/people", {
    method: "POST",
    body: JSON.stringify({ count: 2 }),
  })
  await new Promise((r) => setTimeout(r, 2000))
  const { token } = await api("/login", {
    method: "POST",
    body: JSON.stringify({ userId: "demo-admin" }),
  })
  const auth = { headers: { authorization: `Bearer ${token}` } }
  const [state, reservations, accounts, terminals, faults] = await Promise.all(
    [
      "/state",
      "/reservations",
      "/admin/accounts",
      "/admin/terminals",
      "/faults",
    ].map((p) => api(p, auth))
  )
  const out = new URL("./office.json", import.meta.url)
  writeFileSync(
    out,
    JSON.stringify(
      { state, reservations, accounts, terminals, faults },
      null,
      2
    ) + "\n"
  )
  console.log(
    `임시 원고를 떴습니다 — 기기 ${state.devices.length} · 방 ${state.rooms.length}`
  )
} finally {
  await sim.stop()
}

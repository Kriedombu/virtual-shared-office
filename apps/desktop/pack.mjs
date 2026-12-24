// 묶기 — `node pack.mjs package`(앱 폴더) · `node pack.mjs make`(설치 파일 — zip). 설정은 forge.config.js
// Forge API(@electron-forge/core)로 부른다. Forge CLI는 pnpm의 기본 node-linker(isolated)를 보면 멈춘다(「node-linker must be "hoisted"」) —
// 그 검사는 node_modules를 앱에 옮겨 적을 때의 문제를 막는 것인데, 이 앱은 node_modules를 넣지 않고(forge.config.js ignore) 실행 의존도 없다.
// 모노레포 전체의 node-linker를 바꾸지 않으려고 API로 부른다(검증 기록 12 §13)
// 환경 변수: VSO_DESKTOP_KIOSK_URL(필수 — 묶은 앱의 허용 출처 https) · VSO_DESKTOP_PACK(release 기본 · test)
// 묶은 앱은 dist-pack/<갈래>/에 · 끝에 만든 경로를 JSON 한 줄로 찍는다. 서명 · 공증은 하지 않는다
import { api } from "@electron-forge/core"

const what = process.argv[2]
const dir = import.meta.dirname
if (what === "package") {
  const out = await api.package({ dir, interactive: false })
  // Forge 8 결과 칸은 packagedPath(하나) — 앞서 packagedPaths를 읽어 모든 운영체제에서 [null]이 찍혔다(Windows 결과 §5-5 · 형 검사에 넣어 막음)
  console.log(JSON.stringify({ packaged: out.map((r) => r.packagedPath) }))
} else if (what === "make") {
  const out = await api.make({ dir, interactive: false })
  console.log(JSON.stringify({ made: out.flatMap((r) => r.artifacts) }))
} else {
  console.error("쓰는 법: node pack.mjs package | make")
  process.exit(2)
}

# virtual-shared-office — 레포 규칙

가상 공유오피스 IoT 기기 관제 데모의 pnpm 모노레포다. 지원자 개인 데모이고 공개 레포다.
결정과 근거는 `docs/decisions.md`, 항목마다의 판정 표는 `docs/judgement/`에 있다.

## 구조와 의존 규칙

```
apps/web ──┐
apps/admin ├──> ui · api(. 와 ./hooks) · realtime(./browser · ./sim) · core · kriedombu-ui
apps/kiosk ┘
apps/mobile    ──> core · realtime(react-native 조건) · tokens · api(. 만)
apps/simulator ──> core
apps/desktop   ──> (패키지 없음 — kiosk 주소를 띄우는 껍데기)

packages/realtime ──> core
packages/api      ──> core          (react · @tanstack/react-query는 peer — ./hooks만 씀)
packages/ui       ──> tokens        (react · react-dom · kriedombu-ui는 peer)
packages/core · tokens               (React에 기대지 않음)

개발 의존: packages/config ──> 모든 앱 · 패키지(ESLint · TypeScript · 웹 CSS 순서)
```

- `contract/`(레포 루트)는 패키지가 아니라 파일이다 — 모의 기기 서버 계약 `contract/openapi.yaml` · 변경 기록 `CHANGELOG.md` · 잠금 `lock.json`. simulator(서버 — enum 견줌)와 packages/api(프론트 — 타입 뽑기)가 함께 읽고, 의존 규칙(apps → packages)에 걸리지 않는다. 고치는 절차는 `packages/api/CLAUDE.md` 「계약 바꾸기」

- 실행 의존은 apps → packages만. packages끼리는 ui → tokens, realtime → core, api → core만. 앱끼리는 서로 가져다 쓰지 않는다
- packages/core · realtime · tokens · api(`.` 진입점)는 React와 Node 내장 모듈에 기대지 않는다 — 린트가 막는다(D-004)
- React 판은 앱마다 자기 것: 웹 앱 셋은 19.2.8(pnpm catalog `web`), 모바일은 Expo SDK 58이 고른 판. 루트 `overrides`로 React를 묶지 않는다. React를 peer로 두는 패키지(api · ui)는 개발 의존에 catalog `web` 판을 둔다(D-002)
- api는 진입점 둘: `.`(React 없는 REST 클라이언트 — 웹 · 모바일) · `./hooks`(TanStack Query 훅 — 웹 앱 셋만). 모바일은 `./hooks`를 가져다 쓰지 않는다 — 번들 검사가 막는다
- realtime은 어댑터를 진입점으로 나눈다: `./browser` · `./native` · `./sim`. `.`의 조건 순서는 types → react-native → browser → default. 웹 번들에 `./native`가 섞이면 번들 검사가 막는다
- 여러 패키지에 걸친 변경은 packages를 먼저 고치고 시험을 통과시킨 뒤 apps로 넘어간다
- 폴더마다 `CLAUDE.md`가 역할 · 가져다 써도 되는 패키지 · 건드리면 안 되는 폴더를 적는다

## 디자인

- 부품 · 색 · 글꼴 · 간격은 kriedombu-ui가 정한다. 앱이 고르는 것은 테마 하나 · 밀도 하나 · 배치뿐이다. 앱 CSS로 패키지 부품을 덮지 않는다
- 웹 앱 CSS 순서는 `packages/config/web.css`(레이어 → HeroUI → 패키지) 뒤에 테마 → 앱 CSS
- 화면 문구는 합니다체로 쓰고 앱마다 `src/messages.ts` 한 파일에 모은다. 범위는 하이픈(`1-3`)으로 적는다

## 공개 레포 가드

- 검사 규칙은 `scripts/guard/guard.mjs` 한 벌이다. 훅 셋(`.githooks/`)과 CI가 같은 스크립트를 부르고 입력만 다르다
- 레포를 받은 뒤 한 번: `git config --local core.hooksPath .githooks` · `git config --local guard.wordlist <레포 밖 금지어 목록 파일>` · `git config --local user.email <GitHub noreply 메일>`(기기마다 — 전역 메일로 커밋되면 가드가 막는다 · D-109)
- 금지어 목록은 레포 밖에만 둔다. 목록의 낱말을 레포 파일 · 시험 자료 · 커밋 메시지 · 로그에 옮겨 적지 않는다. 시험은 합성 낱말로 한다
- 레포 안에 절대 경로(사용자 홈 등) · 이메일 · 전화번호를 쓰지 않는다. 그런 꼴이 필요한 시험 자료는 실행할 때 이어 붙여 만든다
- 훅을 건너뛰지 않는다(`--no-verify` 금지)

## 게이트

| 명령                | 무엇                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm gate:fast`    | 형 검사 · 린트(`--max-warnings 0`) · 서식 검사 · README 차례(`check:readme` — 판정 표 13 DR-28) · kriedombu-ui 검사(`check:kui` — 2초 · D-106) · 시험(가드 자체 시험 · 배포 설정 · 깨워 두기 · README 차례 · 측정 도구 패킷 읽기 시험 + workspace마다 vitest)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `pnpm gate`         | gate:fast + 감사 + 계약 타입(`check:contract`) · 판정 표 잠금(`check:lock`) + 웹 앱 셋 빌드 + 모바일 내보내기(ios · android · web) + 번들 한 벌 검사 + 진입점 경계 검사 + 모바일 웹 내보내기 화면 39(`check:mobile-web` — 실제 simulator · 상태 화면 · 가로 넘침 · 누르는 자리 · 줄 여백 · 라이브 영역 · axe · 두 번 누름) + 모바일 값 파일 다시 뽑아 견줌(`check:tokens` — 다시 만들기 `tokens:build` · D-050) + kriedombu-ui `check` · `render` + 부품 견본 쪽(`check:ui` — 3폭 × 라이트 · 다크 · axe · 키보드 · 간격 대조) + 대량 성능 되돌아감 검사(`check:perf` — 1,000대 · 30초 · 받음 → 그려짐 p95 · 긴 작업 최대 · 판정 표 17 PF-35 · D-111) + 일반 실행 시험 약속 404(`check:review-off`) + 화면 흐름 E2E(`check:flow:<엔진>` · `check:flow:admin:<엔진>` · `check:flow:kiosk:<엔진>` — chromium · firefox · webkit) + 키오스크 번들 단말 비밀 꼴(`check:kiosk-secrets`) + `gitleaks dir` + desktop 개발 실행(`check:desktop` — macOS · Electron) + desktop 묶은 앱(`check:desktop:packed` — 묶기 · Fuses · 묶음 층) |
| `pnpm gate:checks`  | gate에서 화면 흐름 E2E · desktop을 뺀 앞 단계 전부(CI는 이것과 흐름 앱×엔진 아홉 · measure · desktop(macOS — 개발 · 묶은 앱)을 작업으로 나눠 돈다 — `.github/workflows/gate.yml`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `pnpm gate:run`     | 사람이 터미널에서 돌리는 gate — gate의 단계를 package.json에서 읽어 차례로 · 실패해도 끝까지 · 전체 출력 `.gate-runs/<시각>.log` · 요약 `.gate-runs/<시각>-요약.txt`(세션은 요약만 읽음) · 끝에 알림 도우미(D-047)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pnpm guard:staged` | 스테이징한 파일에 가드를 돈다(pre-commit 훅과 같음)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

- 두 단(gate:fast · gate) 꼴의 출처: B2B 데모 backend `package.json`. 화면 흐름 E2E(`scripts/check-flow-engines.mjs` — B2B web 꼴)는 `gate`에만 넣고 `gate:fast`에는 넣지 않는다
- CI 흐름 되풀이 진단 `.github/workflows/flow-repeat.yml` — push에는 돌지 않고 손으로 부른다(`gh workflow run flow-repeat.yml -f app=… -f engine=… -f only=… -f repeat=… -f workers=…` · gate.yml flow와 같은 리눅스 2코어 · CI에서만 나는 흐름 실패의 고치기 전 실패율 — 검증기록 13 §11-11)
- `pnpm gate`(gate:checks)는 웹 앱 셋 빌드 바로 뒤에 배포 머리글 검사(`check:headers` — 빌드 결과에 앱마다 `vercel.json`을 얹어 CSP · 보안 머리글 · noindex — 앱 셋 · 허브)를 돈다(판정 표 13 DR-9 · DR-10)
- 공개 서버를 부르는 주기 요청은 헬스체크 둘뿐이다 — Cloudflare Worker 예약(`scripts/deploy/health-worker/` — `*/14 * * * *` · 잠든 서버도 깨움 · 올리기 `pnpm deploy:health` · 로그인은 사람이 한 번 `pnpm cf:login` · D-080)과 서버 스스로(`apps/simulator/src/self-health.ts` — 14분마다 자기 공개 주소 · render.yaml `SELF_HEALTH=1` · D-078). CI에는 예약 실행을 두지 않는다(GitHub 크레딧 — `.github/workflows/health-check.yml`은 손으로만). `check:wake`가 그 밖의 주기 요청을 막는다. 잠드는 것을 재는 명령(`check:restart` · `measure:render`)은 재는 동안 Cloudflare 대시보드에서 Worker 예약을 끄고 Render 환경 값 `SELF_HEALTH=0`(다시 배포) → 끝나면 되돌림
- 배포 · 공개 주소 명령은 사람이 부르고 게이트 · CI에 넣지 않는다(헬스체크 말고는 서버를 주기로 부르지 않게 — 판정 표 13 사람이 정할 것 8번): `pnpm deploy:web` · `deploy:admin` · `deploy:kiosk` · `deploy:hub`(데모 허브 — 첫 배포는 협업 요청 C-89 승인 뒤)(`scripts/deploy/vercel.mjs` — 첫 줄 `vercel whoami` = kriedombu · 첫 배포는 대화에서 승인받은 뒤 `--create` · `--dry`는 올리지 않고 빌드 · 검사만) · `pnpm deploy:server`(모의 서버를 Render에 다시 배포 — `scripts/deploy/render.mjs` · 지금 커밋이 원격 main에 있어야 함 · 끝나면 `/api/rules` · `/api/suggestions` 401 확인 · 로그인은 사람이 한 번 `pnpm render:login` · 자동 배포는 꺼 둠 DR-6 — simulator · core가 바뀐 커밋만) · `pnpm public:headers` · `pnpm smoke:public`(배포 뒤 한 번) · `pnpm check:restart --before` → 15분 넘게 공개 주소를 부르지 않음 → `--after`(DR-18 — 다시 뜨면 예약 · 단말 등록이 시드로 · 권한은 DEMO_LOCKED · 새 세대 · `.measure-runs/`) · `pnpm measure:render`(Render 잠듦 · 깨어나는 시간 · 예약 시각을 사이에 둔 수면 — 약 2시간 15분 · 사람이 터미널에서 · `.measure-runs/` 요약만 읽음 · `--local`은 배선 확인 · 검증기록 13 §11-3). 로컬 몫: `pnpm desktop:kiosk`(공개 키오스크 주소로 데스크톱 앱을 묶어 엶 — 사람 확인 C-31 · `scripts/desktop-kiosk.mjs` · 끝 알림) · `pnpm design:mobile [ios | android]`(디자인을 사람이 직접 보고 찍음 — iPhone 18 Pro 시뮬레이터 · 360×800 에뮬레이터에 README 길 3 · 4 빌드를 깔아 엶 · `scripts/design-mobile.mjs` · 끝 알림) · `pnpm smoke:local`(공개 꼴 빌드 + 일반 실행 simulator · `scripts/lib/local-public.mjs`) · `pnpm capture:screens`(README 대표 화면 넷 → `docs/screenshots/`) · `pnpm capture:mobile-pairs`(모바일 짝 부품과 kriedombu-ui 짝을 재서 견줌 · `CAPTURE_DIR` · D-052) · `pnpm record:demo`(웹 시연 녹화 2-3분 — `pnpm demo`를 띄워 `docs/녹화-차례.md` 차례대로 크롬 창 셋을 눌러 찍고 mp4 · 녹화 조건을 `.record-runs/`에 · 사람은 DR-55 확인만 · D-064) · `pnpm expo-go:qr`(README 길 2 QR — `exps://<모바일 주소>/go` 누구나 여는 자체 호스팅 업데이트 · 올리기는 `deploy:mobile`이 함께 · D-074) · `pnpm mobile:phone`(공개 서버 주소로 Expo 개발 서버 — 휴대폰 Expo Go · 점검표 `docs/judgement/15-mobile-실기기-점검표.md`) · `pnpm perf:pilot` · `pnpm perf:redo`(무효가 된 실행만 다시 — 1회 × 전 · 묶음 + 가상화 · 약 21분 · 검증기록 17 §8) · `pnpm perf`(판정 표 17 대량 기기 성능 — 1,000대 × 1초 · 세 영역 · 한 바퀴 10분 · 사람이 터미널에서 · `.perf-runs/` 요약만 읽음 · `scripts/perf.mjs`) · `pnpm check:wake`(깨워 두는 주기 요청 0 — `pnpm test`가 같은 함수를 부름). Render 설정은 `render.yaml` · 이름과 주소는 `scripts/deploy/targets.mjs` 한 곳
- 기대 결과는 판정 표(사람이 승인한 줄) 한 곳에 둔다. 시험 · 탐침은 그 줄을 단언하고(기록만 하는 탐침 금지), 시험 결과에 맞춰 안내 글 · 판정 표 · 시험 기대를 바꾸지 않는다 — 바꿔야 하면 `docs/협업-요청.md`에 올려 사람이 정한다. 시험이 「글 · 기대와 동작이 어긋남」을 보이면 동작부터 원인을 본다(D-096 — 스위치가 켜지지 않는 것을 시험이 매번 기록했는데 안내 글을 그 동작에 맞춰 고쳐 덮은 일)
- 통과 판정은 원시 종료 코드로 본다. 게이트 초록은 회귀 확인일 뿐이고, 완료 판정은 판정 표 · 독립 검증 · 사람이 한다
- 항목 완료 = 판정 표 통과 + 사람 확인 + 레포 밖 비공개 면접 노트 한 칸(플랜 9장). 노트가 없으면 「끝」이라 보고하지 않는다(D-027)
- 단계 순서(2026-12-25부터 · 사용자 「프로토타입 완성, 수정 및 기능 보완과 실제 사용 테스트 반복, 오류 제거와 실제 사용 테스트 반복, 제출 전 게이트」 · D-092): ① 프로토타입 완성(만드는 차례 1-20 — 끝) → ② 수정 · 기능 보완 ↔ 사용자의 실제 사용 테스트 되풀이 → ③ 오류 제거 ↔ 실제 사용 테스트 되풀이 → ④ 제출 전 게이트(옛 기대를 담은 시험 고침 · 새 동작 시험 · `pnpm gate` · 실기기 · 독립 검증) → 순서 21 · 22. ②-③에서 고칠 때마다 돌리는 것은 형 검사 · 린트 · 서식 · 가드(커밋 훅)와 배포할 때의 `public:headers` · `smoke:public`뿐이고, 단위 · 흐름 E2E · 모바일 웹 검사 · `pnpm gate`는 바꿀 것이 없어진 ④에서 한 번에 돈다
- (①까지의 항목마다 순서 — 기록) 화면이 생기는 항목의 순서: 구현 → 빠른 확인(콘솔 오류 · 가로 넘침) → 디자인 확인 재료(실제 화면 캡처) → 위반 주입 · `pnpm gate` → 커밋 · push → 노트 초안(D-027). 디자인 확인 · 노트 확정 · 승인된 판정 표 줄 변경은 기다리지 않고 권고안으로 진행하며 `docs/협업-요청.md`에 쌓아 끝에 한 번에 받는다 — 사람 확인 전 항목은 「사람 확인 대기」로 보고한다(D-043)
- 결함: 이 레포 것은 그 자리에서 원인을 밝혀 고치고, 다른 레포 것은 임시로 받아 장부에 적는다. 중대 결함(막힘 · 보안 · 공개 사고 · 토대가 흔들림 · 되돌리기 어려운 일)만 원인을 확정한 뒤 문제 지점 · 해결안을 담아 바로 요청한다(D-043)

## 금지 사항

- 백그라운드 실행 금지. 서버는 스크립트 안에서 띄우고 끝나면 닫는다
- 비밀 파일(`.env` 등)을 열거나 커밋하지 않는다
- 외부 PR · 의존성 자동 PR을 켜지 않는다. CI에 `pull_request_target`을 쓰지 않는다
- 플랜에 없는 기능을 스스로 더하지 않는다
- 실패는 하나씩 쫓지 않고 원인을 밝혀 한 번에 고친다. 실패한 시험을 다시 돌려 통과로 덮지 않는다

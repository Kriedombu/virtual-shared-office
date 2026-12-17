# apps/web — 사용자 웹(관제 · 제어, 회의실 예약)

- 역할: 사용자 웹. React 19.2.8 · Vite · Tailwind 4.3.3 · kriedombu-ui v0.9.1. 판정 표 `docs/judgement/07-web-관제.md`(W1-1-W1-51)
  - 지금 있는 화면: S-1 데모 로그인(`/`) · W-1 관제 대시보드(`/dashboard`) · 셸(SiteFrame — 위 밴드 · 메뉴 셋 · 모드 버튼 · 계정 메뉴 · 푸터)
  - 도면 제어(`/control`) · 회의실 예약(`/rooms`)은 메뉴 자리만(`shell/Pending.tsx` — 화면은 먼저 순서 8 · 9)
- 가져다 써도 되는 것: packages/ui · api(`.` · `./hooks`) · realtime(`./browser` · `./sim`) · core · kriedombu-ui(개발 의존: packages/config)
- 건드리면 안 되는 곳: 다른 apps/\* · packages/\*(바꿀 것이 있으면 packages를 먼저 고친다)
- 화면 문구는 `src/messages.ts` 한 파일에 합니다체로(린트가 그 밖의 한글 글을 막는다 — `@vso/config/eslint-web` `appParts()` · W1-14). 색 · 크기 숫자를 앱 코드에 직접 쓰지 않는다(같은 린트 · W1-15)
- CSS 순서는 `src/css/index.css`(공통 앞부분 → 테마 `@vso/config/theme.css` → 앱 CSS)
- 상태 → tone은 `src/status.ts` 한 곳(ui `toneMap` — D-025). 임계값 · 끊김 판정 값은 core에서만 읽는다(D-026)

## 파일

| 파일                              | 역할                                                                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx`                        | 글꼴 · CSS · 라이트 기본(`config.ts` `defaultToLight`) · AriaRouter(ko-KR · Asia/Seoul) · ThemeConfigProvider                                                                   |
| `App.tsx`                         | 주소마다 화면 하나 · 세션이 없으면 안쪽 주소에서 `/`로 · 세션 하나에 실시간 연결 하나(화면을 옮겨도 다시 붙지 않음)                                                             |
| `session.ts`                      | 데모 로그인 토큰을 sessionStorage에 · 다른 탭 로그아웃은 BroadcastChannel · 앞서 본 세대와 다르면 「방금 다시 뜸」(사람이 정할 것 7 · 9번)                                      |
| `live.ts`                         | realtime 클라이언트 감싸기 — 새 토큰 받기(같은 데모 계정으로 `/api/login`) · 전체 상태 실패 · 인증 거절 · 권한 바뀜(DISCONNECT 0x98) · 세대 바뀜 · 역할마다의 구독(`topicsFor`) |
| `router.ts` · `config.ts`         | 주소 바꾸기(`vso:navigate` 사건) · 서버 주소(같은 출처 — Vite 프록시 `/api` · `/mqtt`)                                                                                          |
| `login/Login.tsx`                 | S-1 — 역할 단추 셋 · 로딩 · 빈 · 오류(다시 시도) · 처리 중 · 두 번 눌러도 요청 하나                                                                                             |
| `dashboard/model.ts`              | 화면 없는 계산 — 전력 · 평균 · 끊김 · 재실 · 이상 목록(같은 입력 같은 결과 · `model.test.ts`)                                                                                   |
| `dashboard/Dashboard.tsx`         | W-1 — 상태 열 갈래(로딩 · 빈 · 오류 · 끊김 · 다시 맞추는 중 · 로컬 · 세대 · 권한 · 인증 거절)와 패널마다 오류 경계(`PanelBoundary.tsx`)                                         |
| `dashboard/connection.ts`         | 끊김 판정 `isDisconnected()` — 서버 모드에서 기다림 · (받은 데이터가 있는) 다시 붙어 보는 중이면 끊김(「서버 연결」로 깜박이지 않음 · W1-36)                                    |
| `dashboard/measure.ts`            | 그려진 때 기록 `performance.mark("vso:painted")`(rAF 안 rAF — W1-48)                                                                                                            |
| `shell/Shell.tsx` · `Pending.tsx` | SiteFrame 셸 · 메뉴 자리 화면                                                                                                                                                   |

## 시험

- 단위: Vitest(`src/**/*.test.ts(x)` — `PanelBoundary.test.tsx`는 happy-dom + React 시험 도구). 시험 이름 앞에 W1 번호
- 화면 흐름 E2E: `e2e/NN-*.mjs` 흐름 모듈(`export async function run(ctx)` · 크롬만이면 `export const only = "chromium"`). 실행기는 레포 루트 `scripts/check-flow-engines.mjs`(B2B 꼴)
  - 빌드 결과(`dist`)를 vite preview로 띄우고 실제 simulator(`REVIEW_MODE=1` · 빈 포트)에 `/api` · `/mqtt`를 넘긴다 — 둘 다 스크립트 안에서 띄우고 끝에 닫는다
  - 모듈마다 앞에서 시험 약속 리셋 · 시계는 시험 시계 건너뛰기 · 기기 값 · 방 인원은 시험 약속 · 장애는 이름 붙인 시나리오
  - 고정 시간 sleep 대신 `ctx.waitFor`(조건이 참이 될 때까지) · 페이지 전체 `ariaSnapshot()`은 쓰지 않는다(14초 동안 페이지 JS를 막아 Keep Alive가 끊김)
  - axe 도우미는 앞에서 마우스를 치우고 툴팁이 닫힐 때까지 기다리며, React Aria 알림 상자는 범위 밖이다 · 10초면 끝나는 상태(끊김 · 다시 맞추는 중)의 폭 셋 + axe는 `ctx.wideWhile`(걸음마다 상태 확인 · 끝났으면 다시 만들어 남은 걸음만)
  - 실제 시각이 03:00-04:00(한국 시간)이면 리셋이 시험 시계를 04:00:30으로 옮겨 매일 되돌림을 먼저 지나게 한다(시계를 옮기는 모듈의 결과가 하루 중 때에 따라 바뀌지 않게)
  - 사용: `pnpm --filter @vso/web build` 뒤 루트에서 `pnpm check:flow`(엔진 셋) · `ENGINES=chromium ONLY=05-dashboard-values.mjs node scripts/check-flow-engines.mjs` · 부하 `REPEAT=10 WORKERS=n`
- 게이트: 빌드 · 번들 한 벌(`check:single`) · 진입점 경계(`check:boundary`) · `kriedombu-ui check` · `render`(빌드 결과를 띄워서) · 화면 흐름 E2E(`pnpm gate`에만 — `gate:fast`에는 없음)

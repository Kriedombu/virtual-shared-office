# apps/admin — 관리자 웹(서버 · 권한 · 단말 관리)

- 역할: 관리자 웹. React 19.2.8 · Vite · Tailwind 4.3.3 · kriedombu-ui v0.10.0. 판정 표 `docs/judgement/10-admin.md`(AD-1-AD-69)
  - 지금 있는 화면: S-1 데모 로그인(`/` — 관리자 · 운영자 단추 둘) · A-1 서버 상태(`/status`) · A-2 사용자 · 권한(`/users` · 고른 사용자는 주소 `?user=`) · A-3 단말(`/terminals` · 고른 단말은 주소 `?terminal=`) · 셸(AdminFrame — 사이드 메뉴 셋 · 상단 바 · 사람 행). A-4-A-6과 그 메뉴는 두지 않는다(사람이 정할 것 5번)
  - 운영자: A-1의 바꾸는 단추는 잠그고 「관리자만 …할 수 있습니다」 · A-2 · A-3 목록은 ErrorState(page) 「사용자와 단말은 관리자만 볼 수 있습니다」(사람이 정할 것 4번 — 화면 잠금은 권한이 아님 · 서버가 403)
- 가져다 써도 되는 것: packages/ui · api(`.` · `./hooks`) · realtime(`./browser` · `./sim`) · core · kriedombu-ui(개발 의존: packages/config)
- 건드리면 안 되는 곳: 다른 apps/\* · packages/\*(바꿀 것이 있으면 packages를 먼저 고친다). apps/web의 꼴(셸 · 세션 · 새 토큰 · 실시간 연결)은 가져오지 않고 이 앱 안에 옮겨 둔다
- 화면 문구는 `src/messages.ts` 한 파일에 합니다체로(린트가 그 밖의 한글 글을 막는다 — `@vso/config/eslint-web`). 문구 둘(AD-13)은 플랜 글자 그대로. 색 · 크기 숫자를 앱 코드에 직접 쓰지 않는다
- CSS 순서는 `src/css/index.css`(공통 앞부분 → 테마 `@vso/config/theme.css` — D-040 → 앱 CSS). 앱 CSS로 패키지 부품을 덮지 않는다
- 빌드는 둘: `dist`(검토 · 일반) · `dist-demo`(`vite build --mode demo` — 공개 데모 배포 꼴 · 체험 단말 단추를 화면이 잠금 · AD-48)
- 배포(판정 표 13): `src/csp.ts` `contentSecurityPolicy`(kiosk와 같은 꼴 — `vite.config.ts`가 vite preview 머리글에 싣고 인라인 스크립트는 해시 · `csp.test.ts`) · 앱 뿌리 `vercel.json`(공개 판의 CSP · 보안 머리글 여섯 · noindex · 모든 주소를 `index.html`로 — 세 앱이 같은 글 · 루트 `scripts/deploy/vercel-config.mjs`가 정한 꼴과 견줌). 공개 꼴 빌드는 `--mode demo`로 `dist-deploy/`(git이 무시)

## 파일

| 파일                                      | 역할                                                                                                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx` · `App.tsx`                    | 글꼴 · CSS · 라이트 기본 · 주소마다 화면 하나 · 세션이 없거나 관리자 · 운영자가 아니면 S-1(AD-3) · 세션 하나에 실시간 연결 하나                                     |
| `config.ts`                               | 서버 주소(같은 출처) · 테마 저장 키 · 데모 배포 빌드인가(`demoDeploy`)                                                                                              |
| `session.ts`                              | 데모 로그인 토큰을 sessionStorage(`vso-admin-session`)에 · 다른 탭 로그아웃은 BroadcastChannel · 앞서 본 세대와 다르면 「방금 다시 뜸」                             |
| `live.ts` · `connection.ts`               | realtime 클라이언트 감싸기 — 새 토큰 받기(같은 데모 계정 · 세션마다 한 번에 하나) · 인증 거절 · 권한 바뀜 · 세대 바뀜 · 연결 표시                                   |
| `poll.ts`                                 | REST 주기 요청 한 곳 `useServerPoll` — 숨겨 연결을 놓은 동안(realtime `mayPoll`) 멈춤(web과 같은 꼴 · DR-14 · 검증기록 13 §11-2)                                    |
| `renewing.ts`                             | 사람이 부르는 REST가 401(15분 토큰 끝)이면 새 토큰으로 같은 인자(같은 Idempotency-Key)로 한 번 다시                                                                 |
| `router.ts` · `router-link.tsx`           | 주소 바꾸기 · AriaRouter 링크                                                                                                                                       |
| `status.ts` · `types.ts`                  | 상태 → tone 한 곳 · 앱 안 타입                                                                                                                                      |
| `model.ts`                                | 화면 없는 계산 — 타일 · 되돌린 것 표 · 장애 기록 줄(장애 하나에 한 줄) · 권한 표(core 판정) · 단말 줄(`model.test.ts`)                                              |
| `login/Login.tsx`                         | S-1 — 역할 단추 둘 · 로딩 · 빈 · 오류(다시 시도) · 거절 · 두 번 눌러도 요청 하나                                                                                    |
| `shell/Shell.tsx` · `shell/page.tsx`      | AdminFrame 셸 · 화면 머리(공유 데모 안내 · 문구 둘) · 상태 열 갈래(다시 뜸 · 세대 바뀜 · 권한 바뀜 · 상태 실패)                                                     |
| `screens/Status.tsx` · `screens/reset.ts` | A-1 — 타일 · 되돌린 것 · 되돌리기 기록 · 장애 기록 · 「처음 상태로」(확인 · 연결 n개 경고 · 한 번만 · 결과를 모르는 끊김은 세대를 먼저 보고 다시 — `reset.test.ts`) |
| `screens/Users.tsx`                       | A-2 — 목록 · 상세(역할 · 맡은 구역 수정 · 권한 표 · 열린 연결) · 저장 결과(끊은 연결 수) · 잠금 이유(로컬 · 끊김 · 다시 맞추는 중)                                  |
| `screens/Terminals.tsx`                   | A-3 — 목록 · 상세(할 수 있는 일) · 등록 코드 내주기(코드는 대화상자 안에서만 · 저장하지 않음) · 폐기 · 다시 내주기 · 체험 단말 잠금(데모 배포)                      |

## 시험

- 단위: `pnpm --filter @vso/admin test`(vitest — 문구 · 세션 · 모델 · 처음 상태로 재시도)
- 화면 흐름 E2E: `e2e/NN-*.mjs`(판정 표 10 줄 번호를 머리에) — 루트 `pnpm check:flow:admin:<엔진>`(`APP=admin` · 실행기는 web과 한 벌 `scripts/check-flow-engines.mjs` · 도우미 `scripts/lib/flow-admin.mjs`). 빌드 `dist` · `dist-demo`가 먼저 있어야 한다
- 게이트: 빌드 · 번들 한 벌 · 진입점 경계(`dist` · `dist-demo`) · `kriedombu-ui check` · `render`

# 검증 기록 — 먼저 순서 13: 웹 배포 · README · 웹 시연 녹화(DR-58 · DR-59)

> 판정 표 `13-배포-README-녹화.md`의 검증 기록 · 추적표 문서. 절마다 AI 첫 구현 → 첫 시험 결과 → 디버깅 → 틀린 원인 → 사람의 결정 → 고친 구현 → 재시험 차례로 적는다. 추적표는 이 문서 끝(§12)에 둔다.
> 이번 몫은 **첫 배포 없이 할 수 있는 줄**이다. 배포 명령(`vercel deploy` · `vercel link` · Render 서비스 만들기)은 돌리지 않았고 공개 주소도 부르지 않았다. 배포 뒤에만 볼 수 있는 줄은 추적표에 「배포 뒤」로 두고 그때 돌릴 명령을 적었다(§11).
> 「사람이 정할 것」 1-12는 모두 권고대로 승인됐다(D-029). 「사람의 결정」 칸의 「권고안으로 진행 · 답 기다림」은 답을 기다리지 않고 권고안으로 만든 것이다. 답이 다르면 그 절의 고친 구현 · 재시험을 다시 한다.
> 표시: 〔문서〕 = 공식 문서로 확인한 것(주소를 함께) · 〔돌려 봄〕 = 이 기계에서 직접 돌려 확인한 것(DR-40). 커밋 해시는 메인 세션이 커밋한 뒤 그 커밋이다. 판정 표 13의 증거 칸은 고치지 않고 증거를 이 문서에 둔다.

## 표 1. 부하 — 새 시험 · 고친 시험 10번

새 시험은 모두 한 줄로 10번 되풀이했다. 이 시험들에는 시험 도구의 동시 실행 설정이 없고(node 시험 · 스크립트), 같은 포트 범위 · 같은 빌드 폴더를 쓰므로 함께 돌리지 않았다.

| 묶음                                                                                                     | 결과  | 한 번 걸린 시간               |
| -------------------------------------------------------------------------------------------------------- | ----- | ----------------------------- |
| node 시험 넷(`vercel-config` · `vercel` · `check-wake` · `check-readme`)                                 | 10/10 | 1초 안팎                      |
| `check:headers`(세 앱 빌드 결과에 vercel.json 머리글을 얹어 봄)                                          | 10/10 | 35ms 안팎                     |
| simulator `vitest run test/cors.test.ts test/main.test.ts`(TZ=UTC)                                       | 10/10 | 약 13초(사례 7)               |
| `node scripts/smoke.mjs --local`(공개 꼴 빌드 + 정적 서버 셋 + 일반 실행 simulator · 브라우저 화면 다섯) | 10/10 | 약 5초(깨움 10ms · CONNACK 0) |

## 표 2. 디버깅 사례 — 칸별

| 칸       | 사례                                                                                                                       |
| -------- | -------------------------------------------------------------------------------------------------------------------------- |
| 네트워크 | §1 다른 출처 정적 서버에서 REST 응답의 `Access-Control-Allow-Origin` · `Vary: Origin` · 미리 묻기(OPTIONS)를 출처마다 읽음 |
| 네트워크 | §2 MQTT over WebSocket CONNACK이 한 바이트씩 WebSocket 메시지로 옴 — 받은 메시지를 이어 붙여 읽음                          |
| DOM      | §3 W-2 · W-3에서 「지원자 개인 데모」는 서랍 안 · 늘 보이는 것은 배지 「함께 쓰는 데모」                                   |
| DOM      | §4 대표 화면 — 로그인이 끝나기 전 이동 · 처음 들어오면 열리는 안내 서랍 · Escape 뒤 남은 초점 고리                         |
| 머리글   | §5 vite preview가 CSP 머리글을 보내는지 · 빌드 결과 인라인 스크립트 0                                                      |
| 콘솔     | 연기 시험(로컬)의 화면 다섯에서 CSP 위반 · 콘솔 오류 0(`securitypolicyviolation` · `console` error를 모음)                 |

## 1. 허용 출처 — 배포 판은 `*`가 아니라 목록(D-017 · DR-5 · DR-9 · 연기 시험)

- AI 첫 구현: simulator REST가 D-017대로 늘 `Access-Control-Allow-Origin: *`.
- 첫 시험 결과: 브리프 「CORS 허용 출처를 환경 변수 허용 목록으로(와일드카드 금지)」에 맞지 않음 — 공개 판에서 아무 출처나 REST를 부를 수 있음.
- 디버깅: 세 앱이 서로 다른 Vercel 출처라 같은 출처가 아님. 토큰은 머리글(Authorization)로 가므로 쿠키 위조 위험은 아니지만, 공개 판에서 부를 수 있는 출처를 세 앱으로 좁히는 것이 브리프 요구.
- 틀린 원인: 허용 출처를 실행 설정으로 받지 않았음.
- 사람의 결정: 브리프 지시(배포는 허용 목록). 로컬 · 검토 실행은 D-017대로 `*`를 그대로 둠 — 권고안으로 진행 · 답 기다림(§10 C-1).
- 고친 구현: `config.ts` `parseAllowedOrigins`(`ALLOWED_ORIGINS` 쉼표 목록 · 와일드카드 · 경로 · 끝 `/` · https 아닌 바깥 주소 · 주소 아님 → 시작에서 멈춤 · 127.0.0.1 · localhost만 http 허용) · `rest.ts` `corsHeaders`(목록에 있는 출처만 그대로 돌려줌 · `Vary: Origin` · 목록 밖은 허용 머리글 없음 · 오류 응답도 같음) · `render.yaml` `ALLOWED_ORIGINS` = Vercel 세 주소(`scripts/deploy/targets.mjs`와 같은지 시험이 견줌).
- 재시험: `test/cors.test.ts` 6 통과 · 주입 I5 · I6 빨강(§9).

## 2. 연기 시험 — CONNACK이 나뉘어 옴(시험 결함 · DR-17 · DR-25)

- AI 첫 구현: 연기 시험이 WebSocket으로 MQTT CONNECT를 보내고 첫 메시지 하나를 CONNACK으로 읽음.
- 첫 시험 결과: 빨강 — 첫 메시지가 1바이트(`0x20`)라 반환 코드를 읽지 못함.
- 디버깅: 받은 메시지를 차례로 찍음 — aedes가 CONNACK 네 바이트를 바이트마다 WebSocket 메시지로 보냄.
- 틀린 원인: WebSocket 메시지 하나 = MQTT 패킷 하나라고 가정함. MQTT over WebSocket은 바이트 흐름이라 패킷이 메시지에 걸쳐 올 수 있음.
- 사람의 결정: 필요 없음(시험 도구 쪽).
- 고친 구현: `scripts/smoke.mjs`가 받은 메시지를 이어 붙이고 길이(남은 길이 칸)를 다 받을 때까지 읽음.
- 재시험: 연기 시험(로컬) 통과 · 10/10(표 1).

## 3. 공개 꼴 화면의 「지원자 개인 데모」(시험 기대 · DR-11)

- AI 첫 구현: 연기 시험이 화면마다 「지원자 개인 데모」 글이 보이는지 기다림.
- 첫 시험 결과: web W-2 · W-3에서 시간 초과.
- 디버깅: 화면 DOM을 읽음 — W-2 · W-3은 그 글이 닫힌 안내 서랍 안에 있고, 늘 보이는 것은 배지 「함께 쓰는 데모」(W1-11 · D-037). W-1은 처음 들어오면 서랍이 저절로 열림.
- 틀린 원인: 아래 층 W1-11의 승인 꼴(서랍 + 배지)을 시험 기대가 따르지 않음.
- 사람의 결정: 아래 층 그대로(W1-11 · D-037). DR-11 「모든 화면에」는 공개 주소에서 사람이 볼 때 서랍을 열어 본다 — 권고안으로 진행 · 답 기다림(§10 C-6).
- 고친 구현: 연기 시험 기대를 `/지원자 개인 데모|함께 쓰는 데모/`로.
- 재시험: 통과(표 1).

## 4. 대표 화면 4장 — 로그인 전 이동 · 서랍 · 초점 고리(스크립트 결함 · DR-30)

- AI 첫 구현: `scripts/capture-screens.mjs`가 「관리자로 들어가기」를 누르고 곧바로 `/control`로 이동해 찍음.
- 첫 시험 결과: EXIT=1 — web-control 「서버 연결」 기다림 30초 초과.
- 디버깅: 이동한 화면이 S-1 로그인 — 로그인 응답 전 이동해 세션이 저장되지 않음. 고친 뒤 그림을 열어 봄: 관제 그림을 안내 서랍이 덮음 · Escape로 닫은 뒤 닫기 단추로 돌아간 초점 고리가 남음(`blur()`로 지워지지 않음).
- 틀린 원인: 걸음마다 화면이 준비된 것을 기다리지 않음 · 처음 들어오면 서랍이 열리는 앱 동작(W1-11)을 스크립트가 다루지 않음.
- 사람의 결정: 필요 없음(정할 것 10번 — 4장 · 1280 폭 · 라이트 · 시드 그대로).
- 고친 구현: 걸음마다 「서버 연결」을 기다림 · 「데모 안내」 대화상자가 보이면 Escape → 닫힘 대기 → 상단 바 빈 자리를 마우스로 눌러 초점 고리를 지움 · 글꼴 준비 · 움직임 끔(`reducedMotion: reduce` · `animations: disabled`).
- 재시험: `pnpm capture:screens` EXIT=0 · 네 장을 열어 봄 — 서랍 닫힘 · 초점 고리 없음 · 시드 가상 인물 이름만. 그림 속 글자 확인은 사람 몫(DR-30).

## 5. web · admin의 CSP · 머리글(DR-9 · DR-10 · 정할 것 4 · 5번)

- AI 첫 구현: kiosk만 `csp.ts`(vite preview 머리글)와 인라인 스크립트 해시를 가짐.
- 첫 시험 결과: 정할 것 4번 승인(web · admin에도 같은 꼴) — web · admin preview에 CSP가 없음.
- 디버깅: `vite preview`의 응답 머리글을 읽음(scratchpad 탐침) — web · admin은 CSP 없음 · kiosk는 있음.
- 틀린 원인: 정할 것 4번이 kiosk만 말한 플랜을 넓힌 것 — 아직 옮기지 않음.
- 사람의 결정: D-029 정할 것 4 · 5번 권고대로.
- 고친 구현: `apps/web/src/csp.ts` · `apps/admin/src/csp.ts`(kiosk와 같은 함수 꼴)와 `vite.config.ts`의 `cspHeader` 플러그인 · 세 앱 `vercel.json`(같은 글 — CSP에 Render 출처 https · wss + 보안 머리글 여섯 · SPA 되돌림) · `scripts/checks/check-headers.mjs`(로컬: 빌드 결과를 정적 서버로 띄워 vercel.json 머리글을 얹어 봄 / `--public`: 공개 주소 셋).
- 재시험: `check:headers` 0 · vite preview 세 앱 모두 CSP · 주입 I1 · I2 빨강.

## 6. 린트 — 브라우저에서 도는 함수(린트 설정 · 연기 시험 · 대표 화면)

- AI 첫 구현: `scripts/smoke.mjs` · `scripts/capture-screens.mjs`의 `page.evaluate` 안에서 `document` · `window`를 씀.
- 첫 시험 결과: `pnpm lint` 1 — no-undef 5.
- 디버깅: 루트 ESLint 설정은 scripts를 Node 전역으로만 봄. 브라우저 전역 파일 목록이 따로 있음(흐름 실행기 꼴).
- 틀린 원인: 새 파일을 그 목록에 넣지 않음.
- 사람의 결정: 필요 없음.
- 고친 구현: `eslint.config.js` 브라우저 전역 파일 목록에 두 파일을 더함.
- 재시험: LINT=0.

## 7. README 차례 검사가 없는 링크로 빨강(문서 차례 · DR-28 · DR-41)

- AI 첫 구현: README가 이 검증 기록을 링크했으나 기록을 아직 쓰지 않음.
- 첫 시험 결과: `check:readme` 1 「링크한 파일이 없습니다: docs/judgement/13-배포-README-녹화-검증기록.md」.
- 틀린 원인: 문서를 만드는 차례(README 먼저) — 검사가 맞게 잡음.
- 고친 구현: 이 기록을 씀.
- 재시험: `check:readme` 0(채울 자리 셋만 알림 — 공개 주소 · 시연 영상 · 시나리오의 영상 시각) · 주입 I7 빨강.

### 7-2. admin 시험이 README 옛 제목으로 표를 찾음(시험 결함 · AD-14 · DR-43)

- AI 첫 구현: README를 첫 화면 아홉 · 아래 열셋 차례로 다시 쓰며 「서버가 다시 뜰 때 처음으로 돌아가는 것」(셋째 단계 제목)을 플랜 487행 글대로 「서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것」(둘째 단계)으로 바꿈.
- 첫 시험 결과: `pnpm gate:fast` 1 — `apps/admin/src/messages.test.ts` 「AD-14 「다시 뜨면 돌아가는 것」 줄이 README 표(플랜 3장 3번)와 같다」 `expect(table).toBeTruthy()` 실패.
- 디버깅: 레포에서 README 제목을 글자로 찾는 곳을 모두 훑음 — 이 시험 한 곳(`### 서버가 다시 뜰 때 …`로 나눔). 표 자체(열한 줄)는 그대로.
- 틀린 원인: 시험이 README 제목을 글자 그대로 붙잡고 있었는데 README를 고칠 때 그 시험을 보지 않음.
- 사람의 결정: 필요 없음(제목은 DR-43 · 플랜 487행).
- 고친 구현: 시험의 제목을 새 제목으로 · `model.ts` 주석의 제목도 같게. 다시 생기지 않게: 그 제목은 `check:readme`(gate:fast · 시험보다 먼저 돎)가 지키므로 제목을 바꾸면 차례 검사가 먼저 빨강.
- 재시험: `pnpm --filter @vso/admin test` 30/30 · `pnpm gate:fast` 0.

## 8. 그 밖에 잰 것

- 시작 로그 한 줄(정할 것 7번): `{"event":"runtime","timeZone":…,"tzEnv":있음 · 없음(값 없음),"node":…,"allowedOrigins":…}` — `test/cors.test.ts` 「시작 로그 한 줄」이 실제 `node src/main.ts`로 봄. 공개 판의 값은 배포 뒤 Render 로그에서 읽음(DR-19).
- 배포 스크립트 `--dry`: 세 앱 모두 「빌드 · 검사 통과」(계정 · 올리기 없이 공개 꼴 빌드 → 인라인 스크립트 0 · 번들에 Render 주소 있음 · 이 기계 주소 없음). 주입 I1에서 「멈춤: apps/web/vercel.json이 … expectedConfig와 다릅니다」.
- 깨워 두는 주기 요청(DR-7): `check:wake`가 CI `schedule` · vercel.json `crons` · render.yaml cron · worker · `healthCheckPath` · 바깥 주기 호출 서비스 낱말을 봄 — 지금 레포 0.
- `pnpm demo` 키 60 「녹화 준비」: 처음 상태로 → 세 주소 · 세대 · 뜬 때 · 시드 판 위치를 찍음(녹화 조건 기록 DR-56의 재료).
- gitleaks(`pnpm check:secrets`): 0 「no leaks found」.

## 9. 위반 주입 — 판정 줄마다(사본 cp로 되돌림 · cmp 같음)

| 주입 | 판정 줄                 | 주입(파일)                                                            | 실패 글(검사)                                                                                                                                                                                         |
| ---- | ----------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1   | DR-10 · DR-4 · DR-9     | `apps/web/vercel.json`에서 `X-Robots-Tag`를 뺌                        | `check:headers` 「web /: X-Robots-Tag noindex 없음」 · 시험 「DR-4 · DR-9 · DR-10 앱마다 vercel.json = 정한 꼴」 · `deploy:web --dry` 「멈춤: apps/web/vercel.json이 … expectedConfig와 다릅니다」    |
| I2   | DR-9                    | `apps/admin/vercel.json` CSP `script-src`에 `'unsafe-eval'`           | `check:headers` 「admin /: CSP script-src에 'unsafe-eval'」                                                                                                                                           |
| I3   | DR-7 · DR-3 · DR-5-DR-6 | `render.yaml`에 `healthCheckPath`                                     | `check:wake` 「render.yaml: virtual-shared-office-simulator에 healthCheckPath(Render가 주기로 부름)」 · 시험 「DR-7 지금 레포 — 깨워 두는 주기 요청 0」 · 「DR-3 · DR-5 · DR-6 · DR-7 render.yaml …」 |
| I4   | DR-28                   | `README.md` 「대표 화면」과 「공개 주소」 제목 차례를 바꿈            | `check:readme` 「첫 화면 2번째 제목이 「대표 화면」가 아닙니다(받은 것: 「공개 주소」)」                                                                                                              |
| I5   | DR-5 · DR-9             | `rest.ts` `corsHeaders` — 목록이 있어도 늘 `*`                        | `cors.test` 「허용 목록 → 목록 출처만 그대로 …」 실패 1                                                                                                                                               |
| I6   | DR-17 · DR-25           | `scripts/lib/local-public.mjs` `ALLOWED_ORIGINS`에서 kiosk를 뺌       | `smoke:local` 「rest: CORS http://127.0.0.1:… → null」 · 「browser: kiosk: locator.waitFor: Timeout」                                                                                                 |
| I7   | DR-28                   | `README.md` 「대표 화면」 제목을 「대표 그림」으로(이 기록이 생긴 뒤) | `check:readme` 「첫 화면 2번째 제목이 「대표 화면」가 아닙니다(받은 것: 「대표 그림」)」 · 실패 1                                                                                                     |

주입하지 않은 줄: 문서 · 사람 · 배포 뒤 줄. DR-19의 시작 로그는 시험 「시작 로그 한 줄」이 칸을 하나하나 견줌.

## 10. 판정 표의 방법과 달라진 것 · 못 밝힌 것 · 답 기다림

달라진 것:

- DR-6 「`autoDeploy: false`」: Blueprint 명세에서 지원 중단된 옛 이름이라 같은 뜻의 지금 이름 `autoDeployTrigger: "off"`를 씀 〔문서 https://render.com/docs/blueprint-spec〕.
- DR-48 「kriedombu-ui v0.9.1」: 레포가 실제로 쓰는 판은 v0.10.0 — README에는 실제 판을 적음.
- 플랜 487행 「그 아래 열넷」: 행에 든 항목을 세면 열셋 — README · 차례 검사는 항목 열셋을 모두 둠.
- DR-11: web W-2 · W-3의 「지원자 개인 데모」는 서랍 안(§3 · 아래 층 W1-11).
- DR-35 스택: 레포에 없는 Zustand · EAS는 스택 줄에 적지 않음(「쓰지 않은 것은 적지 않음」) — 대조표에 「쓰지 않음」 · 「미충족」으로만.
- DR-54 녹화: 로컬 서버 연결 모드(정할 것 12번).
- Vercel 올리는 길: GitHub 연결이 아니라 로컬 빌드 폴더를 CLI로 올림(정할 것 2번) — vercel.json을 그 폴더 뿌리에 복사.

공식 문서로 확인한 것(2026-12-20):

- 〔문서 https://render.com/docs/free〕 들어오는 트래픽이 15분 없으면 잠듦 — 트래픽에 「HTTP 요청과 이미 열린 연결의 WebSocket 메시지」가 들어감 · 깨어나는 데 약 1분 · 워크스페이스 달 750시간(다 쓰면 달이 바뀔 때까지 무료 웹 서비스가 모두 멈춤) · 파일 시스템은 사라짐 · 영구 디스크 없음.
- 〔문서 https://render.com/docs/node-version〕 Node 판을 고르는 차례 `NODE_VERSION` → `.node-version` → `.nvmrc` → `package.json` `engines`. 지원 판 목록은 쪽에 없음.
- 〔문서 https://render.com/docs/blueprint-spec〕 runtime · plan · region(다섯) · `autoDeployTrigger` · envVars.
- 〔문서 https://vercel.com/docs/cli/deploy〕 `vercel deploy [폴더] --prod --yes` · 표준 출력이 배포 주소.
- 〔문서 https://vercel.com/docs/project-configuration/vercel-json〕 headers · rewrites · 올리는 폴더 뿌리의 vercel.json.
- 〔문서 https://developer.mozilla.org/docs/Web/HTTP/CSP〕 CSP 지시어.

직접 돌려 확인한 것: 표 1 · §8 · §9 · §12 끝 「다시 잰 것」.

못 밝힌 것(배포 뒤에 잼):

- **Render가 Node 26을 고르는지** — `engines`(`>=26.13.1 <27`)로 고를 것으로 보이나 지원 목록이 문서에 없음. 판을 바꾸지 않았고, 배포 로그와 시작 로그 `runtime` 줄의 `node` 칸으로 확인(DR-5). 26을 못 쓰면 그때 막힘으로 보고.
- **`vercel deploy --project`가 없는 프로젝트를 만드는지** — 문서가 분명하지 않아 스크립트가 `vercel project inspect`로 보고 없으면 `--create`일 때만 `vercel project create`.
- **폴더를 그대로 올렸을 때 Vercel이 빌드를 하지 않는지** — vercel.json `framework: null` · `installCommand: ""`로 막음. 배포 로그로 확인.
- **Vercel이 기본으로 HSTS를 붙여 vercel.json의 값과 겹치는지** — `public:headers`가 값을 봄.
- **DR-13** — 문서 문장대로면 화면이 보이는 동안의 MQTT 연결 유지 신호(10초)가 WebSocket 메시지라 서버를 깨워 둘 수 있음. 실측은 배포 뒤 · 「깨워 둔다」로 나오면 바로 보고.

답 기다림(권고안으로 진행):

| 번호 | 무엇                                                                         | 권고안(진행한 것)                | 답이 다르면 다시 할 범위                                             |
| ---- | ---------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------- |
| C-1  | 배포 판 CORS = 허용 목록(로컬 · 검토는 D-017 `*` 그대로)                     | 그대로                           | `config.ts` · `rest.ts` · `cors.test.ts` · `render.yaml` · 연기 시험 |
| C-2  | `autoDeployTrigger: "off"`(옛 이름 `autoDeploy`)                             | 그대로                           | `render.yaml` · `check-wake` 시험                                    |
| C-3  | 실제 주소가 정한 이름과 다르면 targets · vercel.json 셋 · render.yaml을 고침 | 이름 그대로 만들기를 먼저 해 봄  | 세 파일 · 세 앱 다시 배포 · Render 다시 배포                         |
| C-4  | Node 26을 Render가 못 고르면                                                 | 막힘으로 보고 · 판은 바꾸지 않음 | 사람 결정                                                            |
| C-5  | HSTS가 Vercel 기본과 겹치면                                                  | vercel.json 값 그대로            | vercel.json 셋 · `check-headers`                                     |
| C-6  | DR-11 web W-2 · W-3은 서랍 안 · 배지 「함께 쓰는 데모」                      | 아래 층 W1-11 그대로             | web 셸 · 흐름 E2E                                                    |
| C-7  | 플랜 487행 「열넷」 ↔ 항목 열셋                                              | 열셋                             | README · `check-readme`                                              |

## 11. 배포 때 할 것(첫 배포 승인 뒤)

1. 사람: Render 대시보드에서 Blueprint(`render.yaml`)로 서비스 하나를 만듦 → 주소가 `https://virtual-shared-office-simulator.onrender.com`인지 확인.
2. 사람: `vercel login`(계정 kriedombu).
3. 세션: `pnpm deploy:web --create` · `pnpm deploy:admin --create` · `pnpm deploy:kiosk --create`(첫 줄에서 `vercel whoami` = kriedombu가 아니면 멈춤). 실제 주소가 다르면 C-3.
4. 세션: `pnpm public:headers` · `pnpm smoke:public`(사람이 부르는 명령 — 게이트 · CI에 넣지 않음) → 끝에 연결을 닫음 · 깨운 때와 걸린 시간을 이 문서에.
5. 사람과 세션: DR-13 · DR-14 · DR-15(3번) · DR-18 · DR-19 · DR-20 측정 · DR-11 · DR-12 · DR-16 · DR-23 · DR-24 · DR-27 · DR-57을 공개 주소에서 · DR-21 사용량.
6. README 「공개 주소」 · 「2-3분 시연 영상」 자리를 채움(`check:readme`는 자리 표시가 남았으면 알림만 — 차례는 그대로 봄).

## 11-1. 첫 배포 결과(2026-12-20 — 사용자 승인 「배포승인」 · D-047)

- Vercel(메인 세션 · `vercel whoami` = kriedombu): `pnpm deploy:web --create` · `deploy:admin --create` · `deploy:kiosk --create` 모두 0 → 정한 주소 그대로 `https://virtual-shared-office-web.vercel.app` · `-admin` · `-kiosk`(DR-1 · DR-3 · DR-4)
- Render(사람 — 대시보드 New → Blueprint · 이름 `virtual-shared-office` · 브랜치 main): 서비스 `virtual-shared-office-simulator` Free · Live · 주소 `https://virtual-shared-office-simulator.onrender.com`(정한 이름 그대로 → 세 앱 다시 빌드 없음) · 첫 빌드 58.9초 · 계기 Blueprint · 커밋 bd643b2(DR-2 · DR-3 · DR-5)
- `pnpm public:headers` 0(4983ms — 앱 셋 응답마다 CSP · 머리글 다섯 · Permissions-Policy · noindex · SPA 되돌림 · DR-9 · DR-10)
- `pnpm smoke:public` 0(05:07:47Z 시작 · 깨움 172ms 1번(방금 떠 깨어 있었음) · 머리글 2114ms · 시험 약속 닫힘 `check:review-off` 0 · REST 기기 60 · MQTT over wss CONNACK 0 · 브라우저 화면 다섯 — web 관제 · 도면 제어 · 회의실 예약 · admin 서버 상태 · kiosk 문 앞 현황판 · 끝에 연결 닫음) → DR-8 · DR-17 · DR-25 통과(공개)
- Render 시작 로그(사람이 대시보드 Logs에서 옮김): `"event":"runtime"` · `timeZone` UTC · `tzEnv` false · `node` v26.15.1 · `allowedOrigins` = Vercel 세 주소 → DR-5 Node 판 통과(`engines` `>=26.13.1 <27`을 Render가 골랐음 — 판을 바꾸지 않음) · DR-19 시간대 UTC(서버는 Asia/Seoul을 코드에서 정해 씀 — simulator 시험이 TZ=UTC · America/Los_Angeles · Pacific/Kiritimati에서 돎) · 허용 출처 목록이 `render.yaml`대로
- 남은 것: DR-13 - DR-16 · DR-18 - DR-20 측정(깨어나는 시간 3번은 15분씩 잠들기를 기다림) · 사람 줄 DR-11 · DR-12 · DR-23 · DR-24 · DR-27 · DR-57 · 녹화(C-36)

## 11-2. 숨긴 탭이 REST 주기로 서버를 깨워 둠(web 결함 · DR-14 · 2026-12-20)

- 증상: 측정 스크립트(§11-3)를 로컬 공개 꼴로 돌린 C 차례 — web 회의실 화면을 숨기고(visibilityState 흉내) 2분 15초가 지난 뒤에도 화면이 서버로 REST 요청을 18초에 9건 보냄. MQTT 프레임은 멈춤(실시간 연결은 놓았음)
- 원인: realtime은 숨긴 지 2분이면 `phase: "released"`로 연결을 놓지만 `mode.kind`는 `"server"` 그대로다. web의 REST 주기 셋이 이 단계를 보지 않았다 — W-3 예약 목록(`mode.kind === "server"`만) · W-1 이상 기록(`isDisconnected`는 released를 끊김으로 보지 않음) · W-2 장애 판(조건 없음). 실제 브라우저도 숨긴 탭의 타이머를 늦출 뿐(Chrome은 5분 뒤 1분에 한 번) 멈추지 않으므로 15분 안에 요청이 들어가 Render 무료 서버가 잠들지 못한다 → DR-14 · D-010 2번(숨긴 탭은 연결을 놓아 서버가 잠들게)과 어긋남. admin은 `serverSettled`(live 단계만)라 이미 멈췄고, kiosk는 늘 보이는 화면이라 일부러 놓지 않는다(KI-6)
- 고침(한 번에): realtime `mayPoll(snap)`(released면 거짓 · `reconnect.test.ts` R-20에 놓은 동안 거짓 · 다시 보이면 참) → 앱마다 `src/poll.ts` `useServerPoll(snap, active, ms, refetch)` 한 곳 · web 셋과 admin 셋(Status · Users · Terminals)을 모두 옮김
- 막는 검사: `@vso/config/eslint-web` `pollHookSelectors` — `src/poll.ts` 밖 `setInterval` 안의 `refetch…()`(이름 · 속성 둘 다)를 막음. 주입: web src에 두 꼴을 넣은 파일 → 오류 2 · 종료 1 → 걷음
- 확인: 같은 C 차례를 고친 뒤 다시 → 놓은 뒤 REST 0건 · MQTT 프레임 0개(고치기 전 9건). `pnpm gate:fast` 0 · `smoke:local` 0. 공개 판은 같은 주소에 다시 배포(web · admin)
- 남는 것: 숨긴 탭 흉내는 헤드리스에서 `document.visibilityState`를 덮은 것이다 — 실제 탭을 숨겨 보는 몫(DR-14 사람)은 그대로. 보이는 탭은 W-1 · W-3이 2초마다 REST를 불러 서버를 깨워 둘 것으로 본다(승인된 주기 — 사람이 정할 것 14번) → DR-13 측정이 「깨어 있음」이면 그 자리에서 알림(§11-3)

## 11-3. Render 측정 명령 `pnpm measure:render`(DR-13 · DR-14 · DR-15 · DR-16 · DR-20)

- 사람이 터미널에서 부르는 명령 — 게이트 · CI에 넣지 않음(DR-7). `scripts/measure-render.mjs` · 공용 `scripts/lib/server-probe.mjs`(깨우기 · 로그인 · MQTT — `smoke.mjs`와 함께 씀)
- 차례(약 2시간 15분 — 추정): 시작(깨우고 세대) → A MQTT 연결만 17분 → B 보이는 web 관제 탭 17분 → C 회의실 탭을 숨기고 예약 하나(잠든 뒤 시작하는 15분 칸) · 끝 + 1분까지 · 다시 보이게 → R1-R3 아무 요청 없이 17분씩. 차례가 끝날 때마다 깨우고(첫 요청 → 첫 200) 세대를 읽어 바뀌었으면 「잠듦」
- 출력: `.measure-runs/<시각>.log`(JSON 줄) · `<시각>-요약.txt`(세션은 요약만 읽음) · 끝에 알림 도우미 · A · B가 「깨어 있음」이면 `-바로보고.txt`와 알림을 그 자리에서(DR-13)
- 로컬 배선 확인(다음 절 고침 뒤에도 같음) `pnpm measure:render --local`(공개 꼴 빌드 · 로컬 서버는 잠들지 않으므로 판정은 「깨어 있음」 · 「확인 필요」가 맞음): A PINGREQ 1 · PINGRESP 1 · B 요청 11 · 프레임 6 · C 놓은 뒤 0 · 0 · 화면 · REST에 예약 있음(잡는 장치가 도는 것) · 종료 0

## 11-4. CI web 흐름이 돌릴 때마다 다른 곳에서 빨강(web · admin · kiosk 결함 + 실행기 결함 · 2026-12-20)

- 증상: d7c1ade · bd643b2 · b255e0d(문서만 바꾼 커밋 포함) CI에서 서로 다른 모듈 하나씩 빨강 — firefox 56(방 모두 켜기 · 끄기 명령이 시간 초과) · firefox 23(도면 보기 단추를 30초 동안 못 찾음) · webkit 47(페이지가 닫힘) · 측정 34(「기계 바쁨 — 무효」뿐). 1fb46b8 · d2751e6 · d21e0ba는 초록 → 회귀가 아니라 돌릴 때마다 결과가 바뀌는 시험
- 잰 것: CI firefox는 통과한 회도 56이 65-97초(로컬 동시 1은 약 20초). 로컬 동시 4 × 8회에서 56이 6/8 실패(93-143초 — CI와 같은 증상 셋). 프로세스별 CPU: firefox 445% · simulator Node 30%. 가만히 있는 화면 하나의 firefox CPU: W-1 약 40% · W-2 9% · W-3 16-25%(움직임 없음) · W-1 DOM 변경 3초에 970번(기기 표 「마지막 수신」 506 · 데모 안내 체크박스 속성을 같은 값으로 270번 — 화면 전체를 초당 수십 번 다시 그림)
- 원인: 앱 `live.ts` 셋이 스냅숏이 바뀔 때마다 그림 차례(rAF)에 한 번 알렸다. 기기 60대 보고가 1초 안에 흩어져 와 그림 차례마다 새 것이 있었다 → 화면 전체를 초당 수십 번 다시 그림 → 느린 기계에서 주 스레드가 막혀 명령 응답(접수 3초 · 응답 5초) · 다른 화면 갱신이 한도를 넘음. 인과 확인: 임시로 알림을 250ms에 한 번으로 묶자 같은 부하에서 56이 0/8 실패(28-39초) — 실험 코드는 되돌림
- 고침(한 번에): realtime `createPaintScheduler`(`paint.ts` · 조용하면 다음 그림 차례 · 몰리면 core `PAINT_MIN_GAP_MS` 100ms에 한 번 · `schedule(true)`는 간격을 건너뜀) → web · admin · kiosk `live.ts`가 씀 · web `sendCommand` · `retryCommand`는 곧바로(W2-3 「누른 뒤 다음 그림 안에 『보냄』」 — 처음 고친 판이 이것을 어겨 23 동시 4에서 1/8 빨강 → 고침). 시험 `paint.test.ts` 다섯(가짜 시계 — 몰림 · 마지막 변화 · 앞당김 · 옛 간격 타이머)
- 확인: 같은 부하 56 firefox 동시 4 × 8회 0/8 실패 · 23 firefox 동시 3 옛 판 · 새 판 번갈아(빌드 둘을 떠 두고 바꿔 끼움) 옛 2/12 실패(CI와 같은 증상 둘) → 새 0/18(옛 실패율 약 17% → 셋의 규칙 18회) · 47 webkit 동시 3 × 8회 0/8 · 측정 chromium: W1-22 중앙값 1000ms · W1-48 중앙값 61.6ms · W2-41 p95 124ms · W2-42 firefox 타이머 늦음 p95 20ms(유효)
- 실행기 결함: §13-2(검증기록 10)에서 넣은 「페이지가 죽음 · 저절로 닫힘」 기록이 모듈이 던지면 버려졌다(catch가 모듈 오류만 적음) → CI 웹킷 47 「has been closed」에 까닭이 없었다. 고침: 모듈이 던져도 「페이지 사건: …」을 붙임. 주입: 실행기를 거치지 않고 페이지를 닫은 뒤 읽는 임시 모듈 → 「… has been closed · 페이지 사건: 페이지가 저절로 닫힘(…0.3초)」 → 걷음. 47 webkit의 닫힘은 로컬에서 재현되지 않음 — 다음 CI에서 나면 까닭이 같이 찍힘
- 남는 것: 화면 부품 memo(다시 그리기 자체를 줄임)는 하지 않았다 — 협업 요청 C-37 대안

## 11-5. CI admin 흐름 「끊은 연결 0」 — 바쁜 브라우저가 타이머만 실행하지 않아(기아 상태 — starvation) Keep Alive가 끊김(realtime 결함 · 2026-12-20)

- 증상: 410d7c4 CI admin firefox 08(A-2 사용자 · 권한)이 「AD-33 끊은 연결 0(기대 1)」로 빨강. 저장 직전 서버가 본 운영자 연결은 1인데 저장(PATCH) 순간 끊을 연결이 없었다
- 잰 것(08 사본에 기록 장치 — 레포 밖 · 걷음): 로컬 firefox 동시 4에서 옛 판 7/8 · 새 판(§11-4 고침 뒤) 5/8 실패 — 증상은 「끊은 연결 0」 · 「운영자 연결 0」 · 「다른 사용자의 연결이 바뀜」 · 「연결 목록 15초」로 모두 web 페이지 연결이 저절로 다시 붙은 꼴. 실패한 회의 운영자 web 페이지는 8.9 · 16.8 · 19.6초씩 setInterval이 돌지 않았고, 그 20초 동안 WebSocket 메시지 처리는 초당 12-36번(합쳐 수 ms) · rAF는 초당 2-6번 · setTimeout 콜백은 0번이었다 → 이벤트 루프는 돌았는데 타이머만 실행되지 못함(기아 상태) → PINGREQ를 못 보내 서버(Keep Alive 10초의 1.5배)가 15초에 끊음. 같은 때 사용자 페이지도 함께 멈춤. 기계: 8코어에 부하 평균 20-24(firefox 400-500%) — 그 사이 다른 세션의 시험도 돌았다. 동시 1에서는 지연 최대 190ms · 4/4 통과
- 틀린 가설(걷음): Firefox 뒤쪽 페이지 타이머 늦춤 — 예산 늦춤 · 뒤쪽 최소 간격 둘 · 싣는 동안 미룸 · 그리기 늦춤 설정을 모두 꺼도 멈춤이 그대로 · 페이지 셋을 75초 띄운 최소 재현은 모두 visible · 초점 있음 · 긴 멈춤 없음
- 원인: `MqttLink`가 PINGREQ를 쉼 타이머 하나로만 보냈다(마지막으로 보낸 뒤 Keep Alive). 브라우저가 타이머를 실행하지 못하면 메시지를 받고 있어도 PINGREQ가 나가지 않는다. 업계 사례: mqtt.js는 브라우저 타이머 늦춤 때문에 Keep Alive가 예기치 않게 끊기는 문제를 Web Worker 타이머(`timerVariant` · 5.4.0)로 풀었다 — 이 레포는 CSP에 `worker-src blob:`을 더해야 해서(판정 표 13 DR-9) 쓰지 않음
- 고침: `MqttLink`가 PINGREQ 시각(`idleDue` — 주입한 시계)을 적어 두고, 패킷을 받을 때마다 그 시각이 지났으면 곧바로 PINGREQ를 보낸다. PINGREQ를 보내면 남은 쉼 타이머를 지운다(두 번 보내지 않음). 웹 · 모바일 · 키오스크가 같은 연결을 쓴다. 시험 R-27 「타이머가 밀려도 받는 패킷이 있으면…」(두 어댑터 — `jump`으로 타이머 없이 시간만 흘림 · PINGRESP가 없는 브로커로 두 번 보내지 않음 · 판정 기한)
- 위반 주입: 받을 때 확인을 끔 → 새 시험 두 어댑터 빨강 · PINGREQ 때 쉼 타이머 지움을 끔 → 「expected 2 to be 1」 빨강 → 되돌림(사본 cmp 같음)
- 확인(원인을 주입 — 전역 규칙 5①): 08 사본에서 운영자 · 사용자 web 페이지의 setTimeout을 20초 붙잡음(메시지는 그대로 · clearTimeout도 맞춤) → 그 전후 서버가 본 운영자 연결 ID: 옛 판(07d6fee) 3/3 바뀜 · 새 판 3/3 같음(firefox 동시 1). 처음 만든 주입은 clearTimeout이 다시 건 타이머를 못 지워 새 판도 1/3 끊었다 — 주입 결함이라 고쳐 다시 잼
- 남는 것: 로컬 동시 4는 다른 세션 시험까지 겹쳐 기계가 넘쳐(`page.goto` 30초 시간 초과) 실패율로 판정하지 않았다. CI(동시 1)의 같은 증상은 이 원인으로 추정 — CI 페이지 기록은 볼 수 없음. 다음 CI에서 다시 나면 이 절에 적는다

## 11-6. Render 측정 결과(`pnpm measure:render` · 2026-12-20 16:58-19:08 · 공개)

사람이 터미널에서 돌림 · Node v26.13.1 · 쉬는 시간 17분 · 깨어나는 시간 3회 · 끝에 브라우저 · 연결을 닫음(`errors 0` · `closed true` — DR-22). 세션은 요약과 판정 줄만 읽었다.

| ID          | 결과                                        | 잰 것                                                                                                                                                             |
| ----------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-13(탭)   | **깨어 있음 — 바로 보고함(협업-요청 C-38)** | 보이는 web 관제 탭(관리자) 17분 — 화면이 보낸 REST 513건(분당 30 — W-1 · W-3 2초 주기) · MQTT 프레임 107개(분당 6 — PINGREQ) · 끝난 뒤 깨우기 0.1초 · 세대 그대로 |
| DR-13(MQTT) | 판정 불가(측정 도구 결함 — 아래)            | 연결 하나 · PINGREQ 91 · PINGRESP 89 · 15.3분에 끊김(닫힘 1006) · 1.7분 뒤 깨우기 0.4초 · 세대 그대로                                                             |
| DR-14       | 통과(측정) · 사람 몫 남음                   | web 회의실 탭을 숨긴 지 2분 15초 뒤부터 41분 동안 REST 0건 · MQTT 프레임 0개 → 다시 보이게 한 뒤 세대 바뀜(잠들었다 깸)                                           |
| DR-15       | 23.6초 · 12.6초 · 27.9초                    | 17분 쉰 뒤 첫 요청 → 첫 200 · 세 회 모두 세대 바뀜 · 문서 값 「약 1분」보다 빠름                                                                                  |
| DR-16       | 통과(측정) · 사람 몫 남음                   | 다시 보이게 한 때부터 「로컬 시뮬레이션」 10.6초(10초 넘게 답 없음 — D-019) → 「데모가 처음 상태로 돌아갔습니다」 · 「서버 연결」 19.2초 · 새 세대                |
| DR-20       | 통과(측정) · 사람 몫 남음                   | 18:00-18:15 예약(서버가 잠든 뒤 시작 · 끝) → 다시 열자 시드로 돌아감 · REST와 화면 모두 예약 없음 · 세대 바뀜                                                     |

DR-13(MQTT) 끊김의 원인(이 레포 측정 도구 결함):

- 시각: 마지막 HTTP 요청(로그인)이 07:58:56 · 15분이 차는 때 08:13:56 · PINGRESP는 89번째까지 왔고 그 뒤 PINGREQ 둘이 답 없음 · 08:14:17 끊김. 1.7분 뒤 첫 요청이 0.4초에 200이고 세대가 같다 → 서버 프로세스는 내려가지 않았다(잠들었다면 깨는 데 12-28초 · 세대가 바뀜 — DR-15)
- 원인: simulator는 붙어 있는 동안 토큰이 만료되면 연결을 끊는다(`apps/simulator/src/connections.ts` 만료 타이머 → DISCONNECT 0x87 · 플랜 3장 3번 「만료」 · 토큰 15분 — D-010 5번). 측정 도구는 로그인 한 번으로 연결해 토큰을 갱신하지 않았고, `openMqtt`가 서버 DISCONNECT를 읽지 않고 버려 까닭 없이 「깨어 있음」으로 요약했다(실제 앱은 `renewLink()`로 갱신 — HTTP 요청)
- 한계: 토큰 15분 = Render 수면 기준 15분이라 HTTP 없이 WebSocket만으로 15분을 넘겨 재는 것은 사용자 토큰으로 할 수 없다(새 토큰은 HTTP 요청). 대신 Render 공식 변경 기록(2026-02-24 — 무료 서버는 기존 연결로 들어오는 WebSocket 메시지가 있으면 깨어 있음)과 공식 문서 Free 쪽이 답한다 — 제어 프레임(ping · pong)이 드는지는 문서에 없고, 이 레포의 PINGREQ는 데이터 메시지다
- 고침: `scripts/lib/server-probe.mjs` 패킷 읽기를 `readPackets`로 떼어 DISCONNECT 이유 코드를 남기고(`closed`의 `serverReason`) · A 판정을 `mqttVerdict`로 떼어 서버가 먼저 끊은 회는 「판정 불가 — 서버가 n분에 끊음(토큰 만료 0x87)」로 적고 바로 보고하지 않음 · 스크립트 머리에 한계를 적음. 시험 `scripts/lib/server-probe.test.mjs` 넷(`pnpm test`에 넣음)
- 위반 주입: DISCONNECT 이유를 버림 → 4 중 2 빨강 · 끊긴 회를 무시 → 1 빨강 → 되돌림(cmp 같음). `pnpm smoke:local` 0(같은 `openMqtt` — CONNACK 0 · 화면 다섯)

DR-13 결론: 보이는 탭은 서버를 깨워 둔다 — REST 2초 주기(HTTP) 하나로도 그렇고, REST를 멈춰도 MQTT Keep Alive(들어오는 WebSocket 메시지)와 토큰 갱신(HTTP)이 깨워 둔다. 숨기거나 창을 내리면 2분 뒤 연결 · 주기를 놓아 잠든다(DR-14). 받아들일지 · 「보이는 채 입력 없이 n분이면 놓기」를 더할지는 사람이 정한다(C-38 — 권고안 받아들임으로 진행).

## 11-7. CI web 웹킷 「5초 타이머가 4718ms」 — 단계 길이를 그림 시각으로 잼(시험 결함 · 2026-12-20)

- 증상: 5784624 CI flow (web, webkit) 26 「W2-16 응답 성공에서 시간 초과까지 4718ms(기대 5,000)」 하나 빨강(다음 커밋 69d4cf7은 초록 — 돌릴 때마다 결과가 바뀌는 시험)
- 원인: 단언이 그림 기록(`ctx.watchControl` — rAF마다 화면을 읽어 `performance.now`를 적음)의 두 줄 시각을 뺐다. 앱 타이머는 상태가 된 때(core `statusAt`)부터 재고 그 전에는 시간 초과를 내지 않는데(`command.ts` tick — `event.at - statusAt < limit`면 그대로), 앞 상태(응답 성공)를 그린 때가 바쁜 주 스레드 · 화면 알림 간격(D-048)으로 늦으면 그 만큼 길이가 짧게 잡힌다. 아래 여유는 200ms뿐이었다
- 같은 꼴(실행기 정적 검사로 훑음): 23 W2-11 · 24 W2-11(가) · 25 W2-12(가) · 26 W2-12(나) · W2-16 · 28 W2-10(위 경계 — 뒤 상태 그림이 늦으면 길게 잡힘). 31(브로커 발행 시각) · 24 그림 순서 글은 같은 꼴이 아님
- 고침(한 번에): web 명령 칸이 `data-status-at`(앱 시계 ms)을 내보내고 그림 기록이 `statusAt`을 읽는다 → 도우미 `stateSpan(앞 줄, 뒤 줄)` 하나로 잰다. 타이머 단언의 아래 경계는 승인 값 그대로(3,000 · 5,000 — 코드가 보장) · 위 경계 그대로. 실행기가 흐름 모듈 · 도우미의 그림 시각 빼기(`.at - x.at`)를 막고, 그림 기록이 아닌 시각은 줄 끝 「// 단계 길이 아님: 까닭」으로만 통과
- 막는 검사 주입: `b.at - a.at`를 쓴 임시 모듈 → 실행기 종료 2 · 그 모듈 이름 → 걷음
- 원인 주입(전역 규칙 5①): 26에서 페이지 주 스레드를 0.7초마다 0.6초 막음 · chromium · webkit 각 4회(단언 16번) → 옛 꼴 4,353ms 한 번(옛 경계 4,800 아래 — CI와 같은 증상) · 새 꼴 16번 모두 5,000-5,601ms · 모듈 통과. 처음 주입(화면 알림 간격 1초)은 상세 화면이 조용해 응답 성공을 곧바로 그려 재현하지 못함 — 걷고 바꿈
- 확인: 바뀐 모듈 여섯(23 · 24 · 25 · 26 · 28 · 31) × 엔진 셋 동시 3 통과 — 앱 시각 W2-12(가) 3,000-3,001 · W2-12(나) 5,001-5,004 · W2-16 5,000-5,001ms

## 11-8. CI web firefox 50 「다시 시도」 누름 30초 — firefox 타이머 지연(추정 — 아래에서 CI는 아님으로 판명) · 실행기 진단 결함 둘(2026-12-20)

- 증상: 20f6d81 CI flow (web, firefox) 50 W1-58 `locator.click` 30초 시간 초과 — 실패 글에 「locator resolved to <button …> | attempting click action」뿐(동시 쌍 1 · 다른 59개 통과)
- 실행기 결함 1: 실패 글 요약(`brief`)이 「waiting for …」로 시작하는 줄을 모두 버려 누름이 멈춘 단계(「waiting for element to be visible, enabled and stable」)까지 지웠다 → 기다린 대상 줄만 뺌(견본 오류로 확인)
- 로컬 재현(firefox 50 동시 3 × 6 — 기계 부하 평균 7-16 · 다른 세션 시험이 함께 돎): 4-5/6 실패 · 증상이 갈림(이상 줄이 30초 안 보임 · 다른 화면 확인 표시 15초 · 403 뒤 다시 로그인 1번 · 새 연결 1번)
- 틀린 가설(걷음): ① firefox가 같은 출처 페이지를 한 주 스레드에 둠 — 페이지 셋 중 A를 3초 막는 동안 B evaluate 22ms(따로) ② 페이지가 hidden으로 보여 연결 · REST 주기를 놓음 — 레포 밖 기록 장치로 실패한 회의 모든 페이지가 끝까지 visible · 초점 · 보임 바뀜 0
- 잰 것(같은 기록 장치): 실패한 회마다 페이지의 1초 `setInterval`이 14-35초(길게는 70 · 144초) 돌지 않음 · 그 사이 연결이 끊겼다 다시 붙음(offline → server) · REST 2초 주기도 멈춤 → 위 증상이 모두 이것으로 설명됨(목록 갱신 없음 · 다시 로그인 · rAF가 늦으면 Playwright 「stable」 검사가 멈춤). §11-5와 같은 꼴(firefox만 타이머가 실행되지 못함(기아 상태 — starvation))
- 판정하지 않은 것: 로컬은 기계가 넘쳐(부하 평균 25까지 — 다른 세션의 Playwright · VS Code) 지연 길이 · 실패율을 CI(동시 1)의 근거로 쓰지 않았다. CI 실패가 같은 기아 상태인지는 CI 페이지 기록이 없어 **추정**. 레퍼런스(Mozilla 버그 1838761 · 1270059 등)는 수십 ms 단위로 수십 초 타이머 지연의 공식 설명은 찾지 못함
- 실행기 결함 2 · 증거 좁히기: 실패 글에 타이머 지연 증거가 없었다 → 실행기가 문맥마다 1초 기록기를 깔고 모듈이 실패하면 페이지마다 「타이머 지연: P0 최대 n초 · 3초 넘음 k번」을 붙임(3초 넘은 적이 없는 페이지는 뺌 · 멈춘 페이지는 3초 한도). 주입: 주 스레드를 4초 두 번 막고 던진 임시 모듈 → 「P0 최대 4.8초 · 3초 넘음 2번」 · 막지 않고 던진 모듈 → 붙지 않음 → 걷음
- 다음: CI에서 다시 나면 실패 글의 「타이머 지연」으로 기아 상태인지 가른다 — 기아 상태면 공용 해법(페이지 수 · 무거운 화면 줄이기 또는 타이머 지연에 견디는 기다림)을 그때 정하고, 아니면 멈춘 단계(결함 1 고침)로 다시 좇는다
- CI 결과(b7d1746 · c66a4aa): firefox 50이 다시 빨강(「W1-58 다른 화면 확인 표시 operator — 15초」)인데 실패 글에 타이머 지연이 붙지 않음 → 3초 넘게 늦은 페이지 없음 → **CI의 50 실패는 타이머 기아 상태가 아님**(위 추정을 걷음 · 로컬 재현의 긴 지연은 기계가 넘친 탓으로 봄). 같은 두 실행에서 webkit 페이지가 죽음(crash) 셋(web 33 · 48 · kiosk 13 — 그 전에는 §11-4의 47 하나) → 모든 페이지에 1초 기록기를 까는 실행기 변경과 때가 겹쳐 그 기록기를 걷음(내 쪽 완화 — 멈춘 단계를 남기는 `brief` 고침은 그대로). 다음 CI에서 죽음이 사라지는지로 관계를 가른다
- 남는 것: firefox 50 「다른 화면 확인 표시」 15초의 원인은 아직 모름 — 다음 실패 글의 멈춘 단계로 좇는다

## 11-9. 다시 뜰 때 처음 상태로(`pnpm check:restart` · DR-18 · 2026-12-20 · 공개)

- 명령: `--before`(20:19:01 — 깨우기 14.5초 · 세대 28070641) → 공개 주소를 16분 부르지 않음 → `--after`(20:35:20). 요약 `.measure-runs/20261220-203520-restart-요약.txt`
- `--before`가 만든 상태: 예약 rsv-1(room-a · 두 시간 뒤 15분 칸) · 단말 등록 kiosk-1 · 데모 계정 역할 바꾸기 시도 403 DEMO_LOCKED
- `--after` 결과 0(통과): 새 세대 5e8988ba(쉰 시간 16.1분 · 깨우기 13.7초) · 예약 목록 200에 rsv-1 없음 · 단말 목록 200에 kiosk-1 없음 · demo-user 역할 시드 그대로(user) · 옛 토큰 401
- 한계: 옛 토큰 401은 토큰 수명(15분)만으로도 나므로 「다시 뜸」의 근거는 새 세대 줄이다. 로컬 배선 확인(다시 띄움 → 0 · 다시 띄우지 않음 → 3 「확인 불가」)은 명령을 만들 때 했다

## 11-10. CI 리눅스 웹킷 — 페이지 죽음 · 초점이 옮겨 가지 않음(추정 — 증거 좁히기 · 2026-12-20)

- 집계(완료한 CI 24번 · 8b15b5c-432597e): webkit 흐름 빨강 11번. 꼴 A 페이지 죽음 6건(web 33 · 47 · 48 · kiosk 13 · 14 · admin 05 — 실행 5번). 꼴 B 초점 기다림 5건(web 48 시각 고르기 「화살표 뒤 초점 옮김」 60 · 64 · web 36 같은 단언 91 · 57 「Esc로 고름 풂」 · 48 「점검 7 닫으면 연 칸으로 초점」). 그 밖 26 「4718ms」(§11-7에서 고침)
- §11-8의 「1초 기록기 탓」 가설을 걷음: 기록기를 걷은 뒤(d0bb020) de34894는 초록이었지만 432597e에서 kiosk 14가 다시 죽음(`waitForResponse` 도중)
- 레퍼런스: Playwright 이슈 43070 — webkit-2287(1.60)부터 webkit-2359(1.63 — 이 레포 판)까지 리눅스에서 goto + reload 때 내용 프로세스 SIGSEGV · 1.59(2272)는 통과 · 보고는 jammy 이미지이고 noble 결과 없이 닫힘 · 고친 판 없음. 이슈 43949(pushState 기록을 reload한 뒤 goto)는 1.57에서 고쳐 해당 없음. 1.64-1.66.1 릴리스 노트에 리눅스 웹킷 죽음 고침이 없다 → 판을 올리는 것은 근거가 없어 하지 않음. 죽은 여섯 모듈 중 reload를 쓰는 것은 둘(33 · 48)이고 kiosk 13 · 14 · admin 05는 goto · reload가 없다 → 43070 꼴인지 모름
- 로컬 재현 없음 — 맥 webkit은 같은 판이지만 리눅스가 아니다. 실패 글에는 「Page crashed」 · 「마지막: false」뿐이라 A의 신호(SIGSEGV · 단언 · 메모리) · B의 까닭(키가 목록 밖으로 감 · 창 초점 없음 · 목록을 다시 그림)을 가를 수 없었다
- 증거 좁히기(실행기 · CI): ① CI webkit 흐름 작업에 `DEBUG=pw:browser` — 브라우저 프로세스의 끝남 신호 · 표준 오류가 작업 기록에 남음(클라이언트 `launch({ logger })`는 `api` 줄만 받아(잼) 디버그 갈래를 씀 · 맥에서는 띄움 · 닫힘 일곱 줄뿐) ② 죽음 기록에 모듈 시작부터 걸린 초 ③ 모듈이 실패하면 열린 페이지마다 「그때 페이지」 — 초점 요소 · 창 초점 · 보임 · 목록 칸 수 · `data-focused` 칸 · 초점 요소의 칸 · 스크롤(넘치는 조상) · 대화상자 수(멈춘 페이지는 2초에 놓음). 초점 단언 11자리(web · admin · kiosk)를 모듈마다 고치지 않고 실행기 한 곳에서 모두 덮는다
- 주입(임시 모듈 둘 — 걷음): chromium `chrome://crash` → 「페이지가 죽음(crash · 0.6초) · 그때 페이지: / — 읽지 못함(Target crashed)」. 시각 고르기를 열고 화살표 40번 뒤 거짓 기다림 → webkit · chromium 모두 「초점 div option 14:30 · 창 초점 있음 · visible · 목록 96칸 · 초점 칸 58 · 활성 칸 58 · 스크롤 1653/2985 · 대화상자 2」. 처음 판은 목록 자신의 스크롤을 읽어 0/0 → 넘치는 조상으로 고침
- 다음: CI에서 다시 나면 A는 `pw:browser` 줄로 43070 꼴 · 메모리 · 다른 것을, B는 「그때 페이지」로 키가 목록 밖으로 갔는지(활성 칸 -1 · 창 초점 없음) · 목록이 다시 그려졌는지를 가른 뒤 공용 해법을 정한다
- 장치 첫 CI(175d60d) — A: web 23이 30.6초에 죽음. 작업 전체의 `pw:browser` 출력에서 잡음(새 페이지마다 「is-controlled-by-automation … CRITICAL」 — 통과한 kiosk · admin webkit에도 있음)을 빼면 남는 것은 한 줄 「WebKit encountered an internal error. This is a WebKit bug. … WebLoaderStrategy.cpp(704) internallyFailedLoadTimerFired」(13:46:21 UTC)뿐. 이 줄은 WebKit 하위 프로세스(네트워크 · 내용)가 죽었다는 증상이다(Playwright 이슈 34450 — CI에서 무작위 · 다시 돌리면 통과 · 그때는 앞에 Mesa 오류 줄이 있었고 이번에는 앞선 줄 없음). 모듈 시작 시각이 기록에 없어 그 줄이 23의 죽음인지 가르지 못했다 → 모듈 줄에 「(시:분:초 UTC 시작)」 · 죽음 기록에 UTC 시각을 붙임(chromium 주입 — 「실패 1.2초(13:56:28 UTC 시작)」 · 「crash · 1.0초 · 13:56:29 UTC」 → 걷음)
- 같은 175d60d — firefox 50이 다시 빨강(「anomaly-retry」 30초). 「그때 페이지」에서 dashboard 넷 중 셋이 「읽지 못함(멈춤)」 — 실패한 때 그 페이지들의 주 스레드가 2초 넘게 답하지 않았다. §11-8의 「CI 50은 타이머 기아 상태가 아님」은 실패 글에 타이머 지연이 없다는 데서 낸 판정이었으나, 페이지가 막혀 있었다는 것은 이번에 확인됨 → 그 판정을 다시 열고 원인(페이지 넷 · 2코어 · 다시 그리기 비용)을 좇는다
- measure(같은 432597e · CI 맥): W2-42 세 회차 모두 「기계 바쁨 — 무효」(firefox 타이머 늦음 p95 348 · 232 · 280ms · 한도 200) → D-044대로 빨강. b255e0d에 이어 둘째 — 협업 요청 C-1(「문턱 300」이면 셋 중 둘 유효)에 근거로 더함

## 11-11. CI firefox 50 페이지가 답하지 않음 — 한 페이지 · 브라우저 · 실행기를 가르는 기록 · 리눅스 되풀이 작업(추정 — 증거 좁히기 · 2026-12-21)

- 증상(175d60d CI flow (web, firefox)): 50 W1-58 운영자 페이지 「다시 시도」(`anomaly-retry`)가 30초 안 보임(261줄 `retry.waitFor`). 「그때 페이지」 — 열린 dashboard 넷(관리자 · 운영자 · 일반 사용자 · LA 시간대 운영자 — 문맥을 연 차례) 중 앞 셋 「읽지 못함(멈춤)」 · 넷째만 읽힘(초점 단추 · 창 초점 · visible)
- 걷은 가설: ① 같은 출처 페이지가 한 콘텐츠 프로세스를 나눠 씀 — Playwright firefox 설정(`playwright.cfg`)이 `dom.ipc.processCount` 60000 · 「new pages get a new process」 → 페이지마다 프로세스가 따로 ② 운영자 페이지의 끊긴 목록 조회를 앱이 간격 없이 다시 보내 가로채기가 붙잡음 — 주기 2초(`poll.ts`) · 조회 다시 시도 끔(`App.tsx` `retry: false`) · 주기는 진행 중 조회를 끊지 않음 → 간격 없는 다시 보내기 없음 ③ 백그라운드 탭 타이머 제한(최소 1초 · 30초 뒤 예산 — Mozilla 버그 1362322 등) — §11-8 기록에서 페이지가 끝까지 visible · 창 초점 있음이라 수십 초 멈춤을 설명하지 못함
- 기록 장치의 빈틈: 「그때 페이지」가 페이지를 차례로 2초씩 읽었다 → 브라우저나 실행기(Node — vite preview의 /api · /mqtt 프록시와 Playwright 클라이언트가 함께 돎) 전체가 6초쯤 멈췄다 풀려도 앞 페이지만 「멈춤」으로 찍힌다. 이번 기록으로는 「앞 셋이 따로 멈춤」과 「전체가 멈췄다 풀림」을 가를 수 없다
- 고친 것(실행기): ① 「그때 페이지」를 동시에 읽고 페이지마다 걸린 ms를 적음 · 한도 10초 ② 페이지 타이머 기록 되살림(§11-8에서 웹킷 죽음과 때가 겹쳐 걷었으나 걷은 뒤에도 죽음이 다시 나 관계 없음 — §11-10) — 1초 주기의 가장 긴 틈 · 그 끝 UTC 시각 · 3초 넘은 횟수 · 마지막 틱 뒤 지난 초 ③ 실행기 Node 이벤트 루프 지연 — 250ms 주기의 가장 긴 지연 · 끝 UTC 시각 · 1초 넘은 횟수(실패 줄 끝) ④ `ONLY` 빈 값은 「모두」(빈 이름 하나로 읽어 멈추던 것)
- 주입(임시 모듈 둘 — 걷음 · firefox): 페이지 A를 5초 막았다 풀고 페이지 B를 15초 막는 중에 던짐 → 「A 22ms — 타이머 최대 틈 5.8초(…UTC 끝) · 3초 넘음 1번 / B 10001ms — 읽지 못함(10초 넘음) · 실행기 루프 최대 지연 7ms」. 실행기 Node를 3초 막고 던짐 → 「페이지 11ms — 최대 틈 1.1초 · 실행기 루프 최대 지연 2861ms(…UTC 끝) · 1초 넘음 1번」 → 세 갈래(한 페이지 · 브라우저 전체 · 실행기)가 갈린다
- 되풀이 작업: `.github/workflows/flow-repeat.yml`(손으로 부름 · push에는 돌지 않음) — gate.yml flow와 같은 리눅스 2코어 실행기에 `ONLY` · `REPEAT` · `WORKERS` 입력. 맥에서는 재현되지 않으므로(§11-8 로컬 재현은 기계가 넘친 때뿐) 고치기 전 실패율을 같은 기계에서 잰다(전역 규칙 5 ②)
- 다음: 50 × 15(동시 1 · 동시 2)를 CI에서 재고, 실패하면 새 기록으로 갈래를 가른 뒤 공용 해법을 정한다. 50만 따로 돌려 실패가 없으면 앞 모듈이 남긴 상태 · 누적 부하 쪽으로 좁힌다

## 12. 추적표 — 판정 줄 → 시험 · 증거

| ID          | 결과                   | 시험 · 증거                                                                                                                         |
| ----------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| DR-1        | 배포 뒤                | `scripts/deploy/vercel.mjs` 첫 걸음 `vercel whoami` = `kriedombu` · 다르면 멈춤(--scope로 돌리지 않음) · Render 워크스페이스는 사람 |
| DR-2        | 사람                   | 첫 배포 승인 — §11                                                                                                                  |
| DR-3        | 통과                   | `scripts/deploy/targets.mjs` · `render.yaml` 이름 · 시험 「DR-3 · DR-5 · DR-6 · DR-7 render.yaml …」                                |
| DR-4        | 통과                   | vercel.json 셋(SPA 되돌림 · Pro 기능 없음) · 시험 「DR-4 · DR-9 · DR-10 …」 · `deploy --dry` 공개 꼴 빌드 · 주입 I1                 |
| DR-5        | 배포 뒤                | `render.yaml`(DEMO_MODE 1 · REVIEW_MODE 0 · TRUST_PROXY 1 · HOST) 시험 통과 · Node 26은 배포 로그(§10)                              |
| DR-6        | 통과                   | `autoDeployTrigger: "off"` · 시험 · §10 달라진 것                                                                                   |
| DR-7        | 통과                   | `check:wake` 0 · 시험 · 주입 I3                                                                                                     |
| DR-8        | 배포 뒤                | `check:review-off`(공개 주소 인자) · `smoke:public`                                                                                 |
| DR-9        | 통과(로컬)             | `check:headers` 0 · `csp.test.ts` 셋 · 주입 I1 · I2 · 공개 판 위반 0은 배포 뒤 `public:headers` · `smoke:public`                    |
| DR-10       | 통과(로컬)             | `X-Robots-Tag: noindex` · 주입 I1 · 공개 판은 배포 뒤                                                                               |
| DR-11-DR-12 | 배포 뒤                | 공개 주소에서 사람(§11 5번)                                                                                                         |
| DR-13       | 사람 결정(C-38)        | §11-6 — 보이는 탭은 깨워 둠(바로 보고함) · MQTT만 줄은 판정 불가(토큰 15분) · Render 변경 기록 2026-02-24                           |
| DR-14       | 통과(측정) · 사람      | §11-6 — 숨긴 지 2분 15초 뒤 REST 0 · MQTT 0 → 잠듦 · 실제 탭은 사람                                                                 |
| DR-15       | 통과(측정)             | §11-6 — 23.6 · 12.6 · 27.9초                                                                                                        |
| DR-16       | 통과(측정) · 사람      | §11-6 — 로컬 시뮬레이션 10.6초 → 처음 상태 · 서버 연결 19.2초 · 새 세대                                                             |
| DR-17       | 통과(로컬)             | `smoke:local` CONNACK 0 · `/api/state` 200 · 공개 판은 배포 뒤                                                                      |
| DR-18       | 통과(공개)             | §11-9 — `check:restart` 0 · 새 세대 · 예약 · 단말 시드로 · 권한 DEMO_LOCKED 그대로 · 옛 토큰 401                                    |
| DR-19       | 통과(줄) · 배포 뒤(값) | 시작 로그 `runtime` 줄 · 시험 「시작 로그 한 줄」 · 공개 판 값은 Render 로그                                                        |
| DR-20       | 통과(측정) · 사람      | §11-6 — 잠든 동안의 예약 → 시드 · REST와 화면에 없음 · 세대 바뀜                                                                    |
| DR-21       | 사람                   | 배포 보고마다 사용량                                                                                                                |
| DR-22       | 통과(스크립트) · 사람  | 연기 시험 · 대표 화면 스크립트가 끝에 브라우저 · 서버를 닫음 · 공개 주소 탭은 사람                                                  |
| DR-23-DR-24 | 배포 뒤                | 공개 주소에서 사람 · 아래 층 KI-68                                                                                                  |
| DR-25       | 통과(로컬) · 배포 뒤   | `smoke:local` 10/10 · 주입 I6 · `smoke:public`은 배포 뒤 한 번                                                                      |
| DR-26-DR-27 | 배포 뒤                | 공개 주소 측정 · 사람                                                                                                               |
| DR-28       | 통과                   | `check:readme`(gate:fast) · `check-readme.test.mjs` · 주입 I4                                                                       |
| DR-29       | 통과                   | README 「한 줄 설명」                                                                                                               |
| DR-30       | 통과 · 사람            | `docs/screenshots/` 네 장 · `pnpm capture:screens` · 그림 속 글자는 사람                                                            |
| DR-31       | 배포 뒤                | README 「공개 주소」 자리 표시                                                                                                      |
| DR-32       | 사람                   | README 「2-3분 시연 영상」 자리 표시 · 영상은 레포 밖(정할 것 11번)                                                                 |
| DR-33-DR-37 | 통과                   | README 절 · 실행 명령은 돌린 것만                                                                                                   |
| DR-38-DR-39 | 통과 · 사람            | README 대조표 ① ② ③ · 정직 표시                                                                                                     |
| DR-40       | 통과                   | README 〔문서〕 · 〔돌려 봄〕 표시 · 이 문서 §10                                                                                    |
| DR-41-DR-49 | 통과                   | README 절(차례 검사가 제목을 봄) · DR-43 표는 플랜 281-304행 그대로 · DR-48 판은 실제 판(§10)                                       |
| DR-50-DR-52 | 통과                   | README 가드 절 그대로 · 「하지 않는 것」 · 다른 항목 자리 · 데스크톱 절은 고치지 않음                                               |
| DR-53       | 게이트 · 사람          | `check:secrets` 0 · 가드는 커밋 훅이 봄 · 레포 이름과 설명은 사람                                                                   |
| DR-54-DR-56 | 사람                   | `docs/녹화-차례.md` · `pnpm demo` 키 60 · 녹화 조건 기록 표                                                                         |
| DR-57       | 배포 뒤 · 사람         | 공개 주소 독립 검증                                                                                                                 |
| DR-58-DR-59 | 통과                   | 이 문서                                                                                                                             |
| DR-60       | 사람                   | 비공개 면접 노트(레포 밖)                                                                                                           |

다시 잰 것(이 문서를 쓴 뒤 · 원시 종료 코드): `pnpm gate:fast` 0(67초 — node 시험 51 · workspace vitest 모두 통과) · `pnpm check:readme` 0 · `pnpm check:lock` 0 · `pnpm check:secrets` 0. 화면 흐름 E2E 전체(앱 셋 × 엔진 셋)와 `pnpm gate`는 돌리지 않았다 — 이번에 돌린 것은 web `05-dashboard-values`(chromium · webkit) · admin `04-status`(webkit)뿐이고 나머지는 CI에 맡긴다.

# 검증 기록 — 먼저 순서 12: apps/desktop 키오스크를 감싸는 Electron 껍데기(DT-41 · DT-42)

> 판정 표 `12-desktop.md`의 검증 기록 · 추적표 문서. 절마다 AI 첫 구현 → 첫 시험 결과 → 디버깅 → 틀린 원인 → 사람의 결정 → 고친 구현 → 재시험 차례로 적는다. 추적표는 11과 같이 이 문서 끝(§12)에 둔다.
> §1-§12는 ① 몫(개발 실행 층 「desktop·개발」 줄 · 게이트 · 문서 줄의 초안)이다. ② 몫(묶은 앱 줄 DT-\*b · Fuses · 설치 파일 · README 본문)은 §13-§20에 이어 적고, §12 추적표의 묶음 줄을 채웠다.
> 「사람의 결정」 칸의 「권고안으로 진행 · 답 기다림」은 사람의 답을 기다리지 않고 권고안으로 만든 것이다. 답이 권고안과 다르면 그 절의 고친 구현 · 재시험을 다시 한다(§11).
> 도구: Electron 45.8.2 · Playwright 1.63 `_electron` · vitest — 메인 프로세스 값(`getLastWebPreferences()` · `Menu.getApplicationMenu()` · 창 상태)은 `app.evaluate`로, 렌더러 값(DOM · 저장소 · 네트워크 응답 · 콘솔)은 page로 읽었다. 원시 출력은 쓰기 에이전트의 임시 폴더(메인 세션 보고에 경로)에 있다. 판정 표 12의 증거 칸은 고치지 않고 증거를 이 문서에 둔다.

## 표 1. 부하 — 새 시험 · 고친 시험 10번(`REPEAT`)

키오스크 창이 화면 전체를 덮고 사례가 창 하나를 쓰므로 동시 실행(WORKERS)은 하지 않고 한 줄로 되풀이했다(같은 포트를 쓰는 다른 검사와도 함께 돌리지 않음). 한 번에 600초를 넘지 않게 나눴다.

| 묶음         | 사례                                                   | 결과             | 시간  |
| ------------ | ------------------------------------------------------ | ---------------- | ----- |
| 1 `REPEAT=4` | 전체 15                                                | 60/60            | 273초 |
| 2 `REPEAT=2` | 전체 15                                                | 30/30            | 163초 |
| 3 `REPEAT=2` | 전체 15                                                | 30/30            | 159초 |
| 4 `REPEAT=2` | 전체 15                                                | 30/30            | 163초 |
| 5 `REPEAT=4` | DT-15a · DT-10a(묶음 1이 돈 뒤 고친 판 — 2-5에서 10번) | 8/8              | 72초  |
| 합           | 사례마다 10번(DT-15a · DT-10a는 고친 판 10번)          | 158/158 · 실패 0 |       |

DT-10a 다시 붙기 간격(묶음 5): 2305 · 4053 / 1777 · 4800 / 2391 · 3289 / 1656 · 4605ms(늘어남). DT-8a 이어 죽음 1097ms · 멈춤 뒤 다시 띄움 10001ms · DT-11a 823 · 1997 · 3816ms(첫 1회).

## 표 2. 디버깅 사례 — 칸별

| 칸            | 사례                                                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 메인 프로세스 | §1 렌더러 `window.close()`는 창의 `close` 사건 없이 `closed`로 감 · §3 실패한 이동도 `did-finish-load`를 냄(잰 순서 fail → finish · `did-navigate` 없음) · §6 DevTools가 붙으면 `unresponsive`가 나지 않음 |
| DOM           | §5 kiosk K-2 띠 · 방 이름 · 단추 잠금을 렌더러가 죽은 뒤 메인 `executeJavaScript`로 읽음                                                                                                                   |
| 네트워크      | §7 오프라인 흉내 뒤 12초 동안 연결 모드 「서버 연결」 그대로(웹소켓) · DT-19a 응답 머리글 `Content-Security-Policy` = kiosk `contentSecurityPolicy()`                                                      |
| 콘솔          | DT-19a CSP 위반 0(정상 K-1 → K-2) · 위반 주입(스크립트 · 연결 · 그림)은 `securitypolicyviolation`로 잡힘                                                                                                   |
| 입력          | §8 Playwright 키보드는 메인의 `before-input-event`를 거치지 않음 → `webContents.sendInputEvent`로 바꿈                                                                                                     |
| 저장소        | DT-31a 렌더러 저장소(session · local · IndexedDB · 쿠키) 0 · 앱 데이터 폴더 utf8 · utf16le 원문 0                                                                                                          |

## 1. 렌더러가 창을 닫으면 앱이 끝남(앱 결함 · DT-7a)

- AI 첫 구현: 창의 `close` 사건을 `preventDefault()`로 막음 · 창이 모두 닫히면 `app.quit()`.
- 첫 시험 결과: DT-7a 「렌더러 `window.close()` 뒤 창 1」 빨강 — 앱 프로세스가 끝남.
- 디버깅: 탐침으로 메인 사건 순서를 찍음 — 렌더러 `window.close()`는 webContents close → destroyed → 창 `closed`로 가고 창의 `close` 사건을 내지 않음.
- 틀린 원인: 막는 자리를 창 `close` 하나로만 둠 · `window-all-closed`가 늘 끝냄.
- 사람의 결정: 정한 값 없음(정할 것 11번은 단축키 목록만) → 권고안으로 진행 · 답 기다림(§11 C-2): 끝내기 요청(`before-quit`)이 아닌데 창이 없어지면 창을 다시 만든다.
- 고친 구현: `window-all-closed`는 끝내기 요청 중에만 끝냄 · 끝내기 요청이 아닌 `closed`는 다시 띄우기 길(`recover("window-gone")` — §5와 같은 간격)로 새 창 + kiosk.
- 재시험: DT-7a 통과(창 id 바뀜 · K-1 · 키오스크 모드) · 주입 I14b 빨강.

## 2. Electron이 막은 이동 뒤 Playwright 누름이 멈춤(시험 결함 · DT-15a)

- AI 첫 구현: 다른 출처 링크를 `locator.click()`으로 누름.
- 첫 시험 결과: DT-15a 시간 초과(사례 240초).
- 디버깅: 메인은 `blocked-navigation`을 곧바로 기록 · `isLoading()` 거짓 · 화면 그대로(탐침). Playwright 이슈 #38077 — `will-navigate`에서 `preventDefault()`로 막힌 이동을 Playwright가 끝나지 않는 이동으로 기다려 Locator 동작이 멈춤.
- 틀린 원인: 앱이 아니라 시험 도구가 막힌 이동을 기다림.
- 사람의 결정: 필요 없음(시험 도구 쪽).
- 고친 구현: 이 사례의 누름은 `page.evaluate(() => el.click())`(DOM 누름 — 같은 이동 요청이 렌더러에서 남).
- 재시험: DT-15a 통과 · 주입 I5 빨강.

## 3. 받지 못한 kiosk 주소를 「열림」으로 셈(앱 결함 · DT-11a)

- AI 첫 구현: `did-finish-load`에서 창 주소가 허용 출처면 「kiosk 열림」 · 다시 붙기 셈을 0으로.
- 첫 시험 결과: DT-11a 「다시 시도 간격 1 · 2 · 4초」 빨강 — 간격이 늘 1초 안팎(`attempt` 1에 머묾).
- 디버깅: 탐침으로 사건 순서를 찍음 — `did-start-navigation(kiosk)` → `did-fail-load -102` → (안내 쪽 이동 시작) → `did-finish-load`(`getURL()`이 실패한 kiosk 주소) → `did-navigate(안내 쪽 200)`. kiosk 주소의 `did-navigate`는 없음.
- 틀린 원인: 실패한 이동도 그 주소로 `did-finish-load`를 냄 — 창 주소만으로 「받음」을 판단함.
- 사람의 결정: 필요 없음(간격은 승인 값 D-010 2번).
- 고친 구현: 허용 주소 문서가 실제로 들어선 때(`did-navigate` · HTTP 응답 코드 > 0)만 `committed` · 메인 프레임의 새 이동 시작마다 지움 · `did-finish-load`는 `committed`일 때만 「열림」.
- 재시험: DT-11a 간격 823 · 1997 · 3816ms 통과 · 주입 I21(옛 판단으로 되돌림) 빨강.

## 4. 렌더러가 죽은 뒤 Playwright page를 다시 쓸 수 없음(시험 결함 · DT-8a · DT-33)

- AI 첫 구현: 렌더러를 죽인 뒤 같은 `page`로 K-2를 기다림.
- 첫 시험 결과: 「kiosk 서버 연결 … 20000ms 안에 되지 않음(마지막: page.evaluate: Target crashed)」.
- 디버깅: 탐침 — 죽은 뒤 `app.windows()` 1 · 같은 page 객체 · `window` 사건 없음 · 다시 뜬 뒤에도 `Target crashed`. Playwright 1.63 소스: 죽으면 page lifecycle을 `crashed`로 · 세션을 `_markAsCrashed()` — 되돌리는 길 없음. Electron은 같은 대상에서 렌더러만 갈아 끼움.
- 틀린 원인: 시험 도구의 한계 — 앱은 다시 띄웠음(메인 기록 `renderer-gone` → `kiosk-loaded`).
- 사람의 결정: 필요 없음(시험 도구 쪽).
- 고친 구현: `harness.mjs` `view` — 메인의 `webContents.executeJavaScript`로 지금 렌더러를 읽는 page 대역(evaluate · context). kiosk 도우미(`waitKiosk` · `doorView` · `kioskStorage`)를 그대로 씀.
- 재시험: DT-8a · DT-33 통과 · 주입 I18 · I19 빨강.

## 5. 렌더러 죽음 · 이어 죽음 간격(근사 · DT-8a)

- 정할 것 6번은 「처음은 곧 · 이어 죽으면 다시 붙기 간격대로」만 정했다. 「이어 죽음」 셈을 언제 처음으로 돌릴지 정한 값이 없어 다시 붙기 간격의 가장 긴 값(30초)을 다시 썼다(`values.js` `CRASH_STREAK_RESET_MS`) → 권고안으로 진행 · 답 기다림(§11 C-3).
- 잰 값: 첫 죽음 0ms · 이어 죽음 1097ms(1초 ±20%) · 멈춤 사건 뒤 다시 띄움까지 10001ms.

## 6. DevTools가 붙으면 멈춤(`unresponsive`)을 알리지 않음(시험 한계 · DT-8a)

- AI 첫 구현: 렌더러를 끝없는 고리로 멈추고 입력 하나를 보내 Chromium 멈춤 감시를 깨움.
- 첫 시험 결과: 60초 동안 `unresponsive` 없음.
- 디버깅: 탐침 — 고정 쪽(CSP 머리글이 있는 작은 http 서버)에서 마우스 · 키 입력을 1초마다 45초 보냄 → 사건 없음. Chromium `WebContentsImpl::ShouldIgnoreUnresponsiveRenderer()`가 디버거가 붙은 렌더러의 멈춤을 무시함(브레이크포인트에 선 렌더러를 멈춤으로 보지 않게) — Playwright가 DevTools 프로토콜로 붙어 있음.
- 틀린 원인: 시험 도구가 붙은 채로는 Chromium 감지를 일으킬 수 없음.
- 사람의 결정: 권고안으로 진행 · 답 기다림(§11 C-4) — 렌더러는 실제로 멈추게 두고, 창의 `unresponsive` 사건만 시험이 낸다(`BrowserWindow.emit`). 앱이 받은 뒤 10초 타이머 → `forcefullyCrashRenderer` → 다시 띄우기를 잼 · 곧 풀린 멈춤(`responsive`)은 다시 띄우지 않음을 함께 잼. 감지 자체는 사람 확인(DT-8b · DT-40)으로.
- 재시험: DT-8a 통과 · 주입 I19(10초 뒤 끊지 않음) 빨강.

## 7. 오프라인 흉내가 웹소켓에 닿지 않음(판정 표 방법 · DT-10a)

- AI 첫 구현: 판정 표의 방법 `session.enableNetworkEmulation({ offline: true })`만.
- 첫 시험 결과: DT-10a 「끊김 안내 30초 안에 되지 않음」.
- 디버깅: 탐침 — 오프라인 + `closeAllConnections()` 뒤 12초 동안 연결 모드 「서버 연결」 그대로. Chromium 오프라인 흉내는 열린 웹소켓에 닿지 않는다(Chromium 이슈 트래커 362210027 · 같은 보고가 firefox에도).
- 틀린 원인: 판정 표가 고른 방법이 kiosk의 실시간 연결(MQTT 웹소켓)을 끊지 못함.
- 사람의 결정: 권고안으로 진행 · 답 기다림(§11 C-5) — REST는 판정 표 방법(오프라인 흉내)으로, 웹소켓은 kiosk 흐름 시험과 같은 손잡이(`kioskSocket` — Playwright `routeWebSocket`)로 함께 끊는다.
- 고친 구현: `cases-life.mjs` DT-10a — 손잡이를 건 뒤 한 번 다시 읽고(손잡이는 새 문서부터) 체험 단말 → 오프라인 + 끊음 → 끊김 글 · 단추 잠금 · 다시 붙기 세 번 간격이 늘어남 → 되살림 → 서버 연결 · 같은 문서(창 id · 문서 표시 값 · `kiosk-loaded` 수 그대로).
- 재시험: DT-10a 통과.

## 8. Playwright 키보드가 메인의 키 막기를 거치지 않음(시험 결함 · DT-27)

- AI 첫 구현: `page.keyboard.press("Tab" · "Escape")`로 K-3 초점 가둠 · Esc를 잼.
- 첫 시험 결과: 통과.
- 위반 주입 I22: 메인에 `before-input-event`로 Esc · Tab을 삼키는 키 막기를 넣음 → **그래도 통과**(빨강이 나지 않음).
- 디버깅: Playwright 키는 DevTools 프로토콜 `Input.dispatchKeyEvent`로 렌더러에 바로 가고, Electron `before-input-event`(메인의 키 막기 자리)는 브라우저 쪽 입력 길에서 남. Electron 자체 시험은 이 사건을 `webContents.sendInputEvent`로 잰다.
- 틀린 원인: 시험이 DT-27이 지키려는 길(메인 키 막기)을 지나지 않음 · Tab 뒤 「대화상자 안」만 봐서 Tab이 삼켜져도 통과.
- 사람의 결정: 필요 없음.
- 고친 구현: 키는 `webContents.sendInputEvent`(keyDown · keyUp)로 · Tab마다 초점이 옮겨질 때까지 기다린 뒤 대화상자 안인지 · 돈 자리 셋 이상.
- 재시험: 통과 · 주입 I22b(Esc · Tab 삼킴) 「Tab 1번 초점이 옮겨짐」 빨강 · I22c(Esc만) 「Esc로 닫힘」 빨강. 운영체제 메뉴 단축키(Cmd+W 등)는 이 길로도 닿지 않아 사람 몫(DT-7b) 그대로.

## 9. 위반 주입 — 판정 줄마다(사본 cp로 되돌림 · cmp 같음)

주입은 줄마다 코드 한 곳이다. 원본은 임시 폴더에 cp로 떠 두고 검사 뒤 cp로 되돌린 다음 `cmp`로 같음을 확인했다(23건 모두 「같음」). kiosk 소스 주입(I23)은 kiosk를 다시 빌드해 재고 되돌린 뒤 다시 빌드했다.

| 주입 | 판정 줄              | 주입(파일 — 고치기 전 판)                                                                         | 실패 글(검사)                                                                                                                                                                                            |
| ---- | -------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1   | DT-14a               | `main.js` `sandbox: false`                                                                        | 린트 「sandbox: false — 샌드박스를 끄지 않는다(DT-14)」 · 「DT-14a 기본값 셋 {… sandbox:false …}」(DT-1 사례) · 「DT-11a 안내 쪽 보안 기본값」                                                           |
| I2   | DT-14a · DT-17a      | `main.js` `contextIsolation: false`                                                               | 린트 「contextIsolation: false — 격리를 끄지 않는다」 · 「DT-14a 기본값 셋」 · 「DT-17a 내보낸 것 {keys:null}」                                                                                          |
| I3   | DT-14a               | `main.js` `nodeIntegration: true`                                                                 | 린트 「nodeIntegration: true — 렌더러에 Node를 열지 않는다」 · 「DT-14a 기본값 셋 {nodeIntegration:true …}」                                                                                             |
| I4   | DT-22a               | `main.js` `webviewTag: true`                                                                      | 린트 「webviewTag: true — <webview>를 쓰지 않는다」 · 「DT-22a 위험 설정」                                                                                                                               |
| I5   | DT-15a               | `policy.js` `isAllowedUrl` → `url.startsWith(origin)`                                             | 단위 「…@attacker.example/: expected true to be false」 · 「DT-15a 메인 기록 blocked-navigation 15000ms 안에 되지 않음」                                                                                 |
| I6   | DT-16a               | `main.js` 새 창 처리기 `action: "allow"`                                                          | 「DT-16a 창 6 · window.open null false,false」                                                                                                                                                           |
| I7   | DT-17a               | `preload.cjs` 함수 `send` 하나 더                                                                 | 단위 「내보내는 이름 · 함수 · 채널」 · 「DT-17a 내보낸 것 {keys:[… "send"]}」                                                                                                                            |
| I8   | DT-18a               | `policy.js` 저장 인자 수 검사 끔                                                                  | 단위 「입력 꼴이 다르면 거절」 · 「DT-18a 틀린 입력이 통과 {… two:{ok:true}}」                                                                                                                           |
| I9   | DT-18a               | `policy.js` 보낸 프레임 출처 검사 지움                                                            | 단위 「… 다른 출처는 거절」 · 「DT-18a 다른 출처 프레임 호출 ok」                                                                                                                                        |
| I10  | DT-19a               | `main.js` CSP 머리글 없는 kiosk 문서를 통과시킴                                                   | 「DT-19a 메인 기록 blocked-no-csp 15000ms 안에 되지 않음」                                                                                                                                               |
| I11  | DT-19a               | `apps/kiosk/vite.config.ts` CSP 머리글 플러그인 뺌                                                | 「DT-19a / 머리글 null」 · DT-4a 셋 「page.goto: net::ERR_BLOCKED_BY_CLIENT」(Electron이 머리글 없는 문서를 띄우지 않음)                                                                                 |
| I12  | DT-21a               | `main.js` 권한 요청 · 확인 모두 허락                                                              | 「DT-21a 권한 {… notification:"granted", clipboard:"granted"}」                                                                                                                                          |
| I13  | DT-7a                | `policy.js` 앱 메뉴에 `quit` 역할                                                                 | 단위 「앱 메뉴 틀에는 없음 — ['role quit']」 · 「DT-7a 메뉴에 막을 역할 · 단축키 role quit」                                                                                                             |
| I14b | DT-7a                | `main.js` 창 `close` 막음 지움(기록만 남김)                                                       | 「DT-7a 창 닫힘 — 창 1 · 1 → 2」                                                                                                                                                                         |
| I15  | DT-1 · DT-22 · DT-25 | `main.js` `shell` 가져오기 · `shell.openExternal` · `@vso/core` · 앱 밖 상대 경로 · `<webview` 글 | 린트 다섯 줄(「electron shell을 가져오지 않는다」 · 「'@vso/core' import is restricted …」 · 「앱 폴더 밖 파일을 가져오지 않는다」 · 「shell.openExternal을 쓰지 않는다」 · 「<webview>를 쓰지 않는다」) |
| I16  | DT-33                | `credential.js` 쓸 수 없을 때 원문을 파일에                                                       | 단위 셋 · 「DT-33 디스크 · 렌더러 저장소로 물러섬」                                                                                                                                                      |
| I17  | DT-30a · DT-31a      | `credential.js` 암호화 없이 원문을 파일에                                                         | 단위 둘 · 「DT-31a 앱 데이터 폴더에 원문 — 갱신 자격 /refresh-credential.bin」                                                                                                                           |
| I18  | DT-8a                | `main.js` 렌더러 죽음에 다시 띄우지 않음                                                          | 「kiosk 서버 연결 … (마지막: 렌더러 없음)」                                                                                                                                                              |
| I19  | DT-8a                | `main.js` 멈춤 10초 뒤 렌더러를 끊지 않음                                                         | 「DT-8a 메인 기록 renderer-gone 15000ms 안에 되지 않음」                                                                                                                                                 |
| I20  | DT-11a               | `main.js` 안내 쪽에서 다시 열지 않음                                                              | 「메인 기록 notice 20000ms 안에 되지 않음」                                                                                                                                                              |
| I21  | DT-11a               | `main.js` 「열림」을 창 주소로만 판단(§3 고치기 전)                                               | 「메인 기록 notice 20000ms 안에 되지 않음」(셋째 시도가 1초 안팎에 머묾)                                                                                                                                 |
| I22  | DT-27                | `main.js` `before-input-event`로 Esc · Tab 삼킴                                                   | **통과(빨강 없음)** → §8로 시험을 고침                                                                                                                                                                   |
| I22b | DT-27                | 같음(고친 시험)                                                                                   | 「DT-27 Tab 1번 초점이 옮겨짐 3000ms 안에 되지 않음」                                                                                                                                                    |
| I22c | DT-27                | `main.js` Esc만 삼킴                                                                              | 「DT-27 Esc로 닫힘 15000ms 안에 되지 않음」                                                                                                                                                              |
| I23  | DT-30a · DT-31a      | `apps/kiosk/src/terminal.ts` `credentialStore`가 늘 sessionStorage                                | 단위 「Electron preload가 있으면 그쪽에」 · 「DT-30a 메인 기록 credential-saved 15000ms 안에 되지 않음」                                                                                                 |

주입하지 않은 줄: DT-4a(kiosk 흐름 — kiosk 화면 흐름 E2E의 주입 11 §8이 맡음) · DT-5a · DT-6a(키오스크 모드는 `kiosk: true` 한 값 — I1-I4와 같은 사례가 `isKiosk()` · `isFullScreen()` · 창 크기를 잼) · DT-10a(끊김 글 · 잠금은 kiosk 몫 — KI-41 주입) · DT-23a(안내 쪽 사용자 프로토콜은 DT-11a가 주소를 잼).

## 10. 판정 표의 방법과 달라진 것 · 못 밝힌 것

- DT-10a: 판정 표의 방법(`enableNetworkEmulation`)에 웹소켓 끊기를 더함(§7). 다시 붙기 간격은 KI-41과 같이 「셋 · 늘어남」으로 잼(1 · 2 · 4 · 8 · 16 · 30초 전부는 kiosk 단위 시험 · KI-41).
- DT-8a: 멈춤 감지는 시험이 사건을 냄(§6). Chromium 감지 자체는 이 시험 밖.
- DT-4a: 일곱 KI 줄의 주 흐름을 Electron 창에서 돈다. 줄마다의 갈래 전부(엔진 셋 · 고정 크기 200% · axe · 겹침 409 등)는 kiosk 화면 흐름 E2E가 맡는다 — Electron 창에서 한 번 더 돌리지 않음.
- DT-27: 판정 표 층은 「desktop·묶음 · 사람」 — 개발 실행에서 먼저 잼(§8). 묶은 앱 · 실제 키보드는 ② · 사람.
- DT-11a 안내 쪽(K-1 「서버에 연결할 수 없음」의 데스크톱 판 — 메인 세션 결정): 새 화면 ID 없음 · 문구 「네트워크에 연결할 수 없습니다」 · 「n초 뒤 다시 엽니다」(합니다체) · 색은 kiosk 테마 라이트 값을 출처 주석과 함께 옮김. 근사한 것: 글꼴은 시스템 글꼴(안내 쪽 CSP `default-src 'none'`에 글꼴 파일을 싣지 않음) · 반경은 패널 12px · 얼럿 8px로 옮겨 적음 · 「다시 시도」 단추 없이 다시 붙기 간격대로 저절로 다시 엶(정할 것 7번 문구대로). kriedombu-ui 부품을 쓰지 않음(desktop은 패키지를 쓰지 않음 — DT-1).
- K-1 「탭을 닫으면 다시 등록해야 합니다」(`messages.ts` `tabNote`)는 Electron 안에서는 사실이 아니다(보안 저장소로 이어짐 — DT-30a). 문구는 고치지 않음 → 사람 확인(§11 C-6).
- 못 밝힌 것: 없음.

## 11. 사람의 결정 — 답 기다림(권고안으로 진행)

| 번호 | 무엇                                                                  | 권고안(진행한 것)                                                                                                                                                                                                                                                                                                                                                                                        | 답이 다르면 다시 할 범위        |
| ---- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| C-1  | 끝내기 요청(`app.quit` · 운영체제 끝내기 · 강제 종료)은 막지 않음     | 막지 않음(DT-12 — README · 사람)                                                                                                                                                                                                                                                                                                                                                                         | `main.js` `before-quit` · DT-7a |
| C-2  | 끝내기 요청 없이 창이 없어지면 다시 만듦(§1)                          | 다시 만듦 · 죽음과 같은 간격                                                                                                                                                                                                                                                                                                                                                                             | `main.js` `closed` · DT-7a      |
| C-3  | 「이어 죽음」 셈을 처음으로 돌리는 시간 30초(§5)                      | 다시 붙기 간격의 가장 긴 값                                                                                                                                                                                                                                                                                                                                                                              | `values.js` · DT-8a             |
| C-4  | 멈춤 감지는 시험이 사건을 내고, 실제 감지는 사람 확인(§6)             | 그대로                                                                                                                                                                                                                                                                                                                                                                                                   | DT-8a · DT-40                   |
| C-5  | DT-10a 방법에 웹소켓 끊기를 더함(§7)                                  | 더함                                                                                                                                                                                                                                                                                                                                                                                                     | DT-10a                          |
| C-6  | K-1 「탭을 닫으면 다시 등록해야 합니다」가 Electron에서는 사실이 아님 | 고침(메인 세션 — 틀린 안내라 사람 판단 아님): Electron 안이면 「등록은 이 기계의 보안 저장소에 둡니다. 저장소를 쓸 수 없으면 앱을 다시 띄울 때 다시 등록해야 합니다」(`messages.ts` `desktopNote` · `terminal.ts` `storesInDesktop` · `Start.tsx`) · 시험 `cases-kiosk.mjs` 「DT-30a K-1 안내」 — 옛 꼴 주입 빨강 「DT-30a K-1 안내 — 탭을 닫으면 다시 등록해야 합니다」 · 브라우저 K-1(01-start) 그대로 | 문구만                          |

## 12. 추적표 — 요구 → 시험(층 · 사례) → 증거

사례는 `apps/desktop/test/cases-*.mjs`의 사례 ID, 「단위」는 `apps/desktop/test/*.test.js` · `apps/kiosk/src/csp.test.ts`다. 「」 안은 단언(실패 글) 이름 · 주입은 §9.

| ID     | 요구                                    | 시험(층 · 사례)                                                                                                                       | 증거                                                                                                                                                      |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DT-1   | 개발 실행이 kiosk를 띄움                | 개발 · DT-1 사례 · 단위 lint-rules(의존)                                                                                              | 창 1 · K-1 · 린트 「'@vso/core' import is restricted」 · 주입 I15                                                                                         |
| DT-2   | 묶은 앱이 kiosk를 띄움                  | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-3   | 우선 지원 운영체제                      | 문서 · 실행기(macOS 밖이면 종료 2)                                                                                                    | README 「우선 지원 운영체제」(macOS 27.2.1 · arm64 확인 · 그 밖 확인 안 함)                                                                               |
| DT-4a  | 키오스크 흐름 — 개발                    | 개발 · 「DT-4a 문 앞 · DT-27」 · 「DT-4a 60초」 · 「DT-4a 층 입구」                                                                   | KI-28 · KI-10 · KI-48 201 · KI-51 200 · KI-56 200 · KI-14 K-1 · KI-46 59초 그대로 · 60초 닫힘 · 1920×1080 K-4 4줄 · 가로 넘침 0                           |
| DT-4b  | 같은 흐름 — 묶음                        | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-5a  | 전체 화면 — 개발                        | 개발 · DT-1 사례                                                                                                                      | `isFullScreen()` · 창 크기 = 화면                                                                                                                         |
| DT-5b  | 전체 화면 — 묶음                        | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-6a  | 키오스크 모드 — 개발                    | 개발 · DT-1 사례                                                                                                                      | `isKiosk()` · 작게 · 옮기기 먹지 않음 · 메뉴 막대 · Dock은 사람(DT-40)                                                                                    |
| DT-6b  | 키오스크 모드 — 묶음                    | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-7a  | 창 닫기 단축키 막기 — 개발              | 개발 · DT-7a 사례 · 단위 policy(메뉴)                                                                                                 | 「DT-7a 메뉴에 막을 역할」 · 「DT-7a 창 닫힘」 · 주입 I13 · I14b · §1                                                                                     |
| DT-7b  | 단축키 — 묶음 · 사람                    | 묶음 · 「DT-7b」(메뉴 · close) → §19 · 실제 키보드는 사람(§18)                                                                        | §19 · 운영체제 키 입력은 보조 접근 권한이 없어 못 보냄(§18)                                                                                               |
| DT-8a  | 렌더러 죽음 · 멈춤 — 개발               | 개발 · DT-8a 사례                                                                                                                     | 0ms · 1097ms · 10001ms · K-2 이어짐 · 주입 I18 · I19 · §4-§6                                                                                              |
| DT-8b  | 렌더러 — 묶음                           | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-9   | 메인 프로세스 죽음                      | 묶음(배포판) · 사람 · 문서 — 시험 이름 LaunchAgent 실험(§18)                                                                          | `KeepAlive`로 `kill -9` 뒤 약 1초에 다시 뜸(runs 2 · 「Killed: 9」) · 끝에 bootout · plist 지움 확인 · README 「메인 프로세스 다시 띄우기」               |
| DT-10a | 떠 있는 동안 끊김 — 개발                | 개발 · DT-10a 사례                                                                                                                    | 끊김 글 · 단추 잠금 · 간격 늘어남 · 같은 문서 · §7                                                                                                        |
| DT-10b | 떠 있는 동안 — 묶음                     | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-11a | 처음 띄울 때 끊김 — 개발                | 개발 · 「DT-11a · DT-23a」                                                                                                            | `vso-desktop://notice/` 「네트워크에 연결할 수 없습니다 · n초 뒤 다시 엽니다」 · 간격 1 · 2 · 4초 ±20% · 보안 기본값 · 되살리면 K-1 · 주입 I20 · I21 · §3 |
| DT-11b | 처음 띄울 때 — 묶음                     | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-12  | 강제 종료를 막지 못함                   | 문서 · 사람                                                                                                                           | README 「운영체제 수준에서 보장하지 못하는 것」 · 터미널 `kill -9`로 끝남(§18) · 강제 종료 대화상자 · 활동 모니터는 사람                                  |
| DT-13  | 로그인할 때 자동 실행                   | 사람 · 문서                                                                                                                           | README에 문장 · 다시 로그인 결과는 사람                                                                                                                   |
| DT-14a | 보안 기본값 — 개발                      | 개발 · DT-1 사례 · DT-11a(안내 쪽) · 린트                                                                                             | `getLastWebPreferences()` · `typeof require/process` undefined · 주입 I1-I3                                                                               |
| DT-14b | 보안 기본값 — 묶음                      | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-15a | 허용 주소만 · 옮기기 막기 — 개발        | 개발 · 「DT-15a · DT-20」 · 단위 policy                                                                                               | 다른 출처 · `@attacker` · 접두가 같은 호스트 · 다른 호스트 · 다른 스킴 · `file:` · 링크 · `javascript:` · 리다이렉트 → 막힘 · 주소 그대로 · 주입 I5 · §2  |
| DT-15b | 허용 주소 — 묶음                        | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-16a | 새 창 · 팝업 막기 — 개발                | 개발 · 「DT-16a · DT-20」                                                                                                             | `window.open` null · `_blank` · 가운데 누름 · 폼 target → 창 1 · 주입 I6                                                                                  |
| DT-16b | 새 창 — 묶음                            | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-17a | preload 가장 적게 — 개발                | 개발 · 「DT-17a · DT-18a · DT-20」 · 단위 policy(preload 글)                                                                          | 이름 하나 · 함수 셋 · 주입 I7                                                                                                                             |
| DT-17b | preload — 묶음                          | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-18a | IPC 검사 — 개발                         | 개발 · 같은 사례 · 단위 policy(checkCall)                                                                                             | 거절 입력 9 · 다른 출처 · srcdoc iframe에 없음 · 기록에 원문 없음 · 주입 I8 · I9                                                                          |
| DT-18b | IPC — 묶음                              | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-19a | CSP — 개발                              | 개발 · DT-19a 사례 · 단위 policy(hasCsp) · kiosk 단위 csp.test                                                                        | 머리글 = `contentSecurityPolicy()` · 위반 0 · 주입한 위반 잡힘 · 머리글 없으면 안내 쪽(policy) · 주입 I10 · I11                                           |
| DT-19b | CSP — 묶음                              | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-20  | 네 경우 × 두 층 표                      | 개발 층 칸 · DT-15a · DT-16a · DT-18a 사례                                                                                            | 개발 층 · 묶음 층 모두 초록(§19 · 주입 K1 · K2 · K3 · K4)                                                                                                 |
| DT-21a | 권한 모두 거절 — 개발                   | 개발 · DT-21a 사례                                                                                                                    | 카메라 NotFoundError(이 기계에 카메라 없음) · 그 밖 거절 · 처리기 기록 media · geolocation · notifications · 주입 I12                                     |
| DT-21b | 권한 — 묶음                             | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-22a | 위험 설정 없음 — 개발                   | 개발 · DT-1 사례 · 린트                                                                                                               | 웹뷰 메서드 0 · prefs · 주입 I4 · I15                                                                                                                     |
| DT-22b | 위험 설정 — 묶음                        | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-23a | 안전한 주소 · `file://` 안 씀 — 개발    | 개발 · 「DT-11a · DT-23a」 · 단위 policy(parseKioskOrigin) · kiosk 단위 csp.test(serverSources)                                       | 안내 쪽 `vso-desktop:` · 개발은 loopback만 · 묶음은 https만(단위)                                                                                         |
| DT-23b | 안전한 주소 — 묶음                      | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-24  | Fuses                                   | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-25  | `shell.openExternal` 등 정적 검사       | 게이트 · 린트 `desktopRestrictions` · 단위 lint-rules                                                                                 | 위험 꼴 15 · 가져오기 셋 빨강 · 주입 I15                                                                                                                  |
| DT-26  | Electron 판                             | 단위 lint-rules(패치 판 고정 — Electron · 묶는 도구 넷)                                                                               | `electron` 45.8.2 · Forge 8.1.2 · `@electron/fuses` 2.1.3 · README 「Electron 판과 그 대가」 · 결정 기록(`docs/decisions.md`)은 메인 세션 몫              |
| DT-27  | 키보드 막기와 K-3 Esc · 초점 가둠       | 개발 · 「DT-4a 문 앞 · DT-27」(묶음 · 사람은 ②)                                                                                       | Tab 12 · Shift+Tab 3 · Esc · 초점 돌아옴 · 주입 I22b · I22c · §8                                                                                          |
| DT-28  | 개발 · 묶음 차이 기록                   | 문서                                                                                                                                  | §20 「개발 · 묶음 차이」                                                                                                                                  |
| DT-29  | desktop 시험의 자리 · 게이트            | 게이트 · 루트 `check:desktop` · `check:desktop:packed`를 `pnpm gate` 끝에(`gate:fast`에는 없음) · CI `desktop` 작업(macos-15)에 둘 다 | 표 1 · 표 3 부하 · CI 실제 키체인 동작은 확인 필요(§20)                                                                                                   |
| DT-30a | 보안 저장소 · 다시 띄워도 이어짐 — 개발 | 개발 · 「DT-30a · DT-31a · DT-32a」 · 단위 credential                                                                                 | `credential-saved` · 다시 띄우면 K-2(회의실 C) · 주입 I17 · I23                                                                                           |
| DT-30b | 보안 저장소 — 묶음                      | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-31a | 원문 없음 — 개발                        | 개발 · 같은 사례                                                                                                                      | 렌더러 저장소 0 · 앱 데이터 폴더 원문 0 · 기록 원문 0 · 주입 I17                                                                                          |
| DT-31b | 원문 없음 — 묶음                        | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-32a | 폐기하면 지움 — 개발                    | 개발 · 같은 사례                                                                                                                      | K-1 폐기 글 · `credential-cleared` · 파일 없음 · 다시 띄우면 K-1                                                                                          |
| DT-32b | 폐기 — 묶음                             | 묶음 · 「묶은 앱 시험」 → §19                                                                                                         | §19                                                                                                                                                       |
| DT-33  | 보안 저장소를 쓸 수 없을 때             | 개발 · DT-33 사례 · 단위 credential                                                                                                   | 메모리에만 · 렌더러 죽음 뒤 이어짐 · 다시 띄우면 K-1 · 주입 I16                                                                                           |
| DT-34  | 첫날 확인의 대가 — README               | 문서                                                                                                                                  | README 「Electron 판과 그 대가」 · 실제 키체인은 묶음 층 DT-30b(§15)                                                                                      |
| DT-35  | 화면 녹화                               | 사람 · 문서                                                                                                                           | 사람 — 협업 요청에 묶음                                                                                                                                   |
| DT-36  | 서명 없는 설치 파일                     | 사람 · 문서                                                                                                                           | 사람 · 미리 잰 것: zip(`make`) · 격리 속성을 붙여 푼 앱의 `spctl --assess` 거절(§18)                                                                      |
| DT-37  | GitHub 릴리스                           | 사람                                                                                                                                  | 사람 — 협업 요청에 묶음                                                                                                                                   |
| DT-38  | README에 들어갈 것                      | 문서 · 사람                                                                                                                           | README desktop 절(DT-3 · DT-12 · DT-13 · DT-34 · Electron인 까닭 · 서명 없음) · 설치 파일이 막히는 환경(DT-36)은 사람                                     |
| DT-39  | 예약 · 단말 상태 독립 검증              | 사람                                                                                                                                  | 사람 — 협업 요청에 묶음                                                                                                                                   |
| DT-40  | 보안 · 키오스크 동작 독립 검증          | 사람                                                                                                                                  | 사람 — 협업 요청에 묶음 · Windows 쪽 됨(`docs/desktop-os/windows.md` §9)                                                                                  |
| DT-41  | 추적표                                  | 문서                                                                                                                                  | 이 절                                                                                                                                                     |
| DT-42  | 검증 기록                               | 문서                                                                                                                                  | 이 문서                                                                                                                                                   |

## 13. Forge 묶음 — CLI가 멈춤 · 다시 서명이 봉인을 깨뜨림(묶음 결함 · DT-2 · DT-24 · DT-30b)

- AI 첫 구현: Forge CLI(`electron-forge package`) + `@electron-forge/plugin-fuses` 기본값.
- 첫 시험 결과: ① CLI가 pnpm의 격리 node-linker를 보고 「node-linker must be hoisted」로 멈춤. ② API로 묶은 앱은 `codesign --verify`가 「invalid Info.plist (plist or signature have been modified)」 · DT-30b 실제 키체인 저장(`safeStorage.encryptStringAsync`)이 실패(메인 기록 `credential-saved` 없음).
- 디버깅: Forge 소스 — FusesPlugin의 `resetAdHocDarwinSignature`(arm64 기본 켬)는 앱 폴더를 옮겨 적은 단계에서 앱 전체를 `codesign --deep --sign -`로 다시 서명한다. 그 뒤 packager가 `Info.plist`(`ElectronAsarIntegrity`)와 `app.asar`를 쓴다 → 서명 봉인이 깨짐.
- 틀린 원인: 다시 서명하는 때가 마지막 쓰기보다 앞섬.
- 사람의 결정: 필요 없음(정할 것 1번 Forge 그대로 — 부르는 길만 API) · 다시 서명하는 범위는 권고안으로 진행 · 답 기다림(§20 C-9).
- 고친 구현: `apps/desktop/pack.mjs`(Forge API `@electron-forge/core`) · `forge.config.js` `resetAdHocDarwinSignature: false` · 묶은 뒤(`postPackage`) Fuse가 든 `Electron Framework.framework` 하나만 ad-hoc으로 다시 서명하고 `--verify --strict`. 앱 실행 파일은 Electron이 준 링커 서명 그대로(`flags=…(adhoc,linker-signed)` · `Info.plist=not bound`). 실험: 앱 코드만 바꿔 다시 묶어도 키체인이 대화상자 없이 풀림(DT-34 대가 그대로).
- 검사: `test/fuses.mjs` — 두 갈래의 Framework `codesign --verify --strict` · 앱 실행 파일 `codesign -dv`의 flags가 `linker-signed`. 링커 서명 앱은 `codesign --verify`(앱 전체)가 「code has no resources but signature indicates they must be present」로 실패한다 — Electron이 준 실행 파일 그대로도 같아 앱 전체 확인은 쓰지 않음.
- 재시험: DT-30b 통과(「키체인 운영체제」) · 주입 J6 빨강(표 4).

## 14. 시험 갈래 — 배포판과 다른 것 하나(걸림돌 a · b · DT-2 · DT-23b · DT-24)

- 걸림돌 b 재현: `nodeCliInspect`를 끈 배포판을 Playwright `_electron.launch({ executablePath })`로 띄우면 20초 시간 초과. Playwright 1.63은 늘 `--inspect=0 --remote-debugging-port=0`을 붙이고 메인 프로세스의 Node 검사기로 붙는다 — Fuse가 끄면 검사기가 열리지 않음(`test/fuses.mjs` 「--inspect: 검사기 없음」과 같은 사실).
- 고친 것: 시험 갈래(`VSO_DESKTOP_PACK=test`)만 `EnableNodeCliInspectArguments`를 켬(`forge.config.js` `TEST_ONLY_FUSES`). 코드 · `build-config.json` · 나머지 Fuse는 같음 — `test/fuses.mjs`가 「그 하나 밖에서도 다름」을 보고, `test/pack.test.js`가 그 목록을 못 박음(주입 J5).
- 걸림돌 a — 시험용 https 출처: 두 갈래 모두 `kioskUrl` = `https://kiosk.vso.test`(`.test`는 시험용으로 남겨 둔 이름). 시험은 띄울 때 Chromium 실행 인자 셋만 더함 — `--host-resolver-rules=MAP kiosk.vso.test 127.0.0.1:<포트>` · `--ignore-certificate-errors-spki-list=<시험 인증서 SPKI sha256>` · `--user-data-dir=<임시 폴더>`(Chromium은 앞 인자를 이 인자가 있을 때만 받음). 시험 인증서는 실행마다 임시 폴더에 만듦(EC P-256 · SAN `kiosk.vso.test` · 하루). kiosk 빌드는 https `vite preview`(CSP 머리글 플러그인 그대로 · `/api` · `/mqtt`는 simulator로 프록시)로 띄움.
- 앱 코드에는 인증서 오류를 받아 주는 길이 없다: 린트 두 규칙(`certificate-error` · `ignore-certificate-errors` 글 · `setCertificateVerifyProc`) · DT-23b 사례가 SPKI 인자 없이 띄워 `load-failed -202`(ERR_CERT_AUTHORITY_INVALID) → 안내 쪽을 봄(주입 J2).
- 정리: 배포판과 시험의 차이 = 묶음 안 Fuse 하나 + 띄울 때 실행 인자 셋. 배포판 실행 파일 자체는 시험이 띄우지 않고 `test/fuses.mjs`가 읽기 · 실행으로만 잰다.

## 15. 개발 층은 가짜 키체인으로 돈다(①의 DT-30a 다시 읽기)

- Playwright 1.63 `_electron.launch`는 `executablePath`가 없을 때만 로더(`-r loader.js`)를 붙이고, 로더가 Chromium 스위치(`--use-mock-keychain` · `--password-store=basic` 등)를 더한다(Playwright 소스).
- 그래서 ①의 DT-30a는 가짜 키체인으로 잰 것이다. 묶음 층(로더 없음)이 운영체제 키체인으로 잰다 — DT-30b 「키체인 운영체제」. 사례가 키체인 종류를 기록에 적게 고쳤다(DT-30a 「키체인 가짜」).
- 운영체제 키체인에 생길 수 있는 항목: 「VsoKiosk Safe Storage」(묶은 앱 이름) — 시험이 만든 것이라 지워도 된다(사람 몫 · 보고).

## 16. 묶은 앱은 시험 도구가 붙기 전에 시작함(시험 결함 · DT-11b · 원인 꼴)

- 첫 시험 결과: DT-11b 「다시 시도 간격」 빨강 — 본 간격 2329 · 3232ms(1 · 2 · 4초 ±20%를 기대).
- 디버깅: `executablePath`로 띄우면 로더가 없어 앱이 Playwright가 붙기 전에 준비를 마친다 → 첫 시도 · 첫 `notice` 기록이 붙기 전에 지나감 → 시험이 본 첫 간격이 실제로는 2번째.
- 원인 꼴: 「시작 직후 기록에 기대는 단언」. 같은 꼴을 사례 전체에서 훑음 — DT-11(간격) · DT-30(다시 띄운 뒤 `credential-loaded`) · DT-1/2(첫 문서 콘솔 오류). 다시 시도로 다시 나는 사건(`blocked-no-csp` · `load-failed`)은 해당 없음.
- 고친 구현(한 번에): DT-11 — 본 시도마다 번호(안내 쪽 `attempt`)로 `RETRY_STEPS_MS[번호-1]` ±20% · DT-30 — 다시 띄운 뒤 `vsoDesktop.loadCredential()`이 비지 않은 문자열인지 본 뒤 기록을 기다림 · DT-1/2 — 붙은 뒤 `reload`로 첫 문서 콘솔을 다시 봄.
- 재시험: 표 3(10번) · 개발 층도 같은 사례로 10번(표 3).

## 17. ASAR 무결성 — 서명 없는 앱에서 무엇을 막는가(정할 것 10번 · DT-24)

- `app.asar` 안 한 바이트를 바꾸면 「ASAR Integrity Violation: got a hash mismatch」로 뜨지 않는다(종료 1) — `test/fuses.mjs`가 묶을 때마다 잼.
- `Info.plist`의 해시 값은 서명에 묶이지 않는다(`Info.plist=not bound` — 링커 서명). 같은 내용에 줄바꿈만 바꾼 `Info.plist`는 뜨고, 해시 한 글자를 틀리게 하면 「Failed to get integrity for validatable asar archive」로 뜨지 않는다.
- 공격 흉내(asar 내용을 바꾸고 `Info.plist` 해시도 맞춰 고침): 뜨지 않음 · 「Failed to get integrity …」. 원본 asar에서는 sha256(머리글 글)이 `Info.plist` 값과 맞았는데 다시 묶은 asar에서는 맞지 않았다 → 원인을 밝히지 못함(§20). 그래서 README에 「`Info.plist`까지 고치는 공격을 막는다」고 적지 않고 「운영체제가 `Info.plist`를 지켜 주지 않는다」만 적었다.

## 18. 그 밖에 잰 것 — 사람 몫의 앞부분

- DT-9 메인 프로세스 다시 띄우기: 시험 이름 사용자 LaunchAgent(`RunAtLoad` · `KeepAlive` · `ThrottleInterval` 5초 · 앱 데이터는 임시 폴더)로 배포판을 띄움 → 메인 프로세스 `kill -9` → 약 1초 뒤 새 프로세스(launchd `runs = 2` · `last terminating signal = Killed: 9`) · 메인 기록 `start` 2번. 끝에 `launchctl bootout` → plist를 임시 폴더로 옮김 → 서비스 · plist · 프로세스 없음 확인. 서명 없는 앱에서도 이 기계 · 이 판에서는 됨.
- DT-12: 터미널 `kill -9`로 앱이 끝남(위 실험). 강제 종료 대화상자(Option+Cmd+Esc) · 활동 모니터는 사람.
- DT-7b 실제 키보드: 묶은 배포판을 맨 앞으로 가져온 뒤 운영체제 키 입력(System Events)으로 Cmd+W · Cmd+Q · Cmd+M · Cmd+H · Ctrl+Cmd+F를 보내 보려 함 → 「osascript에서 키스트로크를 보내도록 허용되지 않습니다(1002)」 · 보조 접근 권한(-25211)이 없어 보내지 못함. 권한을 바꾸지 않고 사람 몫으로 둠.
- DT-36 앞부분: `pnpm --filter @vso/desktop make` → zip 하나(113.7MB · 앱 `VsoKiosk.app`). 내려받은 파일 흉내(격리 속성 `com.apple.quarantine`을 붙인 zip을 `ditto`로 풂 — 격리 속성이 앱으로 옮겨짐) → `spctl --assess --type execute` 거절(종료 1 · 「code has no resources but signature indicates they must be present」 · `Signature=adhoc` · `TeamIdentifier=not set`). 사용자가 처음 열 때 보는 대화상자 · 열 수 있었던 길은 보지 않았다(사람).
- DT-21b: 주입 K6(권한 모두 허락)에서도 마이크는 `NotAllowedError` — 운영체제 쪽 권한(서명 없는 앱 · 추정). 빨강은 알림 · 클립보드 「granted」로 났다.

## 19. 묶은 앱 시험 · 추적표(묶음 층)

표 3. 부하 — 묶은 앱 시험 · 바뀐 개발 층 사례(사례마다 10번 · 창이 화면을 덮어 한 줄로 되풀이)

| 묶음                                 | 사례                               | 결과              | 시간       |
| ------------------------------------ | ---------------------------------- | ----------------- | ---------- |
| b `REPEAT=5`(묶기 포함)              | 묶음 15 + Fuses                    | 75/75 · Fuses 1/1 | 459초      |
| b `SKIP_PACK=1` 1회 × 5              | 묶음 15 + Fuses                    | 75/75 · Fuses 5/5 | 97-101초씩 |
| b `REPEAT=10`(주입 뒤 고친 사례)     | 「DT-2 · DT-23b」(실패 글을 고침)  | 10/10             | 39초       |
| `test/fuses.mjs` × 9(검사를 고친 뒤) | Fuses(서명 flags · 실행 확인 기록) | 9/9               | 101초      |
| a 1회 × 10                           | 개발 15(공용 사례로 바뀜)          | 150/150           | 78-83초씩  |
| 합                                   |                                    | 실패 0            |            |

묶음 층 잰 값: DT-5b 1920×1080 · DT-8b 0 · 872-1147 · 10001-10002ms · DT-10b 1640-2400 · 4103-4748ms · DT-11b 2번 1785-2303 · 3번 3335-4556 · 4번 7183-9016ms · 묶기 2.1-2.5초씩.

| ID           | 시험(묶음 층 · 사례)                                                    | 증거(묶은 앱 · 시험 갈래)                                                                                                       |
| ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| DT-2         | 「DT-2 · DT-5b …」 · 「DT-2 · DT-23b」 · 묶기 `pack.mjs package` 종료 0 | 창 1 · K-1 · `build-config.json` `{"kioskUrl":"https://kiosk.vso.test"}` · 개발용 주소 없음 · 주입 J1 · J3                      |
| DT-4b        | 「DT-4b 문 앞 · DT-27」 · 「DT-4b 60초」 · 「DT-4b 층 입구」            | KI-28 · KI-10 · KI-48 201 · KI-51 200 · KI-56 200 · KI-14 K-1 · KI-46 59초 그대로 · 60초 닫힘 · 1920×1080 K-4 4줄 · 가로 넘침 0 |
| DT-5b · 6b   | 「DT-2 · DT-5b …」                                                      | 창 1920×1080 = 화면 · `isKiosk()` · 작게 · 옮기기 안 먹음                                                                       |
| DT-7b        | 「DT-7b」(메뉴 · close) — 실제 키보드는 사람(§18)                       | 막을 역할 0 · close 막음 · `window.close` → 창 다시 만듦 · 주입 K11                                                             |
| DT-8b        | 「DT-8b」                                                               | 0ms · 이어 죽음 약 1초 · 멈춤 뒤 10초 · K-2 이어짐 · 주입 K9                                                                    |
| DT-10b       | 「DT-10b」                                                              | 끊김 글 · 다시 붙기 간격 늘어남 · 되살린 뒤 서버 연결 · 같은 문서                                                               |
| DT-11b       | 「DT-11b · DT-23b」                                                     | `vso-desktop://notice/` · 번호별 간격 ±20% · 되살리면 K-1 · 주입 K10 · §16                                                      |
| DT-14b · 22b | 「DT-2 · DT-5b …」                                                      | `getLastWebPreferences()` 그대로 · 주입 J1(sandbox) · K7(webviewTag)                                                            |
| DT-15b       | 「DT-15b · DT-20」                                                      | 다른 출처 · 접두가 같은 호스트 · 다른 스킴 · loopback https → 막힘 · 주입 K1                                                    |
| DT-16b       | 「DT-16b · DT-20」                                                      | 새 창 5번 막음 · 창 1 · 주입 K2                                                                                                 |
| DT-17b · 18b | 「DT-17b · DT-18b · DT-20」                                             | 함수 셋 · 거절 입력 9 · 다른 출처 1 · iframe에 없음 · 주입 K3 · K4                                                              |
| DT-19b       | 「DT-19b」                                                              | 머리글 정책 · 위반 0 · 주입한 위반(script-src-elem · connect-src · img-src) 잡힘 · 머리글 없으면 안내 쪽(policy) · 주입 K5      |
| DT-20        | DT-15 · DT-16 · DT-18 a · b                                             | 네 경우 × 두 층 모두 초록                                                                                                       |
| DT-21b       | 「DT-21b」                                                              | 카메라 NotFoundError · 마이크 · 클립보드 NotAllowedError · 위치 · 알림 거절 · 주입 K6                                           |
| DT-23b       | 「DT-2 · DT-23b」 · 「DT-11b · DT-23b」 · 단위 pack.test                | https 출처 하나 · 비 loopback · 키 하나 · 인증서 무시 스위치 없음 · SPKI 없이 −202 → 안내 쪽 · 주입 J2 · J3                     |
| DT-24        | `test/fuses.mjs`(묶은 앱 시험 첫머리 · `check:fuses`) · 단위 pack.test  | 아래 읽은 값 · 실행 확인 · 서명 · 주입 J4 · J5 · J6                                                                             |
| DT-30b-32b   | 「DT-30b · DT-31b · DT-32b」                                            | 키체인 운영체제 · 암호문 · 다시 띄우면 K-2 · 원문 0 · 폐기 → 지움 → K-1 · 주입 K8 · J6                                          |

DT-24 읽은 값(배포판 · `@electron/fuses read`): RunAsNode Disabled · EnableCookieEncryption Disabled · EnableNodeOptionsEnvironmentVariable Disabled · EnableNodeCliInspectArguments Disabled · EnableEmbeddedAsarIntegrityValidation Enabled · OnlyLoadAppFromAsar Enabled · LoadBrowserProcessSpecificV8Snapshot Disabled · GrantFileProtocolExtraPrivileges Disabled · WasmTrapHandlers Enabled. 시험 갈래는 EnableNodeCliInspectArguments만 Enabled. 실행 확인: `ELECTRON_RUN_AS_NODE=1` → 앱으로 뜸 · `NODE_OPTIONS=--require` → 먹지 않음 · `--inspect=0` → 검사기 없음 · asar 한 바이트 → 뜨지 않음.

표 4. 위반 주입 — 묶음 층(사본 cp로 되돌림 · cmp 모두 같음 · 주입마다 다시 묶음)

| 주입 | 판정 줄        | 주입(파일 — 고치기 전 판)                                                           | 실패 글(검사)                                                                                                                       |
| ---- | -------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| J1   | DT-14b         | `main.js` `sandbox: false`                                                          | 「DT-14b 기본값 셋 {… "sandbox":false …}」                                                                                          |
| J2   | DT-23b         | `main.js` `app.on("certificate-error")`에서 `callback(true)`                        | 린트 「인증서 오류를 받아 주지 않는다 …」 · 「DT-23b 시험 인증서를 믿지 않았는데 안내 쪽으로 가지 않음 — kiosk-loaded 1」           |
| J3   | DT-2 · DT-23b  | `forge.config.js` `build-config.json`에 `http:` 출처                                | 단위 「https 출처 하나만」 · DT-2 띄움 시간 초과(안내 쪽 config) · 「DT-23b … kiosk-loaded 0 · 창 vso-desktop://notice/」           |
| J4   | DT-24          | `forge.config.js` 승인 값 `RunAsNode: true`                                         | 단위 「승인 값」 · 「DT-24 ELECTRON_RUN_AS_NODE=1 — Node로 돌았거나 앱이 뜨지 않음(… bad option …)」                                |
| J5   | DT-24          | `forge.config.js` `TEST_ONLY_FUSES`에 `RunAsNode: true`                             | 단위 「시험 갈래는 Node 검사기 인자 하나만 다름」                                                                                   |
| J6   | DT-24 · DT-30b | `forge.config.js` 플러그인 다시 서명 켬 · `postPackage` 다시 서명 뺌(§13 고치기 전) | 「DT-24 앱 실행 파일이 링커 서명이 아님 — flags=0x2(adhoc)」(배포판 · 시험) · 「메인 기록 credential-saved 15000ms 안에 되지 않음」 |
| K1   | DT-15b         | `policy.js` `isAllowedUrl` → `url.startsWith(origin)`                               | 「메인 기록 blocked-navigation 15000ms 안에 되지 않음」                                                                             |
| K2   | DT-16b         | `main.js` 새 창 처리기 `action: "allow"`                                            | 「DT-16b 창 6 · window.open null false,false」                                                                                      |
| K3   | DT-17b         | `preload.cjs` 함수 `send` 하나 더                                                   | 「DT-17b 내보낸 것 {"keys":["send", …]}」                                                                                           |
| K4   | DT-18b         | `policy.js` 보낸 프레임 출처 검사 지움                                              | 「DT-18b 다른 출처 프레임 호출 ok」                                                                                                 |
| K5   | DT-19b         | `main.js` CSP 머리글 없는 kiosk 문서를 통과시킴                                     | 「메인 기록 blocked-no-csp 15000ms 안에 되지 않음」                                                                                 |
| K6   | DT-21b         | `main.js` 권한 요청 · 확인 모두 허락                                                | 「DT-21b 권한 {… "notification":"granted","clipboard":"granted"}」                                                                  |
| K7   | DT-22b         | `main.js` `webviewTag: true`                                                        | 「DT-22b 위험 설정 {… "webviewTag":true …}」                                                                                        |
| K8   | DT-31b         | `credential.js` 암호화 없이 원문을 파일에                                           | 「DT-31b 앱 데이터 폴더에 원문 — 갱신 자격 /refresh-credential.bin」                                                                |
| K9   | DT-8b          | `main.js` 렌더러 죽음에 다시 띄우지 않음                                            | 「메인 기록 renderer-gone 15000ms 안에 되지 않음」                                                                                  |
| K10  | DT-11b         | `main.js` 안내 쪽에서 다시 열지 않음                                                | 「DT-11b 다시 시도 셋 25000ms 안에 되지 않음」                                                                                      |
| K11  | DT-7b          | `policy.js` 앱 메뉴에 `quit` 역할                                                   | 「DT-7b 메뉴에 막을 역할 · 단축키 role quit」                                                                                       |

주입하지 않은 줄: DT-4b · DT-10b(kiosk 화면 몫 — ①과 같음) · DT-5b · DT-6b(J1 · K7과 같은 사례가 잼) · DT-32b(①의 주입이 같은 코드를 덮음 — 묶음에서 코드가 같음).

## 20. 판정 표의 방법과 달라진 것 · 못 밝힌 것 · 개발 · 묶음 차이(DT-28) · 답 기다림

- DT-2 · DT-19b 「공개 kiosk 주소」: 공개 주소는 먼저 순서 13(첫 배포 · 사람 승인 뒤)에 생긴다. 지금은 시험 출처 `https://kiosk.vso.test`(§14)로 잼 — 정할 것 2번 권고 그대로(공개 주소가 생기면 그 주소로 묶어 다시 잼).
- DT-7b: 실제 키보드는 운영체제 키 입력 권한이 없어 사람(§18). 메뉴 역할 · close 막음은 묶음에서 잼.
- DT-9: 「해 보고 결과를 README에」 — LaunchAgent는 실험만 하고 앱 · 레포에 설치 장치를 넣지 않음(§18 · C-10).
- DT-24: 「`ELECTRON_RUN_AS_NODE=1`로 띄워도 Node로 돌지 않음」에 `NODE_OPTIONS` · `--inspect` · asar 한 바이트 실행 확인 · Framework 서명 · 실행 파일 링커 서명을 더함. 시험 갈래가 Fuse 하나 다름(§14).
- DT-36: 사람 몫 앞부분으로 `spctl` 평가만(§18). 운영체제 대화상자 문구는 보지 않아 README에 적지 않음.
- 개발 · 묶음 차이(DT-28): 키체인(가짜 ↔ 운영체제 — §15) · Fuses(개발 실행 파일은 뒤집지 않음) · 시작 순서(§16 — 단언을 같은 꼴로 고쳐 두 층 모두 초록) · kiosk 미리 보기(http loopback ↔ https 시험 출처). 그 밖 사례 결과 · 값은 같음 — 두 층 모두 초록.
- 못 밝힌 것: §17 공격 흉내에서 다시 묶은 asar의 무결성 해시가 맞지 않은 원인 · CI(macos-15) 실행기에서 실제 키체인 저장이 대화상자 없이 되는지(CI에 묶은 앱 시험을 더했으나 돌려 보지 않음).

| 번호 | 무엇                                                                          | 권고안(진행한 것)                                               | 답이 다르면 다시 할 범위                     |
| ---- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| C-7  | 시험 갈래만 `EnableNodeCliInspectArguments` 켬(§14)                           | 그대로 — 배포판은 승인 값                                       | `forge.config.js` · `run.mjs` · 묶음 층 전체 |
| C-8  | 시험 출처 `https://kiosk.vso.test` + 실행 인자 셋으로만 믿음(§14)             | 그대로 · 공개 주소가 생기면 다시 잼                             | `layers.mjs` · 묶음 층 전체                  |
| C-9  | Fuse가 든 Framework만 ad-hoc 다시 서명 · 앱 실행 파일은 링커 서명 그대로(§13) | 그대로(키체인이 앱 코드 바꿈에 조용히 풀림 — DT-34 대가와 같음) | `forge.config.js` · DT-24 · DT-30b           |
| C-10 | 메인 프로세스 다시 띄우기는 README 안내만(LaunchAgent를 앱이 설치하지 않음)   | 그대로                                                          | README · 설치 장치를 더하면 DT-9 다시        |
| C-11 | 설치 파일은 zip(DMG maker는 네이티브 빌드가 필요해 쓰지 않음)                 | zip                                                             | `forge.config.js` makers · DT-36             |

## 21. 운영체제 셋 — Windows · Linux를 합침(D-089 · 2026-12-24)

- 자리: 운영체제마다 다른 값은 `apps/desktop/platform.mjs` 표 한 곳(`test/platform.test.js`가 그 밖의 운영체제 이름 · 앱 꼴 · 서명 도구 · `process.platform`을 막음). 칸 근거 · 돌린 명령 · 고친 것 · DT 줄마다 결과는 결과 파일 그대로: [`docs/desktop-os/windows.md`](../desktop-os/windows.md) · [`docs/desktop-os/linux.md`](../desktop-os/linux.md)
- 운영체제마다 잰 것

  | 운영체제                                           | 단위 | 개발 층                                     | 묶음 층                                                         | 사람 확인                                                                                           |
  | -------------------------------------------------- | ---- | ------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
  | macOS 27.2.1 · arm64                               | 106  | 15/15 · 건넘 0                              | 15/15 · 건넘 0 · DT-24                                          | 사람 — 협업 요청에 묶음(C-31)                                                                       |
  | Windows 11 Home · x64                              | 98   | 15/15(고친 사례 셋 × 10 · 30/30)            | 15/15 · DT-24                                                   | DT-7b · DT-12 · DT-6 · DT-40 · DT-36 됨(windows.md §9) · DT-9 · DT-13 사람 — 협업 요청에 묶음(C-93) |
  | Linux — WSL2 Ubuntu 26.04 · x86-64(Xvfb + openbox) | 106  | 14 + 건넘 1(DT-30-32 — 로더가 basic 저장소) | 14 + 건넘 1(Secret Service 없음) · DT-24(asar 무결성 없음 → 뜸) | 안 함(사용자 결정)                                                                                  |

- 건넘의 대신 잰 것: 격리 D-Bus + gnome-keyring에서 묶음 층 DT-30b-32b 10/10(gnome_libsecret — linux.md §6-1)
- 개발 · 묶음 차이(DT-28) 더함: Linux 개발 층은 Playwright 로더가 `--password-store=basic`을 붙여 늘 basic_text(맥의 `--use-mock-keychain`과 짝) · Windows 개발 층은 `--use-mock-keychain`이 먹지 않아 실제 DPAPI(기록 글은 운영체제 표 `mockKeychain` — 맥만 「가짜」)
- 맥 다시 잼(합친 뒤 · 7e27b45 + 이 결정의 고침): `move` 되돌리기 · basic_text 검사 · 건넘이 맥에서 할 일 없음 확인 — DT-6a · 6b 통과 · DT-30a · 30b 「통과」 · 건넘 0
- 고친 것(맥): `pack.mjs package` 출력이 모든 운영체제에서 `[null]` — Forge 8 결과 칸 `packagedPath`를 `packagedPaths`로 읽음 → 고침 · `pack.mjs`를 형 검사에 넣음(고치기 전 2 → 0)
- Windows에서 gate:fast가 빨강이던 꼴(windows.md §4)은 레포 전체에서 고침 — `scripts/checks/portable.test.mjs`(고치기 전 15곳 빨강 → 0) · Windows에서 다시 재는 것은 협업 요청 C-93
- 고친 것(CI 51478305485): `portable.test.mjs`가 자기 머리 주석의 예시(`import(… .resolve(…))`)를 위반으로 잡아 CI checks가 빨강 — 맥 gate:fast를 「0」이라 적은 것은 틀림(그 시험이 주석을 넣기 전에 잰 값). 주석 줄(`//` · `/*` · `*` 뒤)은 건너뛰고 시험 안 예시 글은 이어 붙여 만듦 · 주석 건너뛰기를 끈 위반 주입 빨강 → 되돌려 초록

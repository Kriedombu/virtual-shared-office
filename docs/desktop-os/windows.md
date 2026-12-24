# desktop 운영체제 — Windows 칸 · Windows 시험 결과

- 브랜치 `desktop-windows` · 바탕 `fc3086c`(desktop-os) · 시험한 코드 커밋 `d2b2fe9`(이 파일은 그 다음 커밋)
- **판정: 통과 — desktop 몫**(단위 · 개발 실행 15/15 · 묶은 앱 15/15 · Fuses DT-24). 사람 확인 대기 줄은 아래 「사람 확인」.
  `pnpm gate:fast`는 **종료 1** — 원인은 모두 desktop 밖(이 브랜치가 건드리지 않은 파일)의 Windows 이식성 네 꼴(§4). desktop의 형 검사 · 린트 · 서식 · 단위는 그 안에서 초록
- 쓴 날 2026-12-24 · 맥이 합칠 때 결정 기록 · 협업 요청 · 판정 표 · README로 옮긴다(이 파일은 번호를 매기지 않음)

## 1. 환경

| 항목     | 값                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 운영체제 | Windows 11 Home 10.0.26300(빌드 26300.10251) · x64 · 정품 인증 안 됨(화면 오른쪽 아래 워터마크 — §5-10)                                                                                                                        |
| 화면     | 1280×800 · 배율 125%(Electron이 보는 화면 1024×640 · 작업 영역 1024×592)                                                                                                                                                       |
| Node     | 26.13.1                                                                                                                                                                                                                        |
| pnpm     | 11.29.1                                                                                                                                                                                                                        |
| Electron | 45.8.2 · Forge 8.1.2 · Packager 20.3.1 · @electron/fuses 2.1.3 · Playwright 1.63.0                                                                                                                                             |
| 셸       | 시험은 Git Bash에서 돌림(묶은 앱 시험이 부르는 openssl이 Git Bash PATH에만 있음 — §5-11)                                                                                                                                       |
| 가드     | 훅 `.githooks`(Git for Windows의 sh) · gitleaks 8.30.1(CI와 같은 판 — 공식 릴리스 windows_x64.zip · SHA256을 릴리스 checksums와 견줌) · 사용자 폴더 도구 자리(`kui-sr/tools/gitleaks`)를 사용자 PATH에 · 금지어 목록은 레포 밖 |

## 2. 돌린 것(원시 종료 코드)

| 명령                                                           | 종료 | 걸림   | 비고                                                                                    |
| -------------------------------------------------------------- | ---- | ------ | --------------------------------------------------------------------------------------- |
| `pnpm --filter @vso/desktop typecheck` · `lint` · `test`       | 0    | —      | 단위 98 통과(칸 채운 뒤 · 고친 뒤 모두)                                                 |
| `pnpm --filter @vso/kiosk build`                               | 0    | 6초    |                                                                                         |
| `pnpm check:desktop` 1회차(고치기 전)                          | 1    | 150초  | 실패 3 — DT-1 · 5a(창 크기) · DT-30a · DT-33(EBUSY) → §3-1 · §3-3                       |
| `pnpm check:desktop` 2회차                                     | 1    | 137초  | 실패 1 — DT-6a(작게 만들기가 먹음) → §3-2                                               |
| `pnpm check:desktop` 3회차(고친 뒤)                            | 0    | 166초  | 15/15                                                                                   |
| `ONLY=DT-5a,DT-30a,DT-33 REPEAT=10 pnpm check:desktop`         | 0    | 415초  | 고친 사례 셋 × 10 = 30번 모두 통과                                                      |
| `pnpm check:desktop:packed`                                    | 0    | 190초  | 묶기 release 16.5초 · test 11.5초 · DT-24 Fuses · 사례 15/15                            |
| `VSO_DESKTOP_NO_OPEN=1 pnpm desktop:kiosk`                     | 0    | 37초   | 공개 주소로 make(zip) · zip · 앱 폴더를 찾음(열지 않음 — 서버를 부르지 않음)            |
| `platform.mjs` win32 `open`(시험 갈래 앱 — 탐침)               | 0    | 1.06초 | 바로 돌아옴 · 앱 프로세스 4개 뜸 → taskkill /F로 끝냄                                   |
| `pnpm gate:fast`                                               | 1    | 132초  | typecheck · lint · format:check · check:readme 통과 → 루트 `node --test` 109 중 32 실패 |
| `pnpm -r --no-bail run test`(gate:fast가 못 돈 뒤 단계를 따로) | 1    | 21초   | config · tokens · desktop · ui 통과 · core 실패(§4-4) → core에 기대는 workspace는 안 돎 |

- 되풀이 시험의 첫 시도(`ONLY="DT-1 ,DT-30a,DT-33"`)는 `DT-1`이 DT-10 · 11 · 14 …에도 걸려 거의 전 사례 × 10이 돌았고, 도구 호출 600초를 넘어 뒤로 넘어갔다(06:39:40 시작). 06:50 무렵 세션이 멈췄다 — 멈출 때 뜨던 Electron이 같이 끝나 `Process failed to launch!`가 기록 끝에 남았고, 그때까지 실패는 없었다(사례 결과는 끝에 한 번에 찍히는 꼴이라 남지 않음). 겹치지 않는 조각(`DT-5a`)으로 다시 돌린 것이 위 표의 줄
- 시험 중 키오스크 창이 화면을 덮었지만 이 세션(VS Code)은 끊기지 않았다. 시험 사례는 키를 앱 안(`sendInputEvent`)으로만 보냈다

## 3. 고친 것(원인 → 고침 → 위반 주입)

### 3-1. Windows에서 키오스크 창이 화면을 덮지 않음(DT-5 · DT-6) — `src/main.js`

- 증상: `isFullScreen()` · `isKiosk()`는 참인데 창은 8초 내내 802×592(기본 800×600 꼴) — 작업 표시줄이 보이는 자리
- 원인(탐침 — 옵션 조합마다 1.2초 뒤 크기): `kiosk`만 · `+movable:false` · `+minimizable:false` · `+maximizable:false`는 1024×640(덮음). **`resizable: false`가 들어가면 802×592**. `fullscreen: true`를 더해도 · 창을 만든 뒤 `setKiosk(true)`를 불러도 같다. 크기 바꾸기를 끈 창은 전체 화면이 창 크기를 바꾸지 못한다
- 고침: 만들 때 `resizable`을 빼고, 만든 직후(같은 틱) `w.setResizable(false)`. 탐침 5/5 덮음 · 그 뒤 `setSize(500, 400)`도 먹지 않음 · `isResizable()` 거짓. `enter-full-screen` 사건은 생성자 kiosk에서는 오지 않아 쓰지 않음
- 위반 주입: 고치기 전 1회차가 그대로 빨강(`DT-5a 창 크기 {802×592} ≠ 화면 {1024×640}`) → 고친 뒤 a · b 모두 `1024×640 = 화면`
- 운영체제 분기 없는 코드라 맥에서도 같은 줄이 돈다 → **맥이 DT-5a · 6a · 5b · 6b를 다시 잼**

### 3-2. Windows에서 `minimizable: false`여도 작게 만들어짐(DT-6)

- 증상: 시험의 `win.minimize()`가 먹음(`minimized: true` · 800×592로 돌아감). `minimizable: false`는 Windows에서 최소화 단추만 없앤다 — 작업 표시줄 누름 · Win+↓ · Win+D 같은 운영체제 길(`WM_SYSCOMMAND SC_MINIMIZE`)도 같은 결과
- 고침: `minimize` 사건에서 곧 `restore()`(기록 `restored-minimize`). 탐침 3/3 — 되살리면 1024×640 · 키오스크 · 전체 화면 그대로(`setKiosk` 다시 부를 필요 없음). `setPosition`은 원래 막혀 있었다(`movable: false`)
- 위반 주입: 2회차가 그대로 빨강(`DT-6a 작게 · 옮기기가 먹음 … minimized: true`) → 고친 뒤 통과 · §6의 `SC_MINIMIZE` 메시지도 `restored-minimize` 뒤 덮은 그대로

### 3-3. 앱이 떠 있는 동안 앱 데이터 폴더 파일이 잠김(DT-31 · DT-33) — `test/harness.mjs` · `test/cases-life.mjs`

- 증상: `filesContaining`이 `EBUSY: resource busy or locked`로 던져 사례 둘이 실패
- 원인(탐침): 떠 있는 동안 읽을 수 없는 파일 — `Network\Cookies`(20KB SQLite — Chromium이 Windows에서 독점으로 엶) · `Network\Cookies-journal` · `Local Storage\leveldb\LOCK` · `Extension State\LOCK`. 닫은 뒤에는 0개
- 고침: 쿠키 DB는 원문이 들 수 있는 자리라 건너뛰고 통과로 치지 않는다. `filesContaining`이 `{ hits, locked }`를 돌려주고, 사례는 떠 있는 동안 읽을 수 있는 파일을 훑고 **앱을 닫은 뒤 다시 훑어 `locked`가 빈 것까지** 본다(DT-30/31/32 · DT-33 둘 다). 두 운영체제 같은 코드(맥은 떠 있는 동안 locked가 0이라 앞 검사가 예전과 같음)
- 기록: `떠 있는 동안 잠긴 파일 5개는 닫은 뒤 읽음`(a · b)

### 3-4. 운영체제 표 밖에서 Windows로 돌지 않던 것

| 파일                                 | 바꾼 것                                                                                             | 까닭                                                                                                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/fuses.mjs`                     | `@electron/fuses read --app`에 앱 폴더 대신 **실행 파일**(`exePath(app)`)                           | Windows는 Fuse가 실행 파일에 있고 폴더를 주면 못 읽음. 맥은 라이브러리가 `.app/Contents/MacOS/…`를 Electron Framework로 풀어 같은 파일을 읽음(`APP_BUNDLE_BINARY_REGEX`) — **맥이 `check:fuses` 다시 잼** |
| `test/fuses.mjs`                     | 서명 실패 글의 갈래 이름 `app.includes("/test/")` → `${sep}test${sep}`                              | Windows 경로는 역슬래시                                                                                                                                                                                   |
| `test/fuses.mjs` · `forge.config.js` | `` `dist-pack/${pack}` `` → `join("dist-pack", pack)`                                               | 경로에 `/`를 박지 않음(동작은 같았음)                                                                                                                                                                     |
| `scripts/desktop-kiosk.mjs`          | `spawnSync("pnpm", …)` → `spawnSync(process.execPath, ["pack.mjs", "make"], { cwd: apps/desktop })` | Windows의 pnpm은 `pnpm.cmd`라 셸 없이 부르면 ENOENT. run.mjs와 같은 꼴(같은 일 — make 스크립트가 `node pack.mjs make`)                                                                                    |

## 4. gate:fast가 Windows에서 빨강인 원인(desktop 밖 — 고치지 않음)

| #   | 시험                                         | 건수 | 원인                                                                                                                                               | 고칠 곳                                                            |
| --- | -------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | `scripts/guard/guard.test.mjs`               | 30   | 시험 git 환경 `GIT_CONFIG_GLOBAL: os.devNull` — Windows는 `\\.\nul`이고 git이 `unable to access '\\.\nul': Invalid argument`로 `git init`부터 거부 | 빈 임시 파일을 global 설정으로 주기 등                             |
| 2   | `scripts/checks/check-tokens.test.mjs`(TK-2) | 1    | `node --import ./scripts/lib/block-react.mjs` — 훅이 절대 경로를 file URL로 바꾸지 않음(`ERR_UNSUPPORTED_ESM_URL_SCHEME … protocol 'c:'`)          | `pathToFileURL`                                                    |
| 3   | `scripts/deploy/vercel.test.mjs`             | 1    | 기대 정규식 `assets\/index\.js` — Windows 출력은 `assets\index.js`                                                                                 | 출력 경로를 `/`로 맞추거나 `[\\/]`                                 |
| 4   | `packages/core` `test` 스크립트              | —    | `TZ=UTC vitest run && …` — POSIX 셸 꼴이라 Windows(cmd)에서 멈춤. `pnpm -r`이 core에 기대는 workspace를 돌지 않음                                  | `cross-env` 꼴 또는 node 스크립트(packages/core — 이 세션 범위 밖) |

- gate:fast는 `&&`로 이어져 1-3에서 멈추므로 workspace vitest(4)는 gate:fast 안에서 돌지 않았다. 따로 돌린 결과는 §2 마지막 줄
- 사람이 정할 것 4번(§8)

## 5. 알게 된 것

1. **Electron 45는 postinstall이 없다** — `pnpm install --frozen-lockfile`만으로는 바이너리가 없고(`node_modules/electron/dist` 없음), 처음 `require("electron")` · Playwright 띄움 때 받는다. 이 기계는 `node node_modules/electron/install.js`로 먼저 받음(58초)
2. **Playwright `_electron`은 Windows에서 `shell: true`**(1.63 — 인자를 큰따옴표로 감싸 한 줄로). 레포 경로의 한글 · `--host-resolver-rules=MAP … 127.0.0.1:포트`(공백) · 공백 · 한글 · 괄호가 든 실행 파일 경로(`…\키오스크 앱 (시험)\VsoKiosk.exe` — 탐침)와 앱 데이터 폴더 모두 그대로 됨
3. 그래서 `a.proc`(Playwright가 준 자식)은 **cmd.exe**이고 Electron은 그 자식이다. `harness.mjs` `close()`의 마지막 수(`proc.kill("SIGKILL")`)는 Windows에서 셸만 끝내 Electron이 남을 수 있다. 이번 실행들에서는 `app.close()`가 늘 먹어 남은 프로세스 0(매번 확인) — 고치지 않음(맥이 정할 것: `taskkill /T /F` 꼴은 운영체제 표 칸이 됨)
4. 묶은 Windows 앱 안: `VsoKiosk.exe` · `resources\app.asar` · DLL들 · `locales\`. 실행 파일 리소스 `INTEGRITY/ELECTRONASAR` = `[{"file":"resources\\app.asar","alg":"SHA256","value":…}]` — Packager가 resedit로 넣음(Wine 불필요). Fuses는 FusesPlugin이 `packageAfterCopy`에서 `electron.exe`에 걸고 Packager가 이름을 바꾼다 → `afterPackage`는 할 일 없음이 맞음
5. `pack.mjs package`가 Windows에서 `{"packaged":[null]}`를 찍는다(묶은 폴더는 제자리에 생김). Forge 8 결과의 필드 이름 문제로 보임 — 맥 출력과 견줄 것
6. **보안 저장소 DPAPI**: 묶음 층 DT-30b-32b가 사람 손 없이(대화상자 0) 저장 · 꺼냄 · 지움 통과. Electron `safeStorage`는 Windows에서 앱 데이터 폴더 `Local State`의 키를 DPAPI(현재 사용자)로 감싼다(문서 근거 — 잰 것은 「대화상자 없이 됨」까지). 맥 키체인과 달리 **실행 파일 해시에 묶인 허용이 없어, 같은 사용자로 도는 어느 프로그램이든 풀 수 있다** · Electron 판을 바꿔도 대화상자가 없다 → DT-34 README의 Windows 대가
7. 개발 층 기록이 Windows에서도 「보안 저장소 가짜」로 찍힌다 — Playwright 로더가 붙이는 `--use-mock-keychain`은 맥 키체인만 바꾸는 스위치라 Windows 개발 층은 실제로 DPAPI를 쓴다(문서 근거). 사례 글만 틀림(판정에는 영향 없음) — §8-5
8. 줄 끝: 이 기계는 Git 설치 기본 `core.autocrlf=true`(시스템 설정)이고 레포에 `.gitattributes`가 없다. 레포 안 `core.autocrlf false`로 바꾼 뒤에도 브랜치를 바꿀 때 바뀌지 않은 파일 678개가 CRLF로 남아 prettier `endOfLine: lf`에 걸렸다(옮겨 두고 git이 다시 풀게 해 0개로 맞춤 — 내용 차이 0 확인) — §8-4
9. 앱 메뉴: Windows에서 `Menu.setApplicationMenu`는 창 안 메뉴 막대가 되고 `about` 역할은 메시지 상자를 띄운다. 키오스크에서는 메뉴 막대가 처음부터 숨겨지고(`isMenuBarVisible()` 거짓) Alt · F10(앱 안 키) · `WM_SYSCOMMAND SC_KEYMENU`로도 나오지 않았다(§6)
10. 이 기계는 정품 인증이 안 되어 **「Windows 정품 인증」 워터마크가 키오스크 창 위에** 그려진다(운영체제가 그림 — 화면 녹화 · 캡처에 들어감)
11. `test/layers.mjs`의 시험 인증서는 `openssl`을 부른다 — Git for Windows의 Git Bash PATH에는 있고(OpenSSL 3.5) PowerShell · cmd PATH에는 없다. 묶은 앱 시험은 Git Bash에서 돌리거나 PATH에 더해야 한다
12. Ctrl+Shift+Esc로 뜬 작업 관리자는 이 기계에서 관리자 권한으로 돌아 세션에서 닫지 못했다(`Stop-Process` 거부) — 사람이 닫음

## 6. 잰 것 — 묶은 시험 갈래 앱(키오스크 · 안내 쪽)

방법: Playwright로 묶은 앱을 띄우고 ① 앱 안 키(`webContents.sendInputEvent` — 메인 입력 길을 거침) ② 창 핸들에 운영체제 메시지(`PostMessage` — 초점과 상관없이 그 창에만 감) ③ 운영체제 키(합성 `keybd_event` — **앞 창이 이 앱일 때만** 보냄 · Esc처럼 다른 창에서 위험한 키는 혼자 보내지 않음) ④ 화면 찍기(레포 밖 — 개인 정보가 들어 올리지 않음).

| 무엇                                           | 결과                                                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 처음 상태                                      | 1024×640 = 화면 · 키오스크 · 전체 화면 · 초점 · **작업 표시줄 안 보임 · 메뉴 막대 안 보임**(화면 찍기) · 맨 위 창(topmost) 아님 |
| 앱 안 F11 · Ctrl+W · Ctrl+Q · Ctrl+F4 · Alt+F4 | 아무 일 없음(창 1 · 덮은 그대로 · 사건 없음)                                                                                    |
| 앱 안 Alt · F10                                | 메뉴 막대 나오지 않음                                                                                                           |
| 앱 안 Ctrl+R · Ctrl+Shift+I · F12              | 아무 일 없음(묶은 앱은 DevTools 끔)                                                                                             |
| `WM_SYSCOMMAND SC_CLOSE`(Alt+F4의 운영체제 길) | `blocked-close` · 창 그대로                                                                                                     |
| `WM_CLOSE`(작업 표시줄 「창 닫기」 길)         | `blocked-close` · 창 그대로                                                                                                     |
| `WM_SYSCOMMAND SC_MINIMIZE`                    | `restored-minimize` · 덮은 그대로(§3-2)                                                                                         |
| `SC_KEYMENU` · `SC_MAXIMIZE` · `SC_RESTORE`    | 아무 일 없음                                                                                                                    |
| **Win 키**                                     | **시작 메뉴 · 작업 표시줄이 키오스크 위로 뜸**(검색 창이 맨 위) — 앱이 막을 API 없음. 다시 Win을 보낸 뒤 앞 창이 앱으로 돌아옴  |
| Alt+Tab(합성)                                  | 앞 창이 바뀌지 않음 — 합성 키로는 결론을 못 냄 → 사람 확인: 실제 키로는 다른 창으로 넘어감(§9)                                  |
| **Ctrl+Shift+Esc**(합성)                       | **작업 관리자가 키오스크 위로 앞에 뜸**(작업 표시줄도 보임) → 「작업 끝내기」로 끝낼 수 있는 길                                 |
| `taskkill /PID … /T`(정중히)                   | 끝나지 않음(「/F로만 끝낼 수 있음」 · 자식 있음) · 앱 사건 없음                                                                 |
| `taskkill /PID … /F /T`                        | 끝남(종료 코드 1)                                                                                                               |

- DT-24 실행 확인(묶은 배포판): Fuses 읽은 값 = 승인 값(`RunAsNode` · `EnableNodeOptionsEnvironmentVariable` · `EnableNodeCliInspectArguments` · `GrantFileProtocolExtraPrivileges` 끔 · `OnlyLoadAppFromAsar` · `EnableEmbeddedAsarIntegrityValidation` 켬) · 시험 갈래는 `EnableNodeCliInspectArguments` 하나만 다름 · `ELECTRON_RUN_AS_NODE=1` → 앱으로 뜸 · `NODE_OPTIONS --require` 먹지 않음 · `--inspect` 검사기 없음 · **app.asar 한 바이트 바꿈 → 「ASAR Integrity Violation」 · 뜨지 않음(종료 1)** — 맥과 같음

## 7. DT 줄마다 — Windows

층 a 개발 · b 묶음. 「통과」는 이 기계 · 이 판에서 시험이 초록.

| 줄                       | Windows 결과                                                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DT-1                     | 통과(§3-1 고친 뒤) · 콘솔 오류 0                                                                                                                                                            |
| DT-2                     | 통과 — 묶는 명령 종료 0 · `build-config.json {"kioskUrl":"https://kiosk.vso.test"}` · localhost 없음                                                                                        |
| DT-3                     | README에 「Windows 11 Home · x64에서 확인함」(판 · 기계 그대로)으로 바꿀 재료 — §8-1                                                                                                        |
| DT-4a · 4b · DT-27       | 통과 — 1280×800(KI-28 · 10 · 48 · 51 · 56 · 14) · 60초(KI-46) · 1920×1080(K-4 · 가로 넘침 0) · K-3 Esc · 초점 가둠                                                                          |
| DT-5a · 5b               | 처음 빨강 → §3-1 → 통과(1024×640 = 화면)                                                                                                                                                    |
| DT-6a · 6b               | 처음 빨강 → §3-2 → 통과. 메뉴 막대 · 작업 표시줄 안 보임(§6 화면 찍기) — 사람 눈(DT-40)은 대기                                                                                              |
| DT-7a · 7b               | 통과 — 막을 역할 0 · close 막음 · `window.close` → 창 다시 만듦. 운영체제 길 SC_CLOSE · WM_CLOSE도 막힘(§6). **사람 확인(2026-12-24 · 공개 주소 앱): 실제 키보드로 창 닫기 키가 먹지 않음** |
| DT-8a · 8b               | 통과 — 죽음 0ms · 이어 죽음 833 · 1145ms · 멈춤 → 10017 · 10007ms                                                                                                                           |
| DT-9                     | 재지 않음(운영체제 쪽 다시 띄우기 — 작업 스케줄러 등) — 사람                                                                                                                                |
| DT-10a · 10b · 11a · 11b | 통과                                                                                                                                                                                        |
| DT-12                    | 잰 것: Ctrl+Shift+Esc → 작업 관리자가 앞에 뜸 · taskkill(정중) 안 끝남 · taskkill /F 끝남(§6). **사람 확인(2026-12-24): 작업 관리자로 끔** — 어느 키로 작업 관리자를 열었는지는 적지 않음   |
| DT-13                    | 재지 않음(로그인 자동 실행) — 사람                                                                                                                                                          |
| DT-14-23 a · b           | 통과 — 보안 기본값 · 허용 출처 · 새 창 5번 막음 · preload 셋 · IPC 거절 9 · CSP 위반 주입 · 권한 거절 · 위험 설정 · 사용자 프로토콜 · DT-23b 시험 인증서 안 믿으면 -202                     |
| DT-20                    | 통과(넷 × 두 층)                                                                                                                                                                            |
| DT-24                    | 통과 — §6 끝 줄 · 서명 검사는 빈 목록(서명 없음)                                                                                                                                            |
| DT-26                    | Electron 45.8.2 그대로                                                                                                                                                                      |
| DT-28                    | a · b 같은 결과(둘 다 처음 같은 줄이 빨강 → 같은 고침으로 초록)                                                                                                                             |
| DT-30-32 a · b           | 통과 — a는 DPAPI(기록 글만 「가짜」 — §5-7) · b는 DPAPI · 떠 있는 동안 잠긴 파일 5개는 닫은 뒤 읽음 · 원문 0                                                                                |
| DT-33                    | 통과(층 a만)                                                                                                                                                                                |
| DT-34                    | Windows 대가 재료 — §5-6                                                                                                                                                                    |
| DT-36                    | 사람 확인(2026-12-24): 「인터넷에서 받음」 표시를 붙인 zip을 풀어 열면 SmartScreen 경고가 뜨고, 실행 단추를 찾아 누르면 켜짐(§9)                                                            |

## 8. 사람이 정할 것(권고 · 다르면 다시 할 범위)

1. **README DT-3 · DT-12 · DT-38 문구** — 권고: 「Windows 11 Home · x64에서 확인함」 + 아래 한계를 그대로. 다르면: README만 고침
   - Windows Home에는 운영체제 키오스크 잠금(할당된 액세스는 Pro 이상 · Keyboard Filter · Shell Launcher는 Enterprise · Education)이 없다. 앱은 창을 덮고 닫기 · 작게 · 크기 바꾸기 · 앱 단축키를 막을 뿐, **Win 키(시작 메뉴 · 작업 표시줄) · Ctrl+Shift+Esc · Ctrl+Alt+Del(작업 관리자 — 강제 종료 길)은 막지 못한다**. Alt+Tab도 운영체제 몫(앱 API 없음)
   - 강제 종료: Ctrl+Shift+Esc 또는 Ctrl+Alt+Del → 작업 관리자 → VsoKiosk 작업 끝내기(`platform.mjs` forceQuit)
   - 보안 저장소 DPAPI의 대가(§5-6)
2. **main.js 두 고침(§3-1 · 3-2)을 모든 운영체제에 그대로** — 권고: 그대로(분기 없음 · 맥에서 달라질 것이 없다고 봄(추정 — `resizable`은 만든 직후 같은 값으로 끄고, 맥은 작게 만들기가 원래 먹지 않아 `minimize` 사건이 오지 않을 것) → §10 다시 잼으로 확인). 다르면: 운영체제 표에 선택 칸을 더해 Windows만 — `cases-shell.mjs` 단언은 그대로
3. **키오스크 창을 맨 위(`alwaysOnTop`)로 둘지** — 권고: 두지 않음(플랜에 없는 기능 · 작업 관리자가 앞에 떠야 강제 종료 길이 산다 — DT-12). 다르면: main.js 한 줄 + DT-12 다시 잼
4. **Windows에서 gate:fast를 초록으로 만들지**(§4 네 꼴 · `.gitattributes`에 `* text=auto eol=lf`) — 권고: 맥 합칠 때 따로 한 커밋으로(scripts · packages/core · 레포 설정이라 이 세션 범위 밖). 다르면: Windows 세션이 다시 받아 고침
5. 개발 층 보안 저장소 글(§5-7) — 권고: `PlatformSpec`에 선택 칸(예: `mockKeychain` — 그 운영체제에서 `--use-mock-keychain`이 먹는지)을 더해 글만 고침. 다르면: 그대로 두고 검증 기록에 적음

## 9. 사람 확인(묶은 앱 — `pnpm desktop:kiosk`로 공개 주소 앱을 열고)

2026-12-24 사람이 이 기계에서 공개 주소 앱(07:44에 뜸)을 띄워 본 결과 — 사람의 말 그대로: 「키는 안먹네. 그냥 작업관리자로 껐어.」

- DT-7b 실제 키보드: Alt+F4 · Ctrl+W · Ctrl+Q · F11 — 창이 닫히지 않음 → **확인함**(키가 먹지 않음 · 키마다 따로 적지는 않음)
- DT-12: 작업 관리자 → 「작업 끝내기」로 끝남 → **확인함**(작업 관리자로 끔) · 두 번째(아래)는 Ctrl+Alt+Del → 작업 관리자 → 작업 끝내기로 끔
- DT-6 · DT-40 눈: 실제 Win 키 → 시작 메뉴 · 작업 표시줄이 키오스크 위로 뜸 · 실제 Alt+Tab → 다른 창으로 넘어감(새는 길 — 앱이 막을 API 없음 · §8-1 README 한계) · 메뉴 막대 · 작업 표시줄이 처음에 보이지 않는지는 따로 말하지 않음
- 두 번째 사람 확인(같은 날 · 묶은 배포판을 다시 켬 · 차례: Win → Alt+Tab → Ctrl+Alt+Del로 끄기) — 사람의 말 그대로: 「아까도 됐던것들이네. 했어.」 → 세 길 모두 됨(Win · Alt+Tab은 새고, Ctrl+Alt+Del로 끔)으로 받아 적음
- DT-36: make의 zip에 Mark of the Web(`Zone.Identifier` 스트림 · `ZoneId=3` — 브라우저로 받은 파일과 같은 표시)을 붙이고 탐색기 「압축 풀기」 → `VsoKiosk.exe` 두 번 누름 → 사람의 말 그대로: 「경고뜨고 실행버튼 찾아서 누르니까 켜져」 → **확인함**(경고가 뜸 · 실행 단추로 열림). 경고 문구 전문 · 단추 자리(「추가 정보」 뒤인지)는 적지 않음 — README에 문구를 옮길 때 다시 봄. 실제로 내려받은 파일 · 다른 사용자 계정은 아님(릴리스 전 — DT-37)
- DT-9 · DT-13 → 대기

## 10. 맥이 할 일

> 맥이 함(2026-12-24 · D-089): 합쳐 다시 잼(맥 단위 106 · 개발 15/15 · 묶음 15/15 · 건넘 0) · 결정 기록 · 협업 요청(C-91-C-93) · 판정 표 12 · 검증 기록 §21 · README 운영체제 표로 옮김

- 이 브랜치를 합치고 **맥에서 다시 잼**: `pnpm check:desktop` · `pnpm check:desktop:packed`(바뀐 공통 코드 — `src/main.js` §3-1 · 3-2 · `test/fuses.mjs` 읽는 자리 §3-4 · `test/harness.mjs` · `test/cases-life.mjs` §3-3)
- `apps/desktop/CLAUDE.md` 표의 `forge.config.js` 줄(「묶은 뒤 할 일 … 맥: …」)에 Windows는 할 일 없음을 · 「알아 둘 것」에 §5-2 · 3 · 11을 옮김
- 판정 표 12 증거 칸 · 결정 기록 · 협업 요청에 §8 · §9를 번호 매겨 옮김 · README 문구(§8-1)
- §5-5 `{"packaged":[null]}`가 맥에서도 그런지

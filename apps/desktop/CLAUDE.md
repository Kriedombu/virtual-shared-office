# apps/desktop — 키오스크를 감싸는 Electron 껍데기

- 역할: 허용한 kiosk 주소 하나를 전체 화면 · 키오스크 모드로 띄우는 Electron 껍데기. 판정 표 `docs/judgement/12-desktop.md`(DT-1-DT-42) · 검증 기록 `docs/judgement/12-desktop-검증기록.md`
  - Electron 45.8.2(패치 판까지 고정 — DT-26 · 사람이 정할 것 1번). 운영체제는 macOS · Windows · Linux(사용자 2026-12-24 「운영체제 관계 없이 띄워야지」 — 확인 범위는 판정 표 12 DT-3)
  - 운영체제마다 다른 값(묶은 앱 자리 · 실행 파일 · app.asar · 묶은 뒤 할 일 · 서명 검사 · 여는 법 · 강제 종료 · 보안 저장소)은 `platform.mjs` 표 한 곳. 운영체제 이름 · 맥 앱 꼴 · 서명 도구 · `process.platform`을 그 밖에 쓰지 않는다(`test/platform.test.js`가 막음 — 주석은 됨)
  - 화면은 kiosk 앱이 그린다. 이 앱이 그리는 화면은 안내 쪽 하나(K-1 「서버에 연결할 수 없음」의 데스크톱 판 — 앱 안 사용자 프로토콜 `vso-desktop://notice/`)
- 가져다 써도 되는 것: 없음(workspace 패키지 · kriedombu-ui를 쓰지 않는다 — 린트가 막는다 · DT-1). 개발 의존 `@vso/config`(ESLint · TypeScript)만
- 건드리면 안 되는 곳: 다른 apps/\* · packages/\*. kiosk 쪽 짝(CSP 머리글 · 갱신 자격을 둘 곳 고르기)은 `apps/kiosk/src/csp.ts` · `terminal.ts` `credentialStore`
- 보안 기본값을 바꾸지 않는다: `nodeIntegration` 끔 · `contextIsolation` · `sandbox` 켬 · `webSecurity` 켬 · `webviewTag` 끔 · `shell.openExternal` 안 씀(린트 `desktopRestrictions` — DT-14 · DT-22 · DT-25)
- 화면 문구는 `src/messages.js` 한 파일에 합니다체로. 안내 쪽 색은 kiosk 테마 값을 출처 주석과 함께 옮긴 것(`src/notice.js`)

## 파일

| 파일                | 역할                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.js`       | 창 하나(키오스크 · 전체 화면) · 허용 출처 밖 옮기기 · 리다이렉트 · 새 창 · 웹뷰 막기 · 권한 모두 거절 · CSP 머리글 없는 kiosk 문서 거절 · 안내 쪽 · 다시 붙기 · 렌더러 죽음 · 멈춤 다시 띄우기 · 창 닫기 막기 · IPC 셋                                                                                                                                                                  |
| `src/policy.js`     | 판단만 하는 함수(Electron을 가져오지 않음) — 허용 출처 · 주소 견주기 · 기록할 주소 꼴 · 다시 붙기 간격 · IPC 검사 · CSP 있음 · 앱 메뉴 틀                                                                                                                                                                                                                                               |
| `src/values.js`     | 승인 값(다시 붙기 간격 · 멈춤 10초 · 갱신 자격 길이 · 채널 이름) — 근거 D-010 · 사람이 정할 것                                                                                                                                                                                                                                                                                          |
| `src/credential.js` | 갱신 자격 보관 — `safeStorage` 비동기 API로 암호문만 앱 데이터 폴더에 · 쓸 수 없으면 메인 프로세스 메모리에만(DT-30-DT-33)                                                                                                                                                                                                                                                              |
| `src/preload.cjs`   | 샌드박스 preload — `vsoDesktop` 아래 함수 셋(`saveCredential` · `loadCredential` · `clearCredential`)만                                                                                                                                                                                                                                                                                 |
| `src/notice.js`     | 안내 쪽(HTML · CSS · 남은 초를 세는 스크립트 · 자기 CSP)                                                                                                                                                                                                                                                                                                                                |
| `src/messages.js`   | 앱 이름 · 메뉴 · 안내 쪽 문구                                                                                                                                                                                                                                                                                                                                                           |
| `build-config.json` | 레포에 없음 — 묶을 때 `forge.config.js`가 앱 안(asar)에 써 넣는 허용 주소 `kioskUrl`(https 출처만 · 묶은 앱은 이것만 읽음). 개발 실행은 환경 변수 `VSO_KIOSK_URL`                                                                                                                                                                                                                       |
| `forge.config.js`   | Electron Forge 설정 — 승인 Fuses(`APPROVED_FUSES` · 정할 것 10번) · 시험 갈래만 다른 Fuse 하나(`TEST_ONLY_FUSES`) · `build-config.json` 쓰기 · 묶은 뒤 할 일은 운영체제 표(맥: Framework만 ad-hoc 다시 서명 — 검증 기록 §13 · Windows · Linux: 할 일 없음 — Fuse가 실행 파일 안에 있고 Packager가 Windows 실행 파일 리소스에 asar 무결성을 넣음(Wine 불필요)) · zip 만들기(운영체제 셋) |
| `platform.mjs`      | 운영체제 표 — 운영체제마다 칸 하나(`PLATFORMS.darwin` · `win32` · `linux`) · `platformSpec()`은 빈 칸이면 무엇을 채울지 알리며 던짐 · 묶기 설정 · 시험 · `scripts/desktop-kiosk.mjs`가 읽음 · 앱(asar)에는 들어가지 않음                                                                                                                                                                |
| `pack.mjs`          | Forge API로 묶기 · 만들기(`package` · `make`) — Forge CLI는 pnpm isolated node-linker에서 멈춰 쓰지 않음(검증 기록 §13). 산출은 `dist-pack/<release\|test>/`(git이 무시)                                                                                                                                                                                                                |

## 실행

- 개발 실행: kiosk 미리 보기(CSP 머리글이 실린 응답)를 띄운 뒤 `VSO_KIOSK_URL=<kiosk 출처> pnpm --filter @vso/desktop start`. 출처 꼴만 받고 이 기계(loopback)의 http · https만 허용한다(정할 것 2번). 주소가 없거나 틀리면 안내 쪽(설정)을 보인다
- 묶기: `VSO_DESKTOP_KIOSK_URL=<https 출처> pnpm --filter @vso/desktop package`(앱) · `… make`(zip — 서명 · 공증 없음). `VSO_DESKTOP_PACK=test`면 시험 갈래(Fuse 하나만 다름). 출처가 https가 아니거나 loopback이면 묶기가 멈춘다
- 앱 데이터 폴더는 개발 실행에서만 `VSO_DESKTOP_USER_DATA`로 바꿀 수 있다(시험이 앱마다 새 폴더를 줌)
- 메인 기록은 표준 출력에 JSON 한 줄씩(`{"desktop": 사건, …}`) — 주소는 출처만, 갱신 자격 원문은 찍지 않는다

## 시험

- 단위(vitest — `pnpm --filter @vso/desktop test`): `test/policy.test.js`(판단 함수 · preload 채널) · `test/credential.test.js`(가짜 safeStorage) · `test/lint-rules.test.js`(위험 꼴마다 린트 빨강 · 의존) · `test/platform.test.js`(운영체제 글은 `platform.mjs` 밖에 없음 · 표 꼴)
- 개발 실행 시험(루트 `pnpm check:desktop` = `node apps/desktop/test/run.mjs` — `pnpm gate`에만, `gate:fast`에는 없음 · 정할 것 9번): Playwright `_electron`으로 소스의 main을 띄운다. simulator · kiosk 미리 보기를 스크립트 안에서 띄우고 끝에 닫는다
  - 먼저 `pnpm --filter @vso/kiosk build`(dist가 없으면 종료 코드 2) · 운영체제 표 칸 없이도 돈다
  - `ONLY=<사례 ID 조각>,…`로 좁히고 `REPEAT=n`으로 되풀이(새 시험 · 고친 시험 10번). 키오스크 창이 화면 전체를 덮으므로 동시에 돌리지 않는다 · 같은 포트를 쓰는 검사와 함께 돌리지 않는다
  - 화면 없는 Linux · 다른 창과 초점을 다투지 않게: `pnpm --filter @vso/desktop check:dev:xvfb` · `check:packed:xvfb`(`test/xvfb.mjs` — Xvfb 1920×1080 + 창 관리자를 스크립트 안에서 띄우고 닫음). 창 관리자가 꼭 있어야 한다(없으면 X11이 전체 화면을 들어주지 않아 DT-5 거짓 빨강 — 종료 코드 2로 멈춤). PATH의 `openbox` 또는 `VSO_XVFB_WM=<실행 파일>` · 잰 것 `docs/desktop-os/linux.md`
  - 건넘: 이 환경에서 잴 수 없는 사례는 `skip: true`를 단 오류로 까닭과 대신 잰 것을 알린다 — 실패도 통과도 아님(종료 코드에 넣지 않음 · 끝에 「건넘」 목록). 지금은 DT-30-32가 저장소 basic_text(소스에 박힌 키)일 때 하나
  - 사례: `test/cases-shell.mjs`(DT-1 · 5a · 6a · 7a · 14a-22a) · `test/cases-life.mjs`(DT-8a · 10a · 11a · 23a · 30a-33) · `test/cases-kiosk.mjs`(DT-4a · DT-27) · 도구 `test/harness.mjs`
  - 알아 둘 것(검증 기록 §4-§7): Electron이 막은 이동 뒤에는 Playwright Locator 누름이 멈춘다(`page.evaluate`로 누름) · 렌더러가 죽은 뒤에는 Playwright page를 다시 쓸 수 없다(`a.view`로 읽음) · DevTools가 붙으면 Chromium이 멈춤(`unresponsive`)을 알리지 않는다 · 키는 `webContents.sendInputEvent`로 보내야 메인의 입력 길(before-input-event)을 거친다 · 오프라인 흉내는 웹소켓에 닿지 않는다
- 묶은 앱 시험(루트 `pnpm check:desktop:packed` = `node apps/desktop/test/run.mjs --packed` — `pnpm gate` 끝 · DT-\*b 줄): 지금 운영체제의 표 칸이 비어 있으면 종료 코드 2 · 배포판(release) · 시험 갈래(test)를 묶고 → Fuses 검사(`test/fuses.mjs` — DT-24) → 시험 갈래를 Playwright `_electron.launch({ executablePath })`로 띄워 개발 층과 **같은 사례 함수**(`shellCases(L)` · `lifeCases(L)` · `kioskCases(L)` — ID 끝 a · b)를 돈다. 층마다 다른 것은 `test/layers.mjs` 층 객체(띄우기 · kiosk 미리 보기 http/https · 시험 쪽)뿐
  - 시험 갈래와 배포판의 차이는 Fuse 하나(`EnableNodeCliInspectArguments` — 끄면 Playwright가 붙지 못함 · 검증 기록 §14). 시험용 https 출처 `https://kiosk.vso.test`는 Chromium 실행 인자(`--host-resolver-rules` · `--ignore-certificate-errors-spki-list` + `--user-data-dir`)로만 믿는다 — 앱 코드에 인증서 오류 무시가 없고 린트가 막는다
  - `SKIP_PACK=1`이면 묶지 않고 `dist-pack`의 것을 쓴다(같은 소스로 되풀이할 때만) · Fuses만: `pnpm --filter @vso/desktop check:fuses`
  - 알아 둘 것(Windows — `docs/desktop-os/windows.md` §5): Electron 45는 postinstall이 없어 바이너리를 처음 띄울 때 받는다(`node node_modules/electron/install.js`로 먼저) · Playwright `_electron`은 Windows에서 `shell: true`라 Playwright가 준 자식은 cmd.exe(마지막 수 `proc.kill`은 셸만 끝냄 — `app.close()`가 늘 먹어 남은 것 0) · 묶은 앱 시험의 시험 인증서는 `openssl`을 부른다 — Git Bash에서 돌린다 · 줄 끝은 `.gitattributes`(LF)
  - 알아 둘 것(검증 기록 §15 · §16): 개발 층은 Playwright 로더가 `--use-mock-keychain`을 붙여 가짜 저장소로 돈다(맥 — Windows는 이 스위치가 먹지 않아 실제 DPAPI · Linux는 `--password-store=basic`도 붙어 늘 basic_text · 기록 글은 운영체제 표 `mockKeychain`) — 실제 운영체제 보안 저장소는 묶음 층만 · 묶은 앱은 Playwright가 붙기 전에 시작한다(시작 직후 기록 · 첫 문서 콘솔은 놓칠 수 있어 다시 읽거나 다시 띄워 잰다)
  - 단위 `test/pack.test.js`(build-config 꼴 · 승인 Fuses 값)

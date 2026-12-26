# desktop 운영체제 — Linux 칸 · Linux 시험 결과

- 브랜치 `desktop-linux` · 바탕 `e306d8d`(desktop-os — Windows 결과를 맥이 합친 것) · 시험한 코드 = 이 파일과 같은 커밋
- **판정: 통과 — desktop 몫**(단위 106 · 개발 실행 15 중 통과 14 · 건넘 1 · 묶은 앱 15 중 통과 14 · 건넘 1 · Fuses DT-24 · `pnpm gate:fast` 0).
  건넘 1은 DT-30-32다. 이 기계에는 Secret Service가 없어 저장소가 basic_text다. 실제 Secret Service를 띄운 묶음 층에서는 10번 모두 통과했다(§2 · §6-1). 사람 확인 대기 줄은 §9에 모았다
- 쓴 날 2026-12-24 · 맥이 합칠 때 결정 기록 · 협업 요청 · 판정 표 · README로 옮긴다(이 파일은 번호를 매기지 않음)

## 1. 환경

| 항목         | 값                                                                                                                                                                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 기계         | Steam Deck(AMD Zen 2 · x86-64) · Windows 11 위 WSL2                                                                                                                                                                                                               |
| 운영체제     | Ubuntu 26.04.1 LTS · 커널 6.18.58.1-microsoft-standard-WSL2 · WSL 3.0.5.0 · WSLg 1.0.79(Weston · XWayland)                                                                                                                                                        |
| 자원         | `nproc` 8 · `free -m` 전체 7943 · 시작 때 쓰는 중 약 1800 · 쓸 수 있음 약 6100 · 스왑 2048(724 쓰는 중) — 긴 단계마다 앞뒤로 잼(쓰는 중 최대 2676 — 개발 층 되풀이 + gate:fast를 함께 돌릴 때)                                                                    |
| Node · pnpm  | 26.13.1 · 11.29.1                                                                                                                                                                                                                                                 |
| Electron     | 45.8.2 · Forge 8.1.2 · @electron/fuses 2.1.3 · Playwright 1.63.0                                                                                                                                                                                                  |
| 가상 화면    | Xvfb 2:21.1.22-1ubuntu1.3(깔려 있음) · 창 관리자 openbox 3.6.1-12ubuntu3                                                                                                                                                                                          |
| 깔지 않은 것 | openbox · zip(3.0-15ubuntu3.1) · gitleaks · gnome-keyring(50.0-1) · xdotool · xwd — sudo가 없어 `apt-get download` + `dpkg -x`로 세션 임시 폴더에 풀어 그 명령에만 PATH · 라이브러리 경로를 줌. gitleaks는 CI와 같은 8.30.1(공식 릴리스 · gate.yml의 sha256 확인) |
| 화면 세션    | `DISPLAY=:0` · `WAYLAND_DISPLAY=wayland-0` · `XDG_SESSION_TYPE` · `XDG_CURRENT_DESKTOP` 없음 · D-Bus 세션 버스 있음 · Secret Service(키링) 없음 · AppArmor 파일 시스템 없음(모듈만 올라옴)                                                                        |

## 2. 돌린 것(원시 종료 코드 — 긴 단계는 하나씩)

| 명령                                                                                              | 종료  | 걸림  | 비고                                                                                                                                             |
| ------------------------------------------------------------------------------------------------- | ----- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm --filter @vso/desktop typecheck` · `lint` · `test`(합친 뒤)                                 | 0     | —     | 단위 106 통과                                                                                                                                    |
| `pnpm --filter @vso/kiosk build`                                                                  | 0     | 2.4초 | 합친 뒤 kiosk 소스는 바뀌지 않아 다시 만들지 않음                                                                                                |
| `xvfb-run -a pnpm check:desktop`(창 관리자 없음 · 고치기 전)                                      | 1     | 101초 | 실패 2 — DT-5a(창 800×600 ≠ 화면) · DT-8a(자격 보관 사건을 `credential-saved`로만 기다림) → §3-1 · §3-3                                          |
| `xvfb-run -a pnpm check:desktop` · `check:desktop:packed`(창 관리자 없음 · `ONLY=DT-5` · 고친 뒤) | 1     | 15초  | 두 층 모두 DT-5 창 800×600 — 창 관리자 없는 X 서버는 전체 화면을 들어주지 않는다(§5-1) → 창 관리자를 요구하는 실행기(§3-5)                       |
| `pnpm --filter @vso/desktop check:dev:xvfb`(합친 뒤)                                              | 0     | 88초  | 15개 — 통과 14 · 건넘 1(DT-30a — 시험 도구가 `--password-store=basic`을 붙임)                                                                    |
| `pnpm --filter @vso/desktop check:packed:xvfb`(합친 뒤)                                           | 0     | 114초 | 묶기 release 6.2초 · test 4.3초 · DT-24 Fuses · 15개 — 통과 14 · 건넘 1(DT-30b — 이 기계는 basic_text)                                           |
| 같은 묶음 층 `ONLY=DT-5b,DT-30b,DT-8b REPEAT=10` · 격리 D-Bus + gnome-keyring(Secret Service)     | 0     | 343초 | 30번 모두 통과 · 10번 모두 저장소 `gnome_libsecret`                                                                                              |
| 개발 층 `ONLY=DT-5a,DT-30a,DT-8a REPEAT=10`                                                       | 0     | 376초 | 통과 20 · 건넘 10(DT-30a)                                                                                                                        |
| 위반 주입 — `main.js`의 `move` 처리를 끄고 `ONLY=DT-5a`                                           | 1     | 25초  | DT-6a 「작게 · 옮기기가 먹음」 자리 40,40 → 되돌린 뒤 위 되풀이 초록                                                                             |
| `pnpm --filter @vso/desktop make`(zip)                                                            | 1 → 0 | 20초  | 처음 1: MakerZIP이 바깥 `zip` 명령을 요구(없음) → 푼 zip을 PATH 앞에 두고 0 · zip 안 `VsoKiosk` · `chrome-sandbox` 실행 비트 남음                |
| `pnpm gate:fast`(gitleaks 없음)                                                                   | 1     | 105초 | typecheck · lint · format:check · check:readme 통과 → 루트 `node --test`의 가드 자체 시험 23건이 모두 종료 2(「gitleaks를 실행하지 못했습니다」) |
| `pnpm gate:fast`(CI와 같은 gitleaks 8.30.1을 PATH 앞에 · 개발 층 되풀이와 함께)                   | 0     | 223초 |                                                                                                                                                  |

## 3. 고친 것(원인 → 고침 → 위반 주입)

1. **전체 화면인데 창이 800×600 — X11 창 관리자**(DT-5). 원인은 Windows가 찾은 것과 같다. 만들 때 `resizable: false`면 창 관리자가 최소 = 최대 크기 힌트를 따라 전체 화면 요청을 들어주지 않는다. 처음에는 「전체 화면인데 작으면 잠금을 잠깐 풀었다 다시 잠그기」로 고쳤다. 합치면서 Windows 고침(만든 직후 같은 틱에 `setResizable(false)`)을 탐침으로 쟀더니 X11에서도 3번 모두 1920×1080으로 덮었다. 그래서 내 장치는 빼고 desktop-os 꼴을 따랐다(공통 코드 · 분기 없음)
2. **전체 화면 창이 옮겨짐 — Linux는 `movable`을 구현하지 않음**(DT-6). Electron 문서에 `isMovable()` · `isMinimizable()`은 `@platform darwin,win32`이고 「Linux에서는 늘 true」라고 적혀 있다. 그래서 단언 `!w.movable && !w.minimizable`이 Linux에서는 판정 근거가 되지 못했고, 동작 검사에서 `setPosition(40,40)`이 실제로 먹었다(자리 40,40 · 화면 밖으로 밀림). 작게 만들기는 막혔다(Windows의 `minimize` → `restore`와 Electron 키오스크).
   - 고침 ① 앱: `w.on("move")` — 전체 화면인데 창 자리가 화면 원점이 아니면 되돌린다(`policy.js` `fullScreenMoveBack` · 단위 4줄). 운영체제 이름이 아니라 결과로 가리므로, 옮기기가 원래 막힌 맥 · Windows에서는 아무 일도 하지 않는다(추정 — §10 맥 다시 잼)
   - 고침 ② 시험: 운영체제 표 선택 칸 `windowLockGetters`(Linux 거짓). 그 칸이 거짓이면 DT-6은 값 단언을 빼고 동작(작게 만들기 · 옮기기를 불러도 그대로)으로만 판정한다
   - 위반 주입: `move` 처리를 끄면 DT-6a가 빨강(§2) → 되돌리면 10번 초록
3. **DT-8의 자격 보관 사건 — 저장소가 없을 때**. DT-8은 `credential-saved`만 기다려서, 보안 저장소를 쓸 수 없는 곳(basic_text)에서는 15초 시간 초과로 끝났다. 렌더러가 죽은 뒤 이어지는 것은 메인 프로세스가 쥔 자격이므로 `credential-saved` · `credential-memory-only` 어느 쪽이든 받게 했다. 기록에 어느 쪽이었는지 적는다
4. **Fuses 읽기 — 앱 폴더를 주면 EISDIR**(DT-24). `@electron/fuses`는 맥 묶음 폴더 · 맥 실행 파일 경로만 Fuse 파일로 풀고, 그 밖의 경로는 그 파일 자체를 읽는다. Windows가 같은 고침(`exePath(app)`)을 먼저 넣어 desktop-os 꼴을 따랐다
5. **xvfb 실행기**(`test/xvfb.mjs` · `check:dev:xvfb` · `check:packed:xvfb`). Xvfb 1920×1080×24와 창 관리자를 스크립트 안에서 띄우고 끝(성공 · 실패 · 신호)에 닫는다. 창 관리자가 없으면 긴 시험에 들어가지 않고 종료 2로 멈춘다(§5-1). 디스플레이 번호는 잠금 파일이 없는 `:99`부터 정해 준다 — X 서버에 번호를 고르게 하면(`-displayfd`만) WSLg의 읽기 전용 소켓 폴더 때문에 번호마다 실패로 보고 끝까지 넘긴다(잼). 화면 있는 세션의 `WAYLAND_DISPLAY` · `XDG_SESSION_TYPE`은 물려주지 않는다
6. **보안 저장소 basic_text → 쓸 수 없음**(§6-1 · 사람이 정할 것 1). `credential.js` `available()`이 `isAsyncEncryptionAvailable()`에 더해 `safeStorage.getSelectedStorageBackend?.()`가 `basic_text`인지 본다. 함수가 있을 때만 보므로 이름이 아니라 기능으로 가린다(`src/`는 asar에 들어가 운영체제 표를 읽지 않음). 단위 3줄(basic_text → 메모리 · 다른 이름 · 함수 없음 → 씀 · 던지면 쓸 수 없음)
7. **건넘**(`run.mjs`). 이 환경에서 잴 수 없는 사례는 `skip: true`를 단 오류로 까닭과 대신 잰 것을 알린다. 실패도 통과도 아니다(종료 코드에 넣지 않음 · 끝에 「건넘」 목록). DT-30-32가 basic_text일 때 「대신 잰 것」은 실제 물러섬이다: 메모리에만 · 암호문 파일 없음 · 렌더러 저장소 0 · 떠 있는 동안과 닫은 뒤 앱 데이터 폴더에 원문 0(잠겨 읽지 못한 파일 0) · 다시 띄우면 K-1
8. **asar 무결성 — Linux는 검사하지 않음**(DT-24). 운영체제 표 선택 칸 `asarIntegrity`(Linux 거짓). Fuse는 켜 둔 채로 두고, 「한 바이트 바꿈 → 뜨지 않음」 대신 「뜸」을 재어 기록한다. Electron이 Linux 검사를 더하면 그 줄이 빨강이 되어 칸을 고치라고 알린다(§6-2)

## 4. 채운 칸의 근거 — `platform.mjs` `PLATFORMS.linux`

| 칸                  | 값                                                                                          | 근거(잰 것)                                                                                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bundle`            | `VsoKiosk-linux-<arch>`(Forge 출력 폴더 자체)                                               | `dist-pack/<갈래>/VsoKiosk-linux-x64/` 안에 실행 파일 · `resources/` · 라이브러리가 함께 있음                                                                                                                                                                           |
| `exe`               | `<앱>/VsoKiosk`(확장자 없음)                                                                | Packager의 executableName ‖ name — 묶은 폴더에 `VsoKiosk` 하나                                                                                                                                                                                                          |
| `asar`              | `<앱>/resources/app.asar`                                                                   | 묶은 폴더에 있음(37-41KB)                                                                                                                                                                                                                                               |
| `afterPackage`      | 할 일 없음                                                                                  | Fuse는 실행 파일 안에 있고 서명이 없어 다시 서명할 것이 없다 · `fuses read` 값이 승인 값 그대로                                                                                                                                                                         |
| `checkSigned`       | 빈 목록                                                                                     | 서명하지 않음(플랜 「서명 · 공증 없음」)                                                                                                                                                                                                                                |
| `open`              | `setsid -f <실행 파일>` · 출력은 묶음 옆 `open.log`                                         | 4ms에 status 0으로 돌아옴 · 앱 프로세스 7개가 실행기와 떨어져 돎(맥 `open -n`과 같은 꼴 — `desktop:kiosk`가 연 뒤 끝 알림)                                                                                                                                              |
| `forceQuit`         | 다른 터미널(또는 SSH)에서 `pkill -o -x VsoKiosk` · 듣지 않으면 `pkill -KILL -o -x VsoKiosk` | 둘 다 약 240ms에 앱 전체가 끝남(남은 것 0). `-o`(가장 먼저 뜬 메인 하나)를 붙인다 — `pkill -x`만 쓰면 같은 이름의 자식 7개(zygote · 렌더러)에도 신호가 가서 커널 기록에 자식의 CHECK(int3) 흔적이 남았다(`-o`는 0건). SIGTERM · SIGINT · SIGHUP 모두 0.3-0.6초에 종료 0 |
| `secureStore`       | Secret Service(libsecret) · basic_text면 쓸 수 없음 → 메모리에만                            | §6-1                                                                                                                                                                                                                                                                    |
| `asarIntegrity`     | 거짓(새 선택 칸)                                                                            | Electron 공식 문서 asar-integrity: 지원 「macOS(16+) · Windows(30+)」 — Linux는 목록에 없음 · 바꾼 app.asar로 뜸(잼)                                                                                                                                                    |
| `windowLockGetters` | 거짓(새 선택 칸)                                                                            | Electron 타입 정의 `isMovable()` · `isMinimizable()`: 「On Linux always returns true」 · `@platform darwin,win32`                                                                                                                                                       |

- 새 선택 칸 둘은 Windows가 더한 칸과 겹치지 않는다(Windows는 칸을 더하지 않음). 없으면 참으로 보므로 darwin · win32 칸은 손대지 않았다

## 5. 알게 된 것

1. **창 관리자 없는 Xvfb는 전체 화면을 들어주지 않는다.** `_NET_WM_STATE_FULLSCREEN`은 창 관리자가 처리하는 요청이다. 그래서 `isFullScreen()`은 참인데 창은 처음 크기(800×600)로 남는다. `xvfb-run -a pnpm check:desktop`처럼 창 관리자 없이 돌리면 DT-5가 거짓 빨강이다. Alt+F4 같은 운영체제 창 닫기 키도 창 관리자 몫이라, 창 관리자가 없으면 DT-7의 실제 키를 잴 수 없다
2. **WSLg에서 Electron 45는 X11(XWayland)로 뜬다.** `XDG_SESSION_TYPE`이 없고 `DISPLAY=:0`이 있기 때문이다(`ozone-platform` 값 x11). `XDG_SESSION_TYPE=wayland`를 주면 wayland로 뜬다. `DISPLAY`를 지우면 「Missing X server or $DISPLAY」로 끝난다
3. **실제 X 키 입력(xdotool — 창 관리자를 거침)으로 막을 단축키를 쟀다.** 묶은 배포판 · Xvfb + openbox에서 Ctrl+W · Ctrl+Q · Ctrl+M · Ctrl+H · F11 · Ctrl+Shift+I · Ctrl+R은 아무 일도 없었다. Alt+F4는 창 관리자의 닫기 요청으로 들어와 `blocked-close`로 막혔다. 매번 창 1개 · 1920×1080 · 자리 0,0 그대로였다
4. **메뉴 막대는 보이지 않는다.** 위 키를 누를 때마다 화면 캡처(xwd)의 윗줄 0-39픽셀을 셌다. Alt(Linux에서 숨긴 메뉴를 보이는 키)를 누른 뒤에도 안내 쪽 배경색 `#ecfdff`뿐이었다. 탐침의 `isMenuBarVisible()`도 거짓
5. **샌드박스(묶은 앱을 `--no-sandbox` 없이 직접 실행).** 렌더러는 새 사용자 · PID 네임스페이스 안에서 seccomp 필터(2) · NoNewPrivs 1로 돌았다. zygote도 새 네임스페이스에 있었다. `chrome-sandbox`는 SUID가 아니며(일반 실행 비트), 쓰이지 않았다 — 비특권 사용자 네임스페이스가 열려 있기 때문이다(`unshare --user` 됨 · `user.max_user_namespaces` 31736). **이 WSL 커널에는 AppArmor 파일 시스템과 `kernel.apparmor_restrict_unprivileged_userns` sysctl이 없다.** 그래서 Ubuntu 23.10+ 데스크톱의 사용자 네임스페이스 제한에서 어떻게 되는지는 잴 수 없었다(확인 필요 — §9-4). sysctl을 바꾸거나 앱에 `--no-sandbox`를 넣지 않았다
6. **Playwright Electron 로더는 개발 층에 `--password-store=basic`도 붙인다**(맥의 `--use-mock-keychain`과 짝 · `playwright-core` `server/electron/loader.js`). 그래서 Linux 개발 층은 저장소가 늘 basic_text이고, 실제 저장소는 묶음 층에서만 잰다(검증 기록 12 §15와 같은 구조)
7. **Linux 묶기(make)는 바깥 `zip` 명령이 있어야 한다**(MakerZIP `requiredExternalBinaries`). 묶기(package)와 시험에는 필요 없다
8. **가드는 gitleaks가 없으면 종료 2**(환경 실패). 그래서 가드를 부르는 가드 자체 시험 23건이 모두 같은 원인으로 떨어진다. 코드 결함이 아니다 — CI와 같은 판을 PATH 앞에 두면 gate:fast가 0
9. **보안 저장소 자동 선택**(Electron 45 · 격리 D-Bus에 gnome-keyring을 띄워 잼): `XDG_CURRENT_DESKTOP`이 GNOME · XFCE면 `gnome_libsecret`, KDE면 kwalletd를 찾다가 D-Bus 오류를 낸다(kwallet 없음), 데스크톱 환경이 없으면 키링이 있어도 `basic_text`다. `--password-store=gnome-libsecret`을 주면 키링이 있을 때 gnome_libsecret. 모든 경우에 `isAsyncEncryptionAvailable()`은 참이고 동기 `isEncryptionAvailable()`은 거짓이었다
10. **알려진 것 — 첫 전체 실행이 결과 없이 끊김(추정 — 메모리).** 06:42에 시작한 개발 층 전체 실행이 결과를 찍기 전에 끊겼다(도구 종료 137). 흔적은 이렇다.
    - journald: 06:44에 「kernel OOM killer killed some processes」(사용자 단위) · 06:44-07:34에 페이지 할당 실패 · 07:22 무렵 익명 메모리 약 7.3GB · 스왑 남은 것 0 · VS Code 서버와 이 Claude 프로세스가 08:26-08:27에 새로 뜸
    - 그 시간대에 `app-org.chromium.Chromium` 묶음 하나가 06:35-07:34에 CPU 31분을 썼다(최대 414MB). 이 세션이 띄운 Electron은 개발 · 묶음 층 모두 `app-vsokiosk-*` 묶음으로 잡히고, 06:35에 이 세션은 앱을 띄우지 않았다 → 이 세션의 것이 아닐 가능성이 크다
    - Windows 결과 파일 §2도 「06:50 무렵 세션이 멈췄다」고 적었다(같은 스팀덱에서 동시에 돎)
    - 커널의 OOM 상세 줄은 journald가 놓쳐(「Missed 582 kernel messages」) 무엇이 7GB를 썼는지는 볼 수 없었다
    - 이 세션 쪽에서 확인한 것: 메인만 SIGKILL해도 자식이 남지 않는다(렌더러를 끝없는 고리에 넣은 탐침 — 남은 것 0) · 시험 도구 `close()`는 10초 뒤 SIGKILL로 끝난다 · 같은 코드로 다시 돌린 전체 실행 넷과 되풀이 둘은 모두 끝까지 돌았고, 실행 앞뒤 `free -m`의 쓰는 중은 1.7-2.7GB였다
    - 그 뒤로는 긴 단계를 하나씩 돌렸다(사용자 지시). 마지막 한 번만 개발 층 되풀이와 gate:fast를 함께 돌렸다(사용자 「병렬로 돌려도 될 것 같다」)

## 6. 보안 저장소 · asar 무결성

1. **보안 저장소.** 짧은 탐침으로 먼저 쟀다(WSLg 화면 · Xvfb 같음): `getSelectedStorageBackend()` = `basic_text` · `isAsyncEncryptionAvailable()` = 참 · 암호문 머리 `v10` · 풀기 됨. basic_text는 Chromium 소스에 박힌 키로 암호화한 것이라 보호가 아니다. 그래서 권고대로 「쓸 수 없음」으로 보고 메모리에만 둔다(DT-33 길 · §3-6). 실제 Secret Service가 있는 곳(격리 D-Bus + gnome-keyring · `XDG_CURRENT_DESKTOP=GNOME`)에서는 묶은 앱이 `gnome_libsecret`을 골라 DT-30b · 31b · 32b가 10번 모두 통과했다
2. **asar 무결성.** Electron 공식 문서(asar-integrity · fuses)는 macOS(16+) · Windows(30+)만 적었다. Linux에서는 `EnableEmbeddedAsarIntegrityValidation`이 켜져 있어도 app.asar 한 바이트를 바꾼 묶음이 떴다(잼). 나머지 Fuse 실행 확인 셋(RUN_AS_NODE → 앱으로 뜸 · NODE_OPTIONS `--require` 먹지 않음 · `--inspect` 검사기 없음)은 통과했다. Linux에서 app.asar를 바꾸지 못하게 막는 것은 설치 폴더의 쓰기 권한뿐이다(§8-2)

## 7. DT 줄마다 — Linux

| 줄                                         | 결과                                                                                                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DT-1 · DT-2                                | 통과(a · b) — 시험 출처 `https://kiosk.vso.test`                                                                                                                                                |
| DT-3                                       | 문서 — 맥 몫(README에 Linux 「확인함 — WSL2 Ubuntu 26.04 · Xvfb + openbox」 범위)                                                                                                               |
| DT-4a · 4b · DT-27                         | 통과 — 1280×800 흐름 · 60초 · 1920×1080 층 입구 · Tab 12 · Shift+Tab 3 · Esc                                                                                                                    |
| DT-5a · 5b                                 | 통과(창 관리자가 있을 때 · 10번) — 없으면 빨강(§5-1)                                                                                                                                            |
| DT-6a · 6b                                 | 통과(10번) — 값 단언 대신 동작으로(§3-2) · 메뉴 막대 · Dock 꼴은 §5-4(사람 눈 DT-40은 §9)                                                                                                       |
| DT-7a · 7b                                 | 통과 — 메뉴 막을 역할 0 · close 막음 · window.close → 다시 만듦. 실제 X 키 7종 먹지 않음 · Alt+F4 막힘(§5-3). 사람이 실제 키보드로 누르는 몫은 §9                                               |
| DT-8a · 8b                                 | 통과(10번) — 죽음 → 0ms · 이어 죽음 → 약 1초 · 멈춤 → 약 10초 뒤 다시 띄움 · 자격은 a 메모리 · b 보안 저장소(키링 있을 때)                                                                      |
| DT-9                                       | 해 보지 않음 — Linux 쪽 장치(systemd 사용자 서비스 `Restart=`)는 사람 몫(§9-5)                                                                                                                  |
| DT-10a · 10b · DT-11a · 11b · DT-23a · 23b | 통과                                                                                                                                                                                            |
| DT-12                                      | 잼 — `pkill -o -x VsoKiosk`(SIGTERM) · `pkill -KILL -o -x VsoKiosk` 모두 끝남(§4 forceQuit) · 키오스크는 운영체제 강제 종료를 막지 못한다. 실제 데스크톱의 다른 길(가상 콘솔 전환 등)은 사람 몫 |
| DT-13                                      | 해 보지 않음 — 사람 몫(§9-5)                                                                                                                                                                    |
| DT-14-DT-22 · DT-20 · DT-21                | 통과(a · b) — 보안 기본값 · 허용 출처 · 새 창 · preload · IPC · CSP · 권한 거절                                                                                                                 |
| DT-24                                      | 통과 — Fuse 값 승인 그대로 · 시험 갈래는 `nodeCliInspect` 하나만 다름 · 실행 확인 셋 통과 · asar 무결성은 Linux 미지원으로 「뜸」을 기록(§6-2)                                                  |
| DT-25 · DT-26                              | 게이트 · 문서 — 바뀐 것 없음(린트 통과 · Electron 45.8.2)                                                                                                                                       |
| DT-28                                      | a · b 차이: DT-30-32 — a는 늘 건넘(시험 도구가 basic 저장소를 붙임) · b는 Secret Service가 있으면 통과 · 없으면 건넘(실제 물러섬은 잼). DT-6 — Linux는 두 층 모두 값 단언 없이 동작으로         |
| DT-29                                      | Linux 자리: `check:dev:xvfb` · `check:packed:xvfb`(창 관리자 필요) — 게이트에 넣을지는 사람이 정할 것 3                                                                                         |
| DT-30a-32a                                 | 건넘(위 DT-28) — 대신 잰 물러섬 통과                                                                                                                                                            |
| DT-30b-32b                                 | 통과(Secret Service · 10번) · 이 기계 그대로는 건넘                                                                                                                                             |
| DT-33                                      | 통과(주입)                                                                                                                                                                                      |
| DT-34                                      | 문서 — 맥 몫: Linux는 basic_text면 메모리에만 · Secret Service의 접근 제어는 실행 파일 해시가 아니라 사용자 세션 단위(같은 사용자의 다른 앱이 풀 수 있음 — 추정, 재지 않음)                     |
| DT-35 · DT-36 · DT-37 · DT-39 · DT-40      | 사람 몫 — §9                                                                                                                                                                                    |
| DT-38 · DT-41 · DT-42                      | 문서 — 맥이 합칠 때                                                                                                                                                                             |

## 8. 사람이 정할 것(권고 · 다르면 다시 할 범위)

> 정해짐(2026-12-24 · 사용자 「1은 권고」): 아래 다섯 모두 권고대로. 지금 구현이 그대로 결정이다 — 맥이 결정 기록으로 옮긴다

1. **basic_text를 「보안 저장소를 쓸 수 없음」으로 볼지** — 권고: 그렇게 본다(구현함). 다르면(basic_text도 저장): `credential.js` `available()`의 `BASIC_TEXT` 줄 · 단위 3줄 · `cases-life.mjs` basic_text 가지를 뺀다. 그러면 DT-30-32가 Linux 두 층에서 「통과」로 바뀌지만, 암호문은 누구나 풀 수 있는 키로 디스크에 남는다
2. **Linux asar 무결성 빈틈** — 권고: 앱 · 묶기는 그대로 두고, README에 「Linux에서는 설치 폴더를 일반 사용자가 쓸 수 없는 곳에 둔다(예: root 소유 폴더)」를 적는다. 다르면(Linux 묶음을 내지 않음): `ZIP_PLATFORMS` · README 범위만 바꾸면 된다
3. **Linux 시험의 자리** — 권고: 루트 `check:desktop` · `check:desktop:packed`는 그대로 두고(맥), Linux는 `pnpm --filter @vso/desktop check:dev:xvfb` · `check:packed:xvfb`. CI에 Linux 데스크톱 작업을 더하려면 `sudo apt-get install -y xvfb openbox zip`(make까지)이 필요하다. 다르면: 루트에 Linux 이름의 스크립트를 더하거나 gate.yml에 작업을 더한다(이 브랜치는 루트 package.json · 워크플로를 고치지 않음)
4. **`fullScreenMoveBack`을 모든 운영체제에 그대로** — 권고: 그대로(분기 없음). 옮기기가 원래 막힌 맥 · Windows에서는 `move` 사건 뒤 자리가 원점이라 아무 일도 하지 않는다(추정 → §10). 다르면: 운영체제 표 선택 칸으로 Linux만
5. **「건넘」을 종료 코드에 넣지 않기** — 권고: 그대로(실패도 통과도 아님 · 까닭과 대신 잰 것을 출력). 다르면(건넘 = 실패): `run.mjs` 한 줄 — 그러면 Linux 개발 층은 늘 빨강이다(시험 도구가 basic 저장소를 붙이므로)

## 9. 사람 확인(Linux — 사람이 실제 화면 · 키보드로)

> 하지 않음(2026-12-24 · 사용자 「2는 안해도 될거같고」): 아래 여섯은 사람 확인 없이 둔다. 판정 표 · README에 옮길 때는 「Linux — 사람 확인 안 함(사용자 결정)」으로 적고, 잰 범위는 §5 · §7의 Xvfb + openbox 결과까지다

1. DT-7b — 실제 Linux 데스크톱(GNOME 등)에서 묶은 앱을 열고 Ctrl+W · Ctrl+Q · Alt+F4 · F11 · Super를 눌러 창이 닫히거나 빠지지 않는지
2. DT-6 · DT-40 — 실제 데스크톱에서 상단 막대 · 독 · 알림이 키오스크 창 위에 보이는지(Xvfb + openbox에는 패널이 없어 잴 수 없음)
3. WSLg 화면에서 키오스크 창 — 이번에는 같은 스팀덱 화면에서 Windows 세션이 돌아 Xvfb로만 띄웠다. WSLg(Weston)에서 전체 화면 · 메뉴 막대 · Alt+Tab을 보는 것은 남았다
4. 샌드박스 — Ubuntu 23.10+ 데스크톱(`kernel.apparmor_restrict_unprivileged_userns=1`)에서 묶은 앱을 플래그 없이 열어 뜨는지 · 「SUID sandbox helper」 오류가 나는지(이 WSL에는 AppArmor가 없음 — §5-5). 막히면 「AppArmor 프로필이 필요」로 README에(sysctl을 바꾸지 않음)
5. DT-9 · DT-13 — systemd 사용자 서비스(`Restart=on-failure`)로 다시 띄우기 · 로그인 자동 실행(`~/.config/autostart`)을 해 보고 본 그대로
6. DT-36 — Linux zip을 다른 사용자로 받아 풀고 실행(실행 비트 남음은 잼 — §2)

## 10. 맥이 할 일

> 맥이 함(2026-12-24 · D-089): 합쳐 다시 잼(맥 단위 106 · 개발 15/15 · 묶음 15/15 · 건넘 0) · 결정 기록 · 협업 요청(C-91-C-93) · 판정 표 12 · 검증 기록 §21 · README 운영체제 표로 옮김

1. 맥에서 `check:desktop` · `check:desktop:packed` 다시 — 바뀐 공통 코드 셋: `main.js` `move` 되돌리기 · `credential.js` basic_text 검사(맥 · Windows에는 `getSelectedStorageBackend`가 없을 것으로 추정 — `@platform linux` · 없으면 「씀」 · DT-30a · 30b가 건넘이 아니라 통과하면 확인) · `run.mjs` 건넘(맥에서는 0이어야 함)
2. Windows에서도 같은 셋을 다시 잴지 — 권고: 다음 Windows 확인 때 함께(`getSelectedStorageBackend`가 없으면 달라질 것 없음 · 추정)
3. 결정 기록 · 협업 요청 · 판정 표(DT-3 · DT-24 · DT-28 · DT-29 Linux 줄) · README(Linux 범위 · 강제 종료 · 설치 폴더 쓰기 권한)로 옮기기
4. 커밋 · push — 처음에는 가드 금지어 목록 파일이 스팀덱 WSL에 없어 막혔다(가드 종료 2 · 우회하지 않음). 사람이 목록을 옮긴 뒤 커밋했다. 이 기계의 커밋 훅은 gitleaks가 PATH에 있어야 돈다(CI와 같은 8.30.1 · 깔리지 않은 기계면 사람이 깖)

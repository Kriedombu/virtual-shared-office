# apps/mobile — 모바일 앱(Expo SDK 58)

- 역할: 모바일 앱. React Native · React 판은 Expo SDK 58이 고른 것(`npx expo install`로 올린다 — D-009). Metro 설정 파일 없이 workspace 패키지를 가져다 쓴다. 판정 표 `docs/judgement/15-mobile.md`(MB-1-MB-67) · `20-모바일-이상-알림.md`(NT-1-NT-28 — M-4) · 결정 D-051 · D-052 · D-061
  - 화면: M-0 데모 로그인 · 아래 탭 셋 — M-1 기기 제어 · M-2 이상 알림 · M-3 회의실 예약과 QR 입장권 · M-4 운영체제 알림(앱이 내는 로컬 알림 — 서버 푸시 아님)
- 가져다 써도 되는 것: packages/core · realtime(`react-native` 조건 → `./native`) · tokens · api의 `.` 진입점만(개발 의존: packages/config)
- 가져다 쓰면 안 되는 것: api `./hooks`(React 판이 다르다 — 훅은 이 폴더 안에서 만든다) · packages/ui · kriedombu-ui
- 건드리면 안 되는 곳: 다른 apps/\* · packages/\*
- 색 · 크기 숫자를 코드에 바로 쓰지 않는다 — 값은 packages/tokens에서만(`theme.ts`). 화면 문구는 `src/messages.ts`에 합니다체로. 린트가 막는다(`@vso/config/eslint-parts` `mobileParts()` · 이 앱의 `eslint.config.mjs`가 둘 더 — 어댑터는 확장자 없이 `./adapter` · SVG의 CSS 읽기 금지)
- 서버 주소는 환경 값 `EXPO_PUBLIC_SERVER_URL` 하나(`config.ts` — 없으면 「서버 주소가 없습니다」 · 조용히 로컬로 가지 않음)

## 부품 — kriedombu-ui 짝(D-052)

- React Native라 kriedombu-ui 부품을 쓸 수 없어 `src/ui/parts.tsx`에 짝을 만든다. 짝의 크기 · 여백 · 모서리 · 글자 크기는 **재서** 맞춘다(토큰 역할로 짐작하지 않음 — 짐작한 「같음」 여섯이 틀렸다)
  - Btn ↔ Button(compact) · Chip ↔ StatusTabs 칩 · Card ↔ Panel · Notice ↔ Alert · Badge ↔ StatusBadge · StateBox ↔ EmptyState · ErrorState · 알림 줄 ↔ List variant="card" 줄 · Sheet ↔ BottomSheet · 아래 탭 ↔ BottomNav(v0.13.0 웹 부품 — K-19 · 탭 칸 56 · 여백 0/4 · 가운데 · 막대 높이에 위 선 두께를 더함 · D-072 · 고른 탭은 아이콘 뒤 nav-active 알약 · 누름 물결은 탭 칸 안 — `PlatformPressable` borderless 끔 · D-068) · 전원은 RN `Switch`(kriedombu-ui Switch 짝 — 켜짐은 보고한 상태 · 접근 이름은 기기 이름 · D-068)
  - 짝을 바꾸면 `pnpm capture:mobile-pairs`(웹 개발 전용 쪽 `apps/web/src/design/pairs/`를 재서 `CAPTURE_DIR`의 모바일 값과 견줌)로 다시 잰다
- 쓰임 구분: 화면 전체의 빈 · 오류는 `StateBox`(점선 상자 · 다시 시도 단추는 `action`) · 화면 위 한 줄 알림(세대 바뀜 · 전체 상태 실패 · 명령 진행)은 `Notice`(단추는 `action` 안에)
- 시트 안 칩 줄은 `ChipRow inSheet`(시트 여백 dlg만 — 줄 여백 gut를 두 번 넣지 않음 · check:mobile-web 「가로 줄 여백」)
- 접근성 상태는 `aria-*`로(`accessibilityState` 금지 — react-native-web이 DOM에 옮기지 않음 · 린트가 막음 · D-053). 칩(하나 고르기)은 `radio` + `aria-checked` · 칩 줄은 `radiogroup`
- 바꾸는 요청을 보내는 단추는 `model/once.ts` `once`로 감싼다(다시 그리기 전의 빠른 두 번 누름도 요청 하나 — MB-19 · MB-44)
- 굵기는 글꼴 파일 이름으로 고른다(`theme.ts` — Android에서 사용자 글꼴 + fontWeight가 듣지 않음). 칩은 보이는 높이 24 · `hitSlop`으로 누르는 자리 40

## 파일

| 파일                                                              | 역할                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `App.tsx`                                                         | 뿌리 — 글꼴 · 서버 상태 · 세션 → 로그인 또는 아래 탭 셋. 로그아웃 · 만료 · 세대 바뀜이면 연결을 닫고 캐시를 비움(세션 저장소의 `beforeSignOut`로 로그아웃 길에서 동기로 — 그린 뒤 effect로 비우면 로그인 화면이 시작한 데모 계정 질의까지 지워 Skeleton에 멈춤 · D-068)                                                                                                           |
| `app.config.ts`                                                   | 앱 설정 — 색은 tokens 라이트 묶음에서(MB-13) · EAS 주인 · 프로젝트 ID · 업데이트 주소 · 런타임 `sdkVersion`(exposdk — Expo Go가 엶 · 판정 표 16 · 값은 루트 `scripts/deploy/targets.mjs` `EAS`와 같게 — `eas.test.mjs`)                                                                                                                                                           |
| `src/config.ts` · `session.ts` · `context.tsx` · `nav.ts`         | 서버 주소 · 세션(토큰은 메모리만 — MB-20) · 로그인 뒤 함께 쓰는 것 · 아래 탭 이름                                                                                                                                                                                                                                                                                                 |
| `src/query.ts`                                                    | 서버 상태 훅(TanStack Query · api `.` · 키는 api `queryKeys`)                                                                                                                                                                                                                                                                                                                     |
| `src/live.ts`                                                     | 실시간 연결 — 세션 하나에 하나 · 인증 거절이면 로그인으로 · 받은 값 → 이상 알림(core `AlertBook`) · 시계 · 클라이언트 주입(시험 — `live-client.test.ts`)                                                                                                                                                                                                                          |
| `src/adapter.ts` · `adapter.native.ts` · `adapter-types.ts`       | 실시간 어댑터 — 웹 내보내기(브라우저 숨긴 탭 규칙) · ios · android(AppState — 뒤로 30초면 놓음). 가져올 때 확장자를 쓰지 않는다                                                                                                                                                                                                                                                   |
| `src/notify-os.ts` · `notify-os.native.ts` · `notify-os-types.ts` | 알림(M-4) — 웹은 아무것도 하지 않음 · ios · android는 `expo-notifications`(채널 먼저 → 권한 · 앞에 있을 때 배너 · 누름 · 꺼진 앱을 알림으로 엶 · 거절 · 던짐을 밖으로 내지 않음 — 채널을 못 만들면(Expo Go Android — expo/expo#53907) 권한 「unavailable」 · D-068). 확장자 없이 `./notify-os`로 가져온다 · 알림 패키지는 `notify-os.native.ts`에서만 · 푸시 토큰 함수 금지(린트) |
| `src/model/*.ts`                                                  | 화면 없는 계산 — 로그인 상태 · 연결 줄 · 기기 제어 · 알림 · 운영체제 알림 고르기(`notify.ts` — 열쇠마다 한 번 · 60초 · 묶음 · 백그라운드에서 돌아옴 · 로컬) · 예약 · 글 꼴 · 한 번만 보내기(같은 입력 같은 결과 · 시험 옆에)                                                                                                                                                      |
| `src/screens/*.tsx`                                               | M-0 Login · M-1 Control · M-2 Alerts · M-3 Rooms                                                                                                                                                                                                                                                                                                                                  |
| `src/ui/parts.tsx` · `icons.tsx` · `top.tsx`                      | 짝 부품 · 아이콘(탭 · 상태 · 닫기) · 탭 화면 위 줄(연결 줄은 라이브 영역 아님 — MB-29)                                                                                                                                                                                                                                                                                            |
| `src/theme.ts`                                                    | 화면 값 — 모두 tokens에서(compact · 모서리 base · 라이트 고정) · 부품 고정 값 `SHEET_FIXED`(닫기 `c-h-sm` · 손잡이 `fixed.sheet-handle-*` 토큰 — K-20 v0.13.0 · D-072)                                                                                                                                                                                                            |
| `src/messages.ts`                                                 | 화면 문구 한 파일                                                                                                                                                                                                                                                                                                                                                                 |
| `src/testing/office.ts`                                           | 시험 견본                                                                                                                                                                                                                                                                                                                                                                         |

## 확인

- 단위: Vitest(`src/**/*.test.ts`)
- 통합: `apps/simulator/test/realtime-native.test.ts`(realtime `./native`를 실제 서버에 — 명령 반영 · 뒤로 30초 · 돌아오면 1단계부터)
- 게이트: `expo export`(ios · android · web — 출력 `dist-*`) 뒤 번들 한 벌 검사 · 경계 검사(Node 전용 API 훑기 포함) · `check:mobile-web`(웹 내보내기를 실제 simulator에 붙여 화면 21 — 상태 화면은 가짜 응답 · MQTT 끊음 · 시험 약속으로 · 360폭 가로 넘침 0 · 누르는 자리 24px+ · 가로 줄 여백 gut · 값 자리 라이브 영역 밖 · axe · 탭 선택 · 알림 누름 · 두 번 눌러도 요청 하나. `CAPTURE_DIR`을 주면 그림과 `shots.json`을 남김)
- EAS(판정 표 16 길 2-4): `eas.json` 빌드 프로필 `apk-preview` · `ios-simulator` · `expo-updates`(채널 `preview`로 업데이트를 받음 — `eas update`가 깖) · 올리기는 루트 `pnpm eas:update` · `pnpm eas:build <프로필>`
- 사람: `pnpm mobile:phone`(공개 서버 주소로 Expo 개발 서버 — 휴대폰 Expo Go로 QR) · 점검표 `docs/judgement/15-mobile-실기기-점검표.md`

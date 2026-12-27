// 앱 설정 — 색은 packages/tokens 라이트 묶음에서 읽는다(판정 표 15 MB-13 · 정할 것 7 — 앱 설정 파일에도 색 값을 쓰지 않음)
import type { ExpoConfig } from "expo/config"
import { color } from "@vso/tokens"

import { messages } from "./src/messages.ts"

const config: ExpoConfig = {
  // 기기 홈 화면 · 웹 탭에 보이는 앱 이름(D-065 — 글은 src/messages.ts) — slug · 식별자 · scheme은 그대로
  name: messages.appName,
  slug: "virtual-shared-office",
  // EAS 프로젝트 주인(판정 표 16 MS-5 · 사람이 정할 것 1 — 개인 계정 · 팀 계정이 아님)
  owner: "kriedombu",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  // 라이트 고정(정할 것 9 — 모드 단추를 두지 않음)
  userInterfaceStyle: "light",
  // 앱 식별자(EAS 빌드가 요구 — 판정 표 16 MS-23 · MS-29) — 값은 scripts/deploy/targets.mjs EAS.appId와 같게
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.kriedombu.virtualsharedoffice",
  },
  android: {
    package: "com.kriedombu.virtualsharedoffice",
    adaptiveIcon: {
      backgroundColor: color.light.background,
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  // 웹 내보내기의 <html lang> — 기본 en이면 스크린 리더가 한국어 문구를 영어 규칙으로 읽는다(WCAG 3.1.1 · check:mobile-web이 봄)
  web: { favicon: "./assets/favicon.png", lang: "ko" },
  // 알림(M-4 · 판정 표 20): 앱이 내는 로컬 알림만 — iOS 원격 알림 자격(aps-environment)을 넣지 않음(NT-8).
  // 설정 플러그인은 새 빌드에서만 듣는다(Expo Go는 알림 모듈을 이미 가짐) — 옛 설치 파일에 업데이트를 보내기 전에 다시 빌드한다(D-061 · 네이티브 지문으로 막음 D-115)
  plugins: [
    "expo-font",
    ["expo-notifications", { enableRemoteNotifications: false }],
    // Android 공용 OkHttpClient에 HTTP/2 ping — 망이 돌아온 뒤 죽은 연결을 다시 쓰지 않게(D-121 · 네이티브라 빌드 프로필 둘 다 다시 빌드)
    "./plugins/okhttp-ping.js",
  ],
  // EAS(판정 표 16 MS-5 · MS-14) — 값은 scripts/deploy/targets.mjs EAS와 같아야 한다(eas.test.mjs가 견줌 · 앱은 scripts를 가져다 쓰지 않음)
  // runtimeVersion은 SDK 판 정책(exposdk:58.0.0) — 스토어 Expo Go가 여는 런타임과 같은 꼴(길 2 · MS-15 — 실제로 열리는지는 기기로 확인)
  runtimeVersion: { policy: "sdkVersion" },
  updates: { url: "https://u.expo.dev/913f285d-dd24-40bb-bbd7-94067986ec90" },
  extra: { eas: { projectId: "913f285d-dd24-40bb-bbd7-94067986ec90" } },
}

export default config

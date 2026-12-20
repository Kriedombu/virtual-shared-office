// 앱 설정 — 색은 packages/tokens 라이트 묶음에서 읽는다(판정 표 15 MB-13 · 정할 것 7 — 앱 설정 파일에도 색 값을 쓰지 않음)
import type { ExpoConfig } from "expo/config"
import { color } from "@vso/tokens"

const config: ExpoConfig = {
  name: "virtual-shared-office",
  slug: "virtual-shared-office",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  // 라이트 고정(정할 것 9 — 모드 단추를 두지 않음)
  userInterfaceStyle: "light",
  ios: { supportsTablet: true },
  android: {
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
  plugins: ["expo-font"],
}

export default config

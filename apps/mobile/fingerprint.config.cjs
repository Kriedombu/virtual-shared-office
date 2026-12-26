// 네이티브 지문(@expo/fingerprint) 설정 — scripts/deploy/eas-fingerprint.mjs가 「업데이트가 깔린 빌드의 네이티브와 맞는가」를 보는 데 쓴다(D-115)
// 앱 설정(app.config.ts)이 불러 쓰는 JS(화면 문구 · 공용 패키지)는 설정 값(expoConfig 내용)으로 이미 지문에 들어가므로 파일 자체는 뺀다
// — 빼지 않으면 JS만 바꿔도 「다시 빌드」로 오탐한다. package.json 스크립트도 네이티브가 아니다
/** @type {import("@expo/fingerprint").Config} */
module.exports = {
  sourceSkips: ["PackageJsonScriptsAll"],
  ignorePaths: ["src/**", "../../packages/**"],
}

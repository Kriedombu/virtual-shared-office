// 서버 주소 — 환경 값 하나(정할 것 2 — Expo가 번들에 넣는 접두 EXPO_PUBLIC_ · 웹 VITE_SERVER_URL과 같은 뜻)
// 없으면 null — 화면이 「서버 주소가 없습니다」를 보이고 조용히 로컬로 가지 않는다
const configured = process.env.EXPO_PUBLIC_SERVER_URL?.replace(/\/+$/, "")

export const httpUrl: string | null =
  configured === undefined || configured === "" ? null : configured
export const wsUrl: string | null =
  httpUrl === null ? null : `${httpUrl.replace(/^http/, "ws")}/mqtt`

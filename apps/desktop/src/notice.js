// 안내 쪽 — 처음 띄울 때 키오스크 문서를 받지 못함 · CSP 머리글이 없음 · 주소가 정해지지 않음(판정 표 12 DT-11a · DT-19a · 정할 것 7번)
// 새 화면이 아니다(화면 정리 1절 53행 — desktop은 새 화면이 없음): K-1 「서버에 닿지 않음」 상태의 데스크톱 판으로, K-1 꼴(맨 위 줄 → 가운데 패널 →
// 패널 위 경고 얼럿)을 근사한다. desktop은 workspace 패키지 · kriedombu-ui를 가져오지 않으므로(apps/desktop CLAUDE.md) 정적 HTML · CSS로 옮긴다.
// 앱 안 사용자 프로토콜로 낸다(file:// 아님 — 체크리스트 18) · 같은 보안 기본값 창 · 응답마다 CSP(스크립트 · 스타일은 이 출처의 파일만)
// 남은 초는 이 출처의 작은 스크립트가 다시 열 때(deadline)에서 센다 — 실제로 다시 여는 것은 메인 프로세스(main.js)
import { messages } from "./messages.js"

/** 안내 쪽 응답의 CSP — 이 출처의 스타일 · 스크립트만 · 연결 · 그림 · 틀 없음 */
export const NOTICE_CSP = [
  "default-src 'none'",
  "style-src 'self'",
  "script-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ")

/** @param {string} s */
const esc = (s) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      /** @type {Record<string, string>} */ ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c] ?? c
  )

/**
 * @typedef {"unreachable" | "policy" | "config"} NoticeReason
 */

/**
 * 안내 쪽 HTML — reason마다 제목 · 설명. 다시 열 때(deadline · ms)가 있으면 남은 초를 보인다
 * @param {{ reason: NoticeReason, deadline?: number }} o
 */
export function noticeHtml({ reason, deadline }) {
  const t = messages.notice
  const title =
    reason === "policy"
      ? t.policyTitle
      : reason === "config"
        ? t.configTitle
        : t.unreachableTitle
  const lead =
    reason === "policy" ? t.policyText : reason === "config" ? t.configText : ""
  const retry =
    deadline === undefined
      ? ""
      : `<p data-part="countdown" data-deadline="${deadline}" data-wait="${esc(t.retryIn)}" data-now="${esc(t.retryNow)}">${esc(
          t.retryIn.replace(
            "{n}",
            String(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
          )
        )}</p>`
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(messages.appName)}</title>
<link rel="stylesheet" href="/notice.css" />
<script src="/notice-page.js" defer></script>
</head>
<body>
<main data-part="desktop-notice" data-reason="${reason}">
<p class="top" data-part="lead">${esc(messages.demoNotice)}</p>
<section class="panel" aria-labelledby="notice-title">
<div class="alert" role="alert">
<h1 id="notice-title">${esc(title)}</h1>
${lead === "" ? "" : `<p>${esc(lead)}</p>`}
${retry}
</div>
</section>
</main>
</body>
</html>
`
}

// 색은 키오스크 테마(packages/config/theme.css 라이트 — 시드 청록 · D-040)의 값을 옮김(출처 줄을 값 옆에):
//   --background #ecfdff · --surface #ffffff · --foreground #1a2223 · --muted #5e6666 · --border #d5dadb · --warning #f5a524 · --warning-soft #fef2de
// 테마를 바꾸면(pnpm theme:css) 이 값도 손으로 맞춘다 — desktop은 packages/config 테마 CSS를 가져오지 않는다
export const NOTICE_CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body {
  background: #ecfdff; /* --background */
  color: #1a2223; /* --foreground */
  font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", sans-serif;
  font-size: 18px;
  line-height: 1.6;
}
main { min-height: 100%; display: flex; flex-direction: column; align-items: center; padding: 24px; }
.top { margin: 0 0 auto; color: #5e6666; /* --muted */ font-size: 15px; }
.panel {
  margin: 0 0 auto;
  width: min(100%, 560px);
  background: #ffffff; /* --surface */
  border: 1px solid #d5dadb; /* --border */
  border-radius: 12px;
  padding: 24px;
}
.alert {
  background: #fef2de; /* --warning-soft */
  border-left: 4px solid #f5a524; /* --warning */
  border-radius: 8px;
  padding: 16px 20px;
}
h1 { margin: 0; font-size: 22px; line-height: 1.4; }
.alert p { margin: 8px 0 0; }
`

// 남은 초 — data-deadline(ms)에서 센다. 글은 data-wait의 {n}을 바꿔 넣는다(글은 messages.js 한 곳)
export const NOTICE_SCRIPT = `
(() => {
  const el = document.querySelector('[data-part="countdown"]')
  if (!el) return
  const deadline = Number(el.getAttribute("data-deadline"))
  const wait = el.getAttribute("data-wait") || ""
  const now = el.getAttribute("data-now") || ""
  const tick = () => {
    const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    el.textContent = s === 0 ? now : wait.replace("{n}", String(s))
    if (s > 0) setTimeout(tick, 250)
  }
  tick()
})()
`

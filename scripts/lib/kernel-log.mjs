// 브라우저 segfault를 커널 기록으로 가린다(검증기록 13 §11-14)
// CI 리눅스 웹킷에서 모듈이 시작한 직후 WPEWebKit 합성 스레드(ThreadedCompositor)가 널 주소를 읽고 죽었다 — 커널 기록
// 「eadedCompositor[n]: segfault at 0 … in libWPEWebKit-2.0.so」 두 번(같은 명령 자리) · 메모리 여유 14GB. 내용 프로세스까지 죽으면
// Playwright가 「Page crashed」를 내지만 합성 스레드만 죽으면 페이지가 멈춘 채 신호가 없다(22 — 「그때 페이지」 읽기 10초 넘음).
// 그래서 Playwright 신호가 아니라 커널 기록의 segfault 줄로 판정한다. 레퍼런스: 렌더러가 죽은 경우에만 그 시험을 한 번 더 돌리는 꼴
// (CopilotKit/OpenBot PR 2330) · WebKit 버그 332906(ThreadedCompositor 스레드의 Web 프로세스 죽음 — 이 레포 판에 든 것인지 모름)
import { readFileSync } from "node:fs"
import { spawnSync } from "node:child_process"

/** 웹킷 프로세스의 segfault 줄 — 프로세스 이름(커널은 15자로 자름) 또는 라이브러리로 */
const WEBKIT_SEGFAULT =
  /segfault at .*\bin (libWPEWebKit|libwebkit2gtk|libjavascriptcoregtk|libWPEBackend|WebKitWebProces|WPEWebProcess)/

/**
 * `dmesg --time-format=iso` 출력에서 웹킷 segfault 줄 — { at(ms), text }
 * 줄 꼴: 2026-12-20T18:55:39,515283+00:00 eadedCompositor[6731]: segfault at 0 ip … in libWPEWebKit-2.0.so.1.12.0[…]
 */
export function webkitSegfaults(text) {
  const out = []
  for (const line of String(text).split("\n")) {
    if (!WEBKIT_SEGFAULT.test(line)) continue
    const m = line.match(
      /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:[,.](\d{1,9}))?([+-]\d\d:?\d\d|Z)\s+(.*)$/
    )
    if (!m) continue
    const frac = (m[2] ?? "").padEnd(3, "0").slice(0, 3)
    const at = Date.parse(`${m[1]}.${frac}${m[3]}`)
    if (Number.isNaN(at)) continue
    out.push({ at, text: m[4].trim() })
  }
  return out
}

/**
 * 커널 기록 글 — 리눅스에서 `sudo -n dmesg --time-format=iso`(GitHub 실행기는 암호 없는 sudo). 읽지 못하면 null(증거 없음 → 다시 돌리지 않음).
 * KERNEL_LOG_FILE이 있으면 그 파일을 읽는다 — 위반 주입용(이 판정 길을 맥에서 확인)
 */
export function readKernelLog(env = process.env, platform = process.platform) {
  if (env.KERNEL_LOG_FILE) {
    try {
      return readFileSync(env.KERNEL_LOG_FILE, "utf8")
    } catch {
      return null
    }
  }
  if (platform !== "linux") return null
  const r = spawnSync("sudo", ["-n", "dmesg", "--time-format=iso"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 10_000,
  })
  return r.status === 0 ? r.stdout : null
}

/**
 * 모듈이 돈 시간 [from, to] 안(앞뒤 SLACK_MS)의 웹킷 segfault — 없으면 빈 배열.
 * 엔진이 웹킷이 아니면 늘 빈 배열(다른 엔진의 죽음은 근거가 없어 다시 돌리지 않음)
 */
export const SLACK_MS = 2_000
export function webkitCrashDuring(engine, from, to, text) {
  if (engine !== "webkit" || text == null) return []
  return webkitSegfaults(text).filter(
    (c) => c.at >= from - SLACK_MS && c.at <= to + SLACK_MS
  )
}

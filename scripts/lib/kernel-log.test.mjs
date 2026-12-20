// 커널 기록으로 웹킷 segfault를 가르는 판정(kernel-log.mjs) — 이 판정이 참일 때만 실행기가 그 모듈을 한 번 다시 돌린다
import assert from "node:assert/strict"
import test from "node:test"

import {
  readKernelLog,
  SLACK_MS,
  webkitCrashDuring,
  webkitSegfaults,
} from "./kernel-log.mjs"

// CI 8c1c727 web webkit 커널 기록 꼴(주소는 줄임)
const CI = [
  "2026-12-20T18:55:39,515283+00:00 eadedCompositor[6731]: segfault at 0 ip 00007f4b5a2a0f8a sp 00007f4ac7ffb090 error 4 in libWPEWebKit-2.0.so.1.12.0[60a0f8a,7f4b54a08000+5edd000] likely on CPU 0 (core 0, socket 0)",
  "2026-12-20T18:56:00,000000+00:00 node[100]: segfault at 8 ip 0000 sp 0000 error 4 in node[400000+100]",
  "2026-12-20T18:57:00,000000+00:00 systemd[1]: Started something.",
  "2026-12-20T18:58:18,100000+00:00 eadedCompositor[7613]: segfault at 0 ip 00007f45664a0f8a sp 00007f43d3ffb090 error 4 in libWPEWebKit-2.0.so.1.12.0[60a0f8a,7f4560c08000+5edd000] likely on CPU 1 (core 1, socket 0)",
].join("\n")
const at = (s) => Date.parse(`2026-12-20T${s}Z`)

test("웹킷 segfault 줄만 — node · 다른 줄은 뺌 · 시각은 ms", () => {
  const got = webkitSegfaults(CI)
  assert.equal(got.length, 2)
  assert.equal(got[0].at, at("18:55:39.515"))
  assert.match(got[0].text, /^eadedCompositor\[6731\]: segfault at 0/)
  assert.equal(got[1].at, at("18:58:18.100"))
})

test("모듈이 돈 시간 안의 것만(22: 18:55:31 시작 · 22.6초 · 33: 18:58:16 시작)", () => {
  const m22 = webkitCrashDuring("webkit", at("18:55:31"), at("18:55:53.6"), CI)
  assert.deepEqual(
    m22.map((c) => c.at),
    [at("18:55:39.515")]
  )
  const m33 = webkitCrashDuring("webkit", at("18:58:16"), at("18:58:41.1"), CI)
  assert.deepEqual(
    m33.map((c) => c.at),
    [at("18:58:18.100")]
  )
  // 사이에 돈 모듈(23 · 18:55:54 시작 · 27.1초)에는 없음 — 앞뒤 여유를 넘는 것
  assert.deepEqual(
    webkitCrashDuring("webkit", at("18:55:54"), at("18:56:21.1"), CI),
    []
  )
  assert.equal(
    webkitCrashDuring(
      "webkit",
      at("18:55:39.515") + SLACK_MS + 1,
      at("18:56:30"),
      CI
    ).length,
    0
  )
})

test("웹킷이 아니거나 기록을 못 읽으면 다시 돌릴 근거 없음", () => {
  assert.deepEqual(
    webkitCrashDuring("chromium", at("18:55:31"), at("18:55:53"), CI),
    []
  )
  assert.deepEqual(
    webkitCrashDuring("webkit", at("18:55:31"), at("18:55:53"), null),
    []
  )
  assert.equal(readKernelLog({}, "darwin"), null)
  assert.equal(readKernelLog({ KERNEL_LOG_FILE: "/없는/파일" }, "linux"), null)
})

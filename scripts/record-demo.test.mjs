// pnpm record:demo의 순수 함수 — 걸음 기록 → 자를 구간 · ffmpeg 인자(판정 표 13 DR-54 · D-064)
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  BAND,
  bookingSlot,
  captionTimeline,
  cutSegments,
  ffmpegArgs,
} from "./record-demo.mjs"

const created = { web: 1_000, admin: 1_500, kiosk: 2_000 }
const steps = [
  { name: "a", window: "web", start: 11_000, end: 21_000 },
  { name: "b", window: "admin", start: 21_000, end: 31_000 },
  { name: "c", window: "kiosk", start: 31_000, end: 41_000 },
  { name: "d", window: "web", start: 41_000, end: 51_500 },
]

test("구간 — 걸음 차례 그대로 · 그 창 영상의 처음부터 초", () => {
  assert.deepEqual(cutSegments(steps, created), [
    { name: "a", window: "web", from: 10, to: 20 },
    { name: "b", window: "admin", from: 19.5, to: 29.5 },
    { name: "c", window: "kiosk", from: 29, to: 39 },
    { name: "d", window: "web", from: 40, to: 50.5 },
  ])
})

test("구간 — 차례가 거꾸로 · 겹침 · 끝이 앞섬 · 영상 전 · 없는 창은 던짐", () => {
  assert.throws(() => cutSegments([steps[1], steps[0]], created), /차례/)
  assert.throws(
    () => cutSegments([steps[0], { ...steps[1], start: 20_000 }], created),
    /겹치거나/
  )
  assert.throws(
    () => cutSegments([{ ...steps[0], end: 11_000 }], created),
    /끝이 시작/
  )
  assert.throws(
    () => cutSegments([{ ...steps[0], start: 500 }], created),
    /시작되기 전/
  )
  assert.throws(
    () => cutSegments([{ ...steps[0], window: "desk" }], created),
    /영상이 없음/
  )
})

test("ffmpeg 인자 — 쓰는 창만 입력 · 창마다 split · 걸음 차례대로 concat · H.264 yuv420p", () => {
  const segments = cutSegments(steps, created)
  const videos = { web: "w.webm", admin: "a.webm", kiosk: "k.webm" }
  const args = ffmpegArgs(segments, videos, "out.mp4")
  const inputs = args.flatMap((v, i) => (v === "-i" ? [args[i + 1]] : []))
  assert.deepEqual(inputs, ["w.webm", "a.webm", "k.webm"])
  const graph = args[args.indexOf("-filter_complex") + 1].split(";")
  assert.deepEqual(graph.slice(0, 3), [
    "[0:v]setpts=PTS-STARTPTS,split=2[web0][web1]",
    "[1:v]setpts=PTS-STARTPTS,split=1[admin0]",
    "[2:v]setpts=PTS-STARTPTS,split=1[kiosk0]",
  ])
  // 구간 k는 걸음 k의 창 · 시각 — 같은 창의 두 걸음은 split 차례대로
  assert.match(graph[3], /^\[web0\]trim=start=10:end=20,/)
  assert.match(graph[4], /^\[admin0\]trim=start=19\.5:end=29\.5,/)
  assert.match(graph[5], /^\[kiosk0\]trim=start=29:end=39,/)
  assert.match(graph[6], /^\[web1\]trim=start=40:end=50\.5,/)
  assert.equal(
    graph[7],
    `[v0][v1][v2][v3]concat=n=4:v=1:a=0,pad=1280:${800 + BAND}:0:0:color=0x111318[c0]`
  )
  assert.equal(graph[8], "[c0]format=yuv420p[out]")
  for (const [k, v] of [
    ["-c:v", "libx264"],
    ["-pix_fmt", "yuv420p"],
    ["-crf", "18"],
  ])
    assert.equal(args[args.indexOf(k) + 1], v)
  assert.equal(args.at(-1), "out.mp4")
  // 쓰지 않는 창은 입력에서 빠짐
  const webOnly = ffmpegArgs([segments[0]], videos, "o.mp4")
  assert.deepEqual(
    webOnly.flatMap((v, i) => (v === "-i" ? [webOnly[i + 1]] : [])),
    ["w.webm"]
  )
  assert.throws(() => ffmpegArgs(segments, { web: "w.webm" }, "o"), /영상 파일/)
  assert.throws(() => ffmpegArgs([], videos, "o"), /구간이 없음/)
})

test("자막 — 첫 걸음부터 초 · 빈 글 없음 · 같은 글은 하나로 · 녹화 밖은 자름 · 띠에 그 구간만 얹음", () => {
  const events = [
    { at: 5_000, text: "" },
    { at: 11_000, text: "사용자 웹 — 들어갑니다" },
    { at: 15_000, text: "사용자 웹 — 들어갑니다" },
    { at: 21_000, text: "관리자 웹 — 상태" },
    { at: 30_000, text: "" },
    { at: 33_000, text: "키오스크 — 등록" },
    { at: 60_000, text: "녹화 밖" },
  ]
  const timeline = captionTimeline(events, 11_000, 51_500)
  assert.deepEqual(timeline, [
    { text: "사용자 웹 — 들어갑니다", from: 0, to: 10 },
    { text: "관리자 웹 — 상태", from: 10, to: 19 },
    { text: "키오스크 — 등록", from: 22, to: 40.5 },
  ])
  const segments = cutSegments(steps, created)
  const args = ffmpegArgs(
    segments,
    { web: "w.webm", admin: "a.webm", kiosk: "k.webm" },
    "out.mp4",
    { captions: timeline.map((c, i) => ({ ...c, path: `c${i}.png` })) }
  )
  const inputs = args.flatMap((v, i) => (v === "-i" ? [args[i + 1]] : []))
  assert.deepEqual(inputs, [
    "w.webm",
    "a.webm",
    "k.webm",
    "c0.png",
    "c1.png",
    "c2.png",
  ])
  const graph = args[args.indexOf("-filter_complex") + 1].split(";")
  assert.deepEqual(graph.slice(8), [
    "[c0][3:v]overlay=0:800:enable='between(t,0,10)'[c1]",
    "[c1][4:v]overlay=0:800:enable='between(t,10,19)'[c2]",
    "[c2][5:v]overlay=0:800:enable='between(t,22,40.5)'[c3]",
    "[c3]format=yuv420p[out]",
  ])
  assert.throws(
    () =>
      ffmpegArgs(segments, { web: "w", admin: "a", kiosk: "k" }, "o", {
        captions: [{ path: "x.png", from: 3, to: 3 }],
      }),
    /자막 0/
  )
})

test("예약 칸 — 1시간 뒤를 15분 칸으로 올림 · 30분 · 서울 날짜", () => {
  // 서울 10:07 → 11:15-11:45
  const at = Date.parse("2026-12-22T01:07:00Z")
  assert.deepEqual(bookingSlot(at), {
    today: "2026-12-22",
    day: "2026-12-22",
    endDay: "2026-12-22",
    start: "11:15",
    end: "11:45",
  })
  // 서울 23:20 → 다음 날(차례를 찍지 않음 — 부르는 쪽이 막음)
  const late = bookingSlot(Date.parse("2026-12-22T14:20:00Z"))
  assert.equal(late.today, "2026-12-22")
  assert.equal(late.day, "2026-12-23")
})

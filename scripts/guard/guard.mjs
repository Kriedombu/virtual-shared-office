#!/usr/bin/env node
// 공개 레포 가드 — 검사 규칙은 이 파일 한 벌이다. 로컬 훅 셋과 CI가 같은 스크립트를 부르고 넘기는 입력만 다르다
// (액션플랜 2장 7번 · 부록 「가드」 · D-011)
//
//   --staged                                    pre-commit: 스테이징한 파일의 내용과 경로
//   --message <파일>                             commit-msg: 새 커밋 메시지
//   --push [원격 이름] [원격 주소]                 pre-push: 표준 입력의 ref 줄 → 브랜치 이름과 밀어 올릴 커밋들
//   --ci --before <sha> --after <sha> --ref <이름>  CI: push의 앞 커밋과 지금 커밋 사이에 더해진 모든 커밋
//
// 금지어 목록: 환경 변수 GUARD_WORDS(줄바꿈으로 나눔 — CI) 또는 `git config --get guard.wordlist`가 가리키는 파일.
// 둘 다 없거나 비면 실패한다. 걸린 낱말 · 걸린 줄의 글은 찍지 않는다(파일:줄 · 검사 종류만).
// 종료 코드: 0 통과 · 1 위반 · 2 설정 오류(목록 없음 · 인자 틀림 · git · gitleaks 실행 실패)

import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

const ZERO = /^0+$/

// ─── 출력 ───────────────────────────────────────────────

class GuardError extends Error {}

const findings = []
let skippedBinary = 0
let scannedCommits = 0

function report(where, kind) {
  const line = `${where} · ${kind}`
  if (!findings.includes(line)) findings.push(line)
}

// ─── 금지어 목록 ─────────────────────────────────────────

function git(args, options = {}) {
  return execFileSync("git", args, {
    encoding: options.buffer ? undefined : "utf8",
    maxBuffer: 1024 * 1024 * 512,
    input: options.input,
    stdio: ["pipe", "pipe", "pipe"],
  })
}

function tryGit(args) {
  const r = spawnSync("git", args, { encoding: "utf8" })
  return r.status === 0 ? r.stdout : null
}

function loadWordList() {
  let raw = process.env.GUARD_WORDS ?? ""
  if (raw.trim() === "") {
    const configured = (
      tryGit(["config", "--get", "guard.wordlist"]) ?? ""
    ).trim()
    if (configured === "") {
      throw new GuardError(
        "금지어 목록이 없습니다 — 환경 변수 GUARD_WORDS도 git config guard.wordlist도 비어 있습니다"
      )
    }
    const path = configured.startsWith("~/")
      ? join(homedir(), configured.slice(2))
      : configured
    try {
      raw = readFileSync(path, "utf8")
    } catch {
      throw new GuardError(
        "금지어 목록 파일을 읽지 못했습니다(git config guard.wordlist)"
      )
    }
  }
  const words = raw
    .split(/\r?\n/)
    .map((line) => line.normalize("NFC").trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
  if (words.length === 0) {
    throw new GuardError("금지어 목록이 비어 있습니다")
  }
  return words
}

// ─── 규칙 ───────────────────────────────────────────────

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const norm = (s) => s.normalize("NFC").toLowerCase()

// 허용 문구 — 이 문구 안에 든 글은 금지어로 보지 않는다
const ALLOWED_PHRASES = ["지원 공고 항목 대조표", "지원자 개인 데모"].map(norm)

const HAS_LATIN_ONLY = /^[a-z0-9\s._-]+$/

function compileWords(words) {
  return words.map((word) => {
    const w = norm(word)
    // 여러 낱말로 된 항목은 낱말 사이 공백(또는 - _ .) 0개 이상을 허용한다
    const body = w.split(/[\s]+/).map(escapeRe).join("[\\s._-]*")
    const latin = HAS_LATIN_ONLY.test(w)
    return { latin, re: new RegExp(body, "gu") }
  })
}

// 절대 경로 — 패턴 글자를 이어 붙여 만든다(가드가 자기 소스에 걸리지 않게)
const SEP = "[\\\\/]"
const PATH_RULES = [
  // 맥 사용자 홈
  new RegExp(
    "(?:^|[^A-Za-z0-9._~-])" +
      ["", "Us" + "ers", ""].join("/") +
      "[^/\\s\"'<>]+",
    "u"
  ),
  // 리눅스 사용자 홈
  new RegExp(
    "(?:^|[^A-Za-z0-9._~-])" +
      ["", "ho" + "me", ""].join("/") +
      "[^/\\s\"'<>]+",
    "u"
  ),
  // Windows 사용자 폴더(드라이브 문자 · 역슬래시나 슬래시)
  new RegExp(
    "(?:^|[^A-Za-z0-9])[A-Za-z]:" + SEP + "+" + "Us" + "ers" + SEP,
    "iu"
  ),
  // WSL 공유 경로
  new RegExp(SEP + "{2}" + "ws" + "l(?:\\$|\\.localhost)" + SEP, "iu"),
]

const EMAIL_RE =
  /[A-Za-z0-9._%+-]+@[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/gu
const ALLOWED_EMAIL_DOMAINS = [
  "example" + ".com",
  "example" + ".org",
  "example" + ".net",
]
const ALLOWED_EMAIL_TLDS = [".example", ".test", ".invalid", ".localhost"]
const ALLOWED_EMAILS = ["noreply" + "@" + "anthropic" + ".com"]
const ALLOWED_EMAIL_SUFFIX = "@users.noreply.github" + ".com"

function emailAllowed(email) {
  const e = email.toLowerCase()
  if (ALLOWED_EMAILS.includes(e) || e.endsWith(ALLOWED_EMAIL_SUFFIX))
    return true
  const domain = e.slice(e.lastIndexOf("@") + 1)
  return (
    ALLOWED_EMAIL_DOMAINS.includes(domain) ||
    ALLOWED_EMAIL_TLDS.some((tld) => domain.endsWith(tld))
  )
}

// 커밋 작성자 · 커밋한 사람 메일 — GitHub noreply(D-012) · 웹에서 합친 커밋의 noreply · 시험용 예시 도메인만.
// 레포 설정 없이 전역 메일로 만든 커밋 8개가 공개 main에 올라간 사고(2026-12-24 커밋 · D-109)에서 더함. 값은 찍지 않는다(CI 로그)
const IDENTITY_NOTE =
  "작성자 메일이 noreply가 아님(D-012 — 레포에서 git config --local user.email 을 GitHub noreply로)"

function identityAllowed(email) {
  const e = email.trim().toLowerCase()
  return e === "noreply" + "@" + "github" + ".com" || emailAllowed(e)
}

function identEmail(ident) {
  const m = /<([^>]*)>/.exec(ident)
  return m ? m[1] : ""
}

// 한국 전화번호 — 휴대폰(구분자 있거나 없음) · 지역 번호와 070(구분자 필요) · +82
const PHONE_RULES = [
  /(?<![\d.])01[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/u,
  /(?<![\d.])0(?:2|[3-6][1-5]|70)(?:[-. ]|\)\s?)\d{3,4}[-. ]\d{4}(?!\d)/u,
  /(?<![\d.])\(0(?:2|[3-6][1-5]|70)\)\s?\d{3,4}[-. ]\d{4}(?!\d)/u,
  /\+82[-. ]?(?:1[016789]|2|[3-6][1-5]|70)[-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/u,
]

function isLatinBoundary(lower, original, start, end) {
  const before = lower[start - 1] ?? ""
  const after = lower[end] ?? ""
  const alnum = /[a-z0-9]/
  const sameLength = lower.length === original.length
  // 앞뒤가 영문자 · 숫자가 아니면 낱말 경계다
  let left = !alnum.test(before)
  let right = !alnum.test(after)
  // camelCase 경계도 낱말 경계로 본다(fooBar의 Bar)
  if (
    !left &&
    sameLength &&
    /[a-z0-9]/.test(original[start - 1]) &&
    /[A-Z]/.test(original[start])
  ) {
    left = true
  }
  if (
    !right &&
    sameLength &&
    /[a-z0-9]/.test(original[end - 1]) &&
    /[A-Z]/.test(original[end])
  ) {
    right = true
  }
  return left && right
}

/** 한 줄에서 금지어 구간을 찾는다 — [start, end] 목록(줄을 NFC로 맞춘 글 기준) */
function wordSpans(line, compiled) {
  const original = line.normalize("NFC")
  let lower = original.toLowerCase()
  for (const phrase of ALLOWED_PHRASES) {
    lower = lower.split(phrase).join(" ".repeat(phrase.length))
  }
  const spans = []
  for (const { latin, re } of compiled) {
    re.lastIndex = 0
    for (const m of lower.matchAll(re)) {
      if (m[0] === "") continue
      const start = m.index
      const end = start + m[0].length
      if (latin && !isLatinBoundary(lower, original, start, end)) continue
      spans.push([start, end])
    }
  }
  return spans
}

/** 한 줄의 위반 종류들 */
function lineKinds(line, compiled) {
  const kinds = []
  if (wordSpans(line, compiled).length > 0) kinds.push("금지어")
  const nfc = line.normalize("NFC")
  if (PATH_RULES.some((re) => re.test(nfc))) kinds.push("절대 경로")
  for (const m of nfc.matchAll(EMAIL_RE)) {
    if (!emailAllowed(m[0])) {
      kinds.push("이메일")
      break
    }
  }
  if (PHONE_RULES.some((re) => re.test(nfc))) kinds.push("전화")
  return kinds
}

/** 경로 · 브랜치 이름을 찍을 때 걸린 부분을 가린다 */
function mask(text, compiled) {
  const nfc = text.normalize("NFC")
  let out = nfc
  const spans = wordSpans(nfc, compiled).sort((a, b) => b[0] - a[0])
  for (const [s, e] of spans) out = out.slice(0, s) + "[가림]" + out.slice(e)
  for (const re of PATH_RULES)
    out = out.replace(new RegExp(re.source, re.flags + "g"), "[가림]")
  out = out.replace(EMAIL_RE, (m) => (emailAllowed(m) ? m : "[가림]"))
  for (const re of PHONE_RULES)
    out = out.replace(new RegExp(re.source, re.flags + "g"), "[가림]")
  return out
}

function scanText(text, label, compiled) {
  const lines = text.split(/\r?\n/)
  lines.forEach((line, i) => {
    for (const kind of lineKinds(line, compiled))
      report(`${label}:${i + 1}`, kind)
  })
}

function scanName(name, label, compiled) {
  for (const kind of lineKinds(name, compiled)) report(label, kind)
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8000)
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true
  return false
}

// ─── git 읽기 ────────────────────────────────────────────

/** `git diff --raw -z` 출력 → [{ sha, path, mode }] (더하거나 바뀐 파일만) */
function parseRaw(out) {
  const parts = out.split("\0")
  const files = []
  for (let i = 0; i < parts.length - 1;) {
    const meta = parts[i++]
    if (!meta.startsWith(":")) continue
    // :<앞 모드> <뒤 모드> <앞 sha> <뒤 sha> <상태>
    const [, dstMode, , dstSha, status] = meta.slice(1).split(/\s+/)
    const path = parts[i++]
    if (status.startsWith("R") || status.startsWith("C")) {
      files.push({ sha: dstSha, path: parts[i++], mode: dstMode })
    } else {
      files.push({ sha: dstSha, path, mode: dstMode })
    }
  }
  return files.filter((f) => f.mode !== "160000" && !ZERO.test(f.sha))
}

/** blob 여러 개를 한 번에 읽는다 */
function readBlobs(shas) {
  const unique = [...new Set(shas)]
  const result = new Map()
  if (unique.length === 0) return result
  const out = git(["cat-file", "--batch"], {
    buffer: true,
    input: unique.join("\n") + "\n",
  })
  let pos = 0
  for (const sha of unique) {
    const nl = out.indexOf(0x0a, pos)
    const header = out.subarray(pos, nl).toString("utf8").split(" ")
    const size = Number(header[2])
    pos = nl + 1
    result.set(sha, out.subarray(pos, pos + size))
    pos += size + 1
  }
  return result
}

function scanFiles(files, compiled, prefix = "") {
  const blobs = readBlobs(files.map((f) => f.sha))
  for (const f of files) {
    const shown = prefix + mask(f.path, compiled)
    scanName(f.path, `${shown}(경로)`, compiled)
    const buf = blobs.get(f.sha)
    if (!buf) continue
    if (isBinary(buf)) {
      skippedBinary++
      continue
    }
    scanText(buf.toString("utf8"), shown, compiled)
  }
}

function commitMessage(sha) {
  return git(["log", "-1", "--format=%B", sha])
}

function scanCommits(commits, compiled) {
  scannedCommits = commits.length
  for (const c of commits) {
    const short = c.slice(0, 7)
    const [author, committer] = git(["log", "-1", "--format=%ae%x00%ce", c])
      .trim()
      .split("\0")
    if (!identityAllowed(author ?? ""))
      report(`커밋 ${short} 작성자`, IDENTITY_NOTE)
    if (!identityAllowed(committer ?? ""))
      report(`커밋 ${short} 커밋한 사람`, IDENTITY_NOTE)
    scanText(commitMessage(c), `커밋 ${short} 메시지`, compiled)
    const raw = git([
      "diff-tree",
      "-r",
      "-z",
      "--root",
      "-m",
      "--no-commit-id",
      "--no-renames",
      "--diff-filter=ACMR",
      "--raw",
      c,
    ])
    scanFiles(parseRaw(raw), compiled, `커밋 ${short} `)
  }
}

// ─── 비밀(gitleaks) ──────────────────────────────────────

function gitleaks(args, compiled) {
  const dir = mkdtempSync(join(tmpdir(), "guard-"))
  const reportPath = join(dir, "report.json")
  try {
    const r = spawnSync(
      "gitleaks",
      [
        ...args,
        "--redact",
        "--no-banner",
        "--log-level",
        "error",
        "--report-format",
        "json",
        "--report-path",
        reportPath,
        "--exit-code",
        "3",
      ],
      { encoding: "utf8" }
    )
    if (r.error)
      throw new GuardError("gitleaks를 실행하지 못했습니다(설치 확인)")
    if (r.status !== 0 && r.status !== 3) {
      throw new GuardError(
        `gitleaks가 오류로 끝났습니다(종료 코드 ${r.status})`
      )
    }
    const leaks = JSON.parse(readFileSync(reportPath, "utf8") || "[]")
    for (const leak of leaks) {
      const where = leak.Commit ? `커밋 ${leak.Commit.slice(0, 7)} ` : ""
      report(
        `${where}${mask(leak.File ?? "", compiled)}:${leak.StartLine}`,
        `비밀(${leak.RuleID})`
      )
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ─── 모드 ───────────────────────────────────────────────

function modeStaged(compiled) {
  const raw = git([
    "diff",
    "--cached",
    "--raw",
    "-z",
    "--no-renames",
    "--diff-filter=ACMR",
  ])
  const files = parseRaw(raw)
  // 만들기 전에 이 레포가 쓸 작성자 메일부터 — 다른 기기의 전역 메일로 만들어지는 것을 처음 자리에서 막음(D-109)
  for (const [v, where] of [
    ["GIT_AUTHOR_IDENT", "작성자"],
    ["GIT_COMMITTER_IDENT", "커밋한 사람"],
  ])
    if (!identityAllowed(identEmail(tryGit(["var", v]) ?? "")))
      report(`git 설정 ${where}`, IDENTITY_NOTE)
  scanFiles(files, compiled)
  gitleaks(["git", "--pre-commit", "--staged", "."], compiled)
  return `스테이징한 파일 ${files.length}개`
}

function modeMessage(file, compiled) {
  const text = readFileSync(file, "utf8")
  const commentChar =
    (tryGit(["config", "--get", "core.commentChar"]) ?? "#").trim() || "#"
  const kept = []
  for (const line of text.split(/\r?\n/)) {
    // git이 지우는 부분은 보지 않는다: 가위 줄 아래(commit -v의 diff) · 주석 줄
    if (line.startsWith(`${commentChar} ------------------------ >8`)) break
    kept.push(line.startsWith(commentChar) ? "" : line)
  }
  scanText(kept.join("\n"), "커밋 메시지", compiled)
  return "커밋 메시지"
}

/** 원격에 아직 없는 커밋들 — 그 원격의 추적 브랜치에서 닿는 커밋을 뺀다(원격 브랜치가 없으면 전부) */
function commitsNotOnRemote(tip, remote, excludeRef) {
  const args = ["rev-list", tip, "--not"]
  if (excludeRef)
    args.push(`--exclude=${remote}/${excludeRef}`, `--exclude=${remote}/HEAD`)
  args.push(`--remotes=${remote}`)
  return git(args).split("\n").filter(Boolean)
}

function objectExists(sha) {
  return tryGit(["cat-file", "-e", `${sha}^{commit}`]) !== null
}

function modePush(remote, compiled) {
  const input = readFileSync(0, "utf8")
  const commits = new Set()
  const ranges = []
  for (const line of input.split("\n").filter(Boolean)) {
    const [localRef, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/)
    for (const ref of new Set([localRef, remoteRef])) {
      if (ref && ref !== "(delete)")
        scanName(ref, `ref ${mask(ref, compiled)}`, compiled)
    }
    if (!localSha || ZERO.test(localSha)) continue // 지우는 push
    let list
    if (remoteSha && !ZERO.test(remoteSha) && objectExists(remoteSha)) {
      list = git(["rev-list", `${remoteSha}..${localSha}`])
        .split("\n")
        .filter(Boolean)
      ranges.push(`${remoteSha}..${localSha}`)
    } else {
      list = commitsNotOnRemote(localSha, remote || "origin", null)
      ranges.push(localSha)
    }
    for (const c of list) commits.add(c)
  }
  scanCommits([...commits], compiled)
  if (commits.size > 0)
    gitleaks(
      ["git", "--log-opts", `--no-walk ${[...commits].join(" ")}`, "."],
      compiled
    )
  return `밀어 올릴 커밋 ${commits.size}개`
}

function modeCi(before, after, ref, compiled) {
  if (!after || !ref)
    throw new GuardError("--ci에는 --after와 --ref가 필요합니다")
  scanName(ref, `브랜치 ${mask(ref, compiled)}`, compiled)
  if (ZERO.test(after)) return "지운 ref — 볼 커밋 없음"
  let commits
  if (before && !ZERO.test(before) && objectExists(before)) {
    commits = git(["rev-list", `${before}..${after}`])
      .split("\n")
      .filter(Boolean)
  } else {
    // 새 브랜치의 첫 push(앞 커밋 없음) — 이미 원격의 다른 브랜치에 있는 커밋만 뺀다
    commits = commitsNotOnRemote(after, "origin", ref)
  }
  scanCommits(commits, compiled)
  if (commits.length > 0)
    gitleaks(
      ["git", "--log-opts", `--no-walk ${commits.join(" ")}`, "."],
      compiled
    )
  return `push에 더해진 커밋 ${commits.length}개`
}

// ─── 실행 ───────────────────────────────────────────────

function parseArgs(argv) {
  const opts = { mode: null, rest: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--staged" || a === "--push" || a === "--ci")
      opts.mode = a.slice(2)
    else if (a === "--message") {
      opts.mode = "message"
      opts.file = argv[++i]
    } else if (a === "--before") opts.before = argv[++i]
    else if (a === "--after") opts.after = argv[++i]
    else if (a === "--ref") opts.ref = argv[++i]
    else opts.rest.push(a)
  }
  return opts
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.mode) {
    throw new GuardError(
      "사용: guard.mjs --staged | --message <파일> | --push [원격] [주소] | --ci --before <sha> --after <sha> --ref <이름>"
    )
  }
  const compiled = compileWords(loadWordList())
  let scope
  if (opts.mode === "staged") scope = modeStaged(compiled)
  else if (opts.mode === "message") {
    if (!opts.file) throw new GuardError("--message에는 파일이 필요합니다")
    scope = modeMessage(opts.file, compiled)
  } else if (opts.mode === "push") scope = modePush(opts.rest[0], compiled)
  else scope = modeCi(opts.before, opts.after, opts.ref, compiled)

  const tail = skippedBinary > 0 ? ` · 바이너리 ${skippedBinary}개 건너뜀` : ""
  const commitsNote =
    opts.mode === "push" || opts.mode === "ci"
      ? ` · 본 커밋 ${scannedCommits}개`
      : ""
  if (findings.length > 0) {
    console.error(
      `가드: 위반 ${findings.length}건 (${scope}${commitsNote}${tail}) — 걸린 글은 찍지 않습니다`
    )
    for (const f of findings) console.error(`  ${f}`)
    return 1
  }
  console.log(`가드: 통과 (${scope}${commitsNote}${tail})`)
  return 0
}

try {
  process.exitCode = main()
} catch (err) {
  if (err instanceof GuardError) {
    console.error(`가드: 실패 — ${err.message}`)
  } else {
    // git 실행 오류 등 — 메시지에 파일 내용이 섞일 수 있으니 종류만 찍는다
    console.error(
      `가드: 실패 — 실행 오류(${err?.code ?? err?.status ?? "알 수 없음"})`
    )
  }
  process.exitCode = 2
}

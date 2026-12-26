// 가드 자체 시험 — 임시 폴더에 임시 git 레포와 합성 금지어 목록을 만들어 판정 표 G-1부터 G-8까지를 본다
// 실제 금지어는 쓰지 않는다. 절대 경로 · 이메일 · 전화 · 비밀 꼴의 시험 자료는 실행할 때 이어 붙여 만든다
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { after, before, describe, test } from "node:test"
import { fileURLToPath } from "node:url"

const GUARD = join(dirname(fileURLToPath(import.meta.url)), "guard.mjs")
const ZERO = "0".repeat(40)

// 합성 금지어 — 실제 회사 · 제품 이름이 아니다
const W = {
  hangul: "쿼크랩스",
  multi: "쿼크 그룹웨어",
  latin: "zorvik",
  insidePhrase: "항목 대조",
}
const WORDLIST = [
  "# 시험용 합성 목록",
  W.hangul,
  W.multi,
  "",
  W.latin,
  W.insidePhrase,
].join("\n")

let root
// 바깥 git 설정을 읽지 않게 — os.devNull은 Windows에서 \\.\nul이라 git이 「Invalid argument」로 거부한다(docs/desktop-os/windows.md §4-1) → 빈 파일
const emptyGitConfig = join(
  mkdtempSync(join(tmpdir(), "guard-cfg-")),
  "gitconfig"
)
writeFileSync(emptyGitConfig, "")
const env = () => {
  const e = {
    ...process.env,
    GIT_CONFIG_GLOBAL: emptyGitConfig,
    GIT_CONFIG_NOSYSTEM: "1",
  }
  delete e.GUARD_WORDS
  delete e.GIT_DIR
  delete e.GIT_INDEX_FILE
  return e
}

function sh(cwd, cmd, args, input) {
  return execFileSync(cmd, args, { cwd, env: env(), encoding: "utf8", input })
}

function makeRepo(name, { list = true } = {}) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  sh(dir, "git", ["init", "-q", "-b", "main"])
  sh(dir, "git", ["config", "user.name", "guard test"])
  sh(dir, "git", ["config", "user.email", ["guard", "example.com"].join("@")])
  sh(dir, "git", ["config", "commit.gpgsign", "false"])
  if (list)
    sh(dir, "git", ["config", "guard.wordlist", join(root, "words.txt")])
  return dir
}

function write(dir, rel, content) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true })
  writeFileSync(join(dir, rel), content)
}

function commit(dir, rel, content, message) {
  write(dir, rel, content)
  sh(dir, "git", ["add", "--", rel])
  sh(dir, "git", ["commit", "-q", "--no-verify", "-m", message])
  return sh(dir, "git", ["rev-parse", "HEAD"]).trim()
}

function guard(cwd, args, { input, extraEnv = {} } = {}) {
  const r = spawnSync(process.execPath, [GUARD, ...args], {
    cwd,
    env: { ...env(), ...extraEnv },
    encoding: "utf8",
    input,
  })
  return { code: r.status, out: r.stdout + r.stderr }
}

/** 출력에 합성 금지어가 하나도 찍히지 않았는지 */
function assertNoWordLeak(out) {
  const text = out.normalize("NFC").toLowerCase()
  for (const w of Object.values(W)) {
    assert.ok(!text.includes(w.toLowerCase()), "출력에 걸린 낱말이 찍힘")
  }
}

function stagedRepo(name, files) {
  const dir = makeRepo(name)
  for (const [rel, content] of Object.entries(files)) write(dir, rel, content)
  sh(dir, "git", ["add", "-A"])
  return dir
}

before(() => {
  root = mkdtempSync(join(tmpdir(), "guard-test-"))
  writeFileSync(join(root, "words.txt"), WORDLIST)
})
after(() => rmSync(root, { recursive: true, force: true }))

describe("G-1 · G-2 pre-commit(--staged)", () => {
  test("G-1 스테이징한 내용의 금지어 → 실패 · 파일:줄만 찍음", () => {
    const dir = stagedRepo("g1", { "notes.txt": `첫 줄\n앞 ${W.hangul} 뒤\n` })
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 1)
    assert.match(r.out, /notes\.txt:2 · 금지어/)
    assertNoWordLeak(r.out)
  })

  test("G-2 파일 경로 이름의 금지어(NFD 한글) → 실패 · 경로는 가려 찍음", () => {
    const dir = stagedRepo("g2", {
      [`docs/${W.hangul.normalize("NFD")}-memo.txt`]: "깨끗한 글\n",
    })
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 1)
    assert.match(r.out, /docs\/\[가림\]-memo\.txt\(경로\) · 금지어/)
    assertNoWordLeak(r.out)
  })

  test("여러 낱말 항목은 사이 공백 0개도 잡는다", () => {
    const dir = stagedRepo("multi", {
      "a.md": `${W.multi.replace(" ", "")} 소개\n`,
    })
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 1)
    assert.match(r.out, /a\.md:1 · 금지어/)
  })

  test("바이너리 파일은 건너뛰고 건너뛴 수를 적는다", () => {
    const bin = Buffer.concat([
      Buffer.from([0, 1, 2, 0]),
      Buffer.from(W.hangul),
    ])
    const dir = stagedRepo("bin", { "img.bin": bin, "ok.txt": "깨끗\n" })
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 0)
    assert.match(r.out, /바이너리 1개 건너뜀/)
  })

  test("비밀(gitleaks) → 실패 · 값은 찍지 않음", () => {
    const key = "AK" + "IA" + "QX7Z4WJ2NB5RTK6M"
    const dir = stagedRepo("secret", {
      "config.ts": `export const k = "${key}"\n`,
    })
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 1)
    assert.match(r.out, /config\.ts:1 · 비밀\(/)
    assert.ok(!r.out.includes(key), "비밀 값이 찍힘")
  })
})

describe("G-3 commit-msg(--message)", () => {
  test("NFD로 쓴 한글 금지어 → 실패", () => {
    const dir = makeRepo("g3")
    write(dir, "msg.txt", `기능 더함\n\n${W.hangul.normalize("NFD")} 연동\n`)
    const r = guard(dir, ["--message", "msg.txt"])
    assert.equal(r.code, 1)
    assert.match(r.out, /커밋 메시지:3 · 금지어/)
    assertNoWordLeak(r.out)
  })

  test("git이 지우는 주석 줄 · 가위 줄 아래는 보지 않는다", () => {
    const dir = makeRepo("g3b")
    const scissors = "# ------------------------ >8 ------------------------"
    write(
      dir,
      "msg.txt",
      `깨끗한 메시지\n# ${W.hangul}\n${scissors}\n${W.latin}\n`
    )
    const r = guard(dir, ["--message", "msg.txt"])
    assert.equal(r.code, 0, r.out)
  })
})

describe("G-4 · G-5 pre-push(--push)", () => {
  test("G-4 브랜치 이름의 금지어 → 실패 · 이름은 가려 찍음", () => {
    const dir = makeRepo("g4")
    const sha = commit(dir, "a.txt", "깨끗\n", "처음")
    const ref = `refs/heads/fix-${W.latin}`
    const r = guard(dir, ["--push", "origin", "unused"], {
      input: `${ref} ${sha} ${ref} ${ZERO}\n`,
    })
    assert.equal(r.code, 1)
    assert.match(r.out, /ref refs\/heads\/fix-\[가림\] · 금지어/)
    assertNoWordLeak(r.out)
  })

  test("G-5 새 브랜치 첫 push · 여러 커밋 중 가운데에만 위반 → 실패 · 가운데 커밋만 가리킴", () => {
    const remote = join(root, "g5-remote.git")
    sh(root, "git", ["init", "-q", "--bare", "-b", "main", remote])
    const dir = makeRepo("g5")
    sh(dir, "git", ["remote", "add", "origin", remote])
    commit(dir, "base.txt", "바탕\n", "바탕")
    sh(dir, "git", ["push", "-q", "--no-verify", "origin", "main"])
    sh(dir, "git", ["switch", "-q", "-c", "feat"])
    const c1 = commit(dir, "one.txt", "하나\n", "하나")
    const c2 = commit(dir, "two.txt", `둘 ${W.hangul}\n`, "둘")
    const c3 = commit(dir, "three.txt", "셋\n", "셋")
    const r = guard(dir, ["--push", "origin", remote], {
      input: `refs/heads/feat ${c3} refs/heads/feat ${ZERO}\n`,
    })
    assert.equal(r.code, 1)
    assert.match(r.out, /본 커밋 3개/)
    assert.match(
      r.out,
      new RegExp(`커밋 ${c2.slice(0, 7)} two\\.txt:1 · 금지어`)
    )
    assert.ok(
      !r.out.includes(c1.slice(0, 7)) && !r.out.includes(c3.slice(0, 7))
    )
    assertNoWordLeak(r.out)
  })

  test("이미 있는 브랜치에 깨끗한 커밋만 → 통과", () => {
    const remote = join(root, "clean-remote.git")
    sh(root, "git", ["init", "-q", "--bare", "-b", "main", remote])
    const dir = makeRepo("clean")
    sh(dir, "git", ["remote", "add", "origin", remote])
    const c0 = commit(dir, "a.txt", "하나\n", "하나")
    sh(dir, "git", ["push", "-q", "--no-verify", "origin", "main"])
    const c1 = commit(dir, "b.txt", "둘\n", "둘")
    const r = guard(dir, ["--push", "origin", remote], {
      input: `refs/heads/main ${c1} refs/heads/main ${c0}\n`,
    })
    assert.equal(r.code, 0, r.out)
    assert.match(r.out, /본 커밋 1개/)
  })
})

describe("G-6 작성자 메일(D-109)", () => {
  // 합성 개인 메일 — 실행할 때 이어 붙임(레포에 메일 꼴을 적지 않음)
  const personal = ["someone", "mail-provider.kr"].join("@")

  test("G-6a 스테이징 — 이 레포 작성자 메일이 noreply가 아니면 실패 · 값은 찍지 않음", () => {
    const dir = stagedRepo("id6a", { "a.txt": "깨끗\n" })
    sh(dir, "git", ["config", "user.email", personal])
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 1)
    assert.match(r.out, /git 설정 작성자 · 작성자 메일이 noreply가 아님/)
    assert.ok(!r.out.includes(personal), "출력에 메일이 찍힘")
  })

  test("G-6b push — 개인 메일로 만든 커밋 하나만 가리킴 · 값은 찍지 않음", () => {
    const remote = join(root, "id6b-remote.git")
    sh(root, "git", ["init", "-q", "--bare", "-b", "main", remote])
    const dir = makeRepo("id6b")
    sh(dir, "git", ["remote", "add", "origin", remote])
    const c0 = commit(dir, "a.txt", "하나\n", "하나")
    sh(dir, "git", ["push", "-q", "--no-verify", "origin", "main"])
    sh(dir, "git", ["config", "user.email", personal])
    const c1 = commit(dir, "b.txt", "둘\n", "둘")
    sh(dir, "git", ["config", "user.email", ["guard", "example.com"].join("@")])
    const c2 = commit(dir, "c.txt", "셋\n", "셋")
    const r = guard(dir, ["--push", "origin", remote], {
      input: `refs/heads/main ${c2} refs/heads/main ${c0}\n`,
    })
    assert.equal(r.code, 1)
    assert.match(
      r.out,
      new RegExp(`커밋 ${c1.slice(0, 7)} 작성자 · 작성자 메일이 noreply가 아님`)
    )
    assert.ok(!r.out.includes(c2.slice(0, 7)))
    assert.ok(!r.out.includes(personal), "출력에 메일이 찍힘")
  })

  test("GitHub noreply는 통과", () => {
    const dir = stagedRepo("id6c", { "a.txt": "깨끗\n" })
    sh(dir, "git", [
      "config",
      "user.email",
      ["1+someone", "users.noreply.github.com"].join("@"),
    ])
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 0, r.out)
  })
})

describe("G-5 CI(--ci)", () => {
  /** 원격(bare)에 main과 새 브랜치를 올리고, actions/checkout(fetch-depth 0)처럼 원격 추적 브랜치가 있는 사본을 만든다 */
  function ciSetup(name) {
    const remote = join(root, `${name}-remote.git`)
    sh(root, "git", ["init", "-q", "--bare", "-b", "main", remote])
    const dev = makeRepo(`${name}-dev`)
    sh(dev, "git", ["remote", "add", "origin", remote])
    const base = commit(dev, "base.txt", "바탕\n", "바탕")
    sh(dev, "git", ["push", "-q", "--no-verify", "origin", "main"])
    sh(dev, "git", ["switch", "-q", "-c", "feat"])
    const c1 = commit(dev, "one.txt", "하나\n", "하나")
    const c2 = commit(dev, "two.txt", "둘\n", `둘 ${W.latin}`)
    const c3 = commit(dev, "three.txt", "셋\n", "셋")
    sh(dev, "git", ["push", "-q", "--no-verify", "origin", "feat"])
    const ci = join(root, `${name}-ci`)
    sh(root, "git", ["clone", "-q", "--no-checkout", remote, ci])
    sh(ci, "git", ["config", "guard.wordlist", join(root, "words.txt")])
    return { ci, base, c1, c2, c3 }
  }

  test("새 브랜치 첫 push(before가 0) · 가운데 커밋 메시지에만 위반 → 실패 · 브랜치 커밋 셋만 봄", () => {
    const { ci, c2, c3 } = ciSetup("ci1")
    const r = guard(ci, [
      "--ci",
      "--before",
      ZERO,
      "--after",
      c3,
      "--ref",
      "feat",
    ])
    assert.equal(r.code, 1)
    assert.match(r.out, /본 커밋 3개/)
    assert.match(r.out, new RegExp(`커밋 ${c2.slice(0, 7)} 메시지:1 · 금지어`))
    assertNoWordLeak(r.out)
  })

  test("앞 커밋이 있는 push · 범위 안 가운데 위반 → 실패(마지막 커밋만 보지 않음)", () => {
    const { ci, c1, c3 } = ciSetup("ci2")
    const r = guard(ci, [
      "--ci",
      "--before",
      c1,
      "--after",
      c3,
      "--ref",
      "feat",
    ])
    assert.equal(r.code, 1)
    assert.match(r.out, /본 커밋 2개/)
  })

  test("깨끗한 범위 → 통과", () => {
    const { ci, c2, c3 } = ciSetup("ci3")
    const r = guard(ci, [
      "--ci",
      "--before",
      c2,
      "--after",
      c3,
      "--ref",
      "feat",
    ])
    assert.equal(r.code, 0, r.out)
  })

  test("기본 브랜치의 첫 push(원격 브랜치가 그것 하나) → 그 브랜치 커밋 전부", () => {
    const remote = join(root, "ci4-remote.git")
    sh(root, "git", ["init", "-q", "--bare", "-b", "main", remote])
    const dev = makeRepo("ci4-dev")
    sh(dev, "git", ["remote", "add", "origin", remote])
    commit(dev, "a.txt", "하나\n", "하나")
    const tip = commit(dev, "b.txt", "둘\n", "둘")
    sh(dev, "git", ["push", "-q", "--no-verify", "origin", "main"])
    const ci = join(root, "ci4-ci")
    sh(root, "git", ["clone", "-q", "--no-checkout", remote, ci])
    sh(ci, "git", ["config", "guard.wordlist", join(root, "words.txt")])
    const r = guard(ci, [
      "--ci",
      "--before",
      ZERO,
      "--after",
      tip,
      "--ref",
      "main",
    ])
    assert.equal(r.code, 0, r.out)
    assert.match(r.out, /본 커밋 2개/)
  })

  test("CI는 GUARD_WORDS 환경 변수의 목록을 쓴다", () => {
    const { ci, c3 } = ciSetup("ci5")
    sh(ci, "git", ["config", "--unset", "guard.wordlist"])
    const r = guard(
      ci,
      ["--ci", "--before", ZERO, "--after", c3, "--ref", "feat"],
      {
        extraEnv: { GUARD_WORDS: `${W.latin}\n` },
      }
    )
    assert.equal(r.code, 1)
  })
})

describe("G-6 목록 없음 = 실패", () => {
  test("환경 변수도 git config도 없음 → 실패(통과 아님)", () => {
    const dir = stagedRepo("g6", {})
    sh(dir, "git", ["config", "--unset", "guard.wordlist"])
    write(dir, "ok.txt", "깨끗\n")
    sh(dir, "git", ["add", "-A"])
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 2)
    assert.match(r.out, /금지어 목록이 없습니다/)
  })

  test("CI 비밀 값이 빈 문자열 · git config 없음 → 실패", () => {
    const dir = makeRepo("g6b", { list: false })
    const sha = commit(dir, "a.txt", "깨끗\n", "처음")
    const r = guard(
      dir,
      ["--ci", "--before", ZERO, "--after", sha, "--ref", "main"],
      {
        extraEnv: { GUARD_WORDS: "" },
      }
    )
    assert.equal(r.code, 2)
  })

  test("목록 파일에 주석 · 빈 줄뿐 → 실패", () => {
    const dir = makeRepo("g6c", { list: false })
    write(root, "empty-words.txt", "# 주석만\n\n")
    sh(dir, "git", ["config", "guard.wordlist", join(root, "empty-words.txt")])
    write(dir, "m.txt", "메시지\n")
    const r = guard(dir, ["--message", "m.txt"])
    assert.equal(r.code, 2)
    assert.match(r.out, /비어 있습니다/)
  })
})

describe("G-7 평범한 낱말은 막지 않는다", () => {
  test("허용 문구 · 시나리오 이름 · 테마 이름 · 라틴 낱말 경계", () => {
    const dir = makeRepo("g7")
    const text = [
      "## 지원 공고 항목 대조표", // 금지어 「항목 대조」를 품지만 허용 문구
      "화면 표시: 지원자 개인 데모",
      "virtual-shared-office · darren",
      `un${W.latin}ed 와 ${W.latin}ian 은 다른 영단어`, // 라틴 금지어가 낱말 경계 없이 낀 것
    ].join("\n")
    write(dir, "msg.txt", text)
    const r = guard(dir, ["--message", "msg.txt"])
    assert.equal(r.code, 0, r.out)
  })

  test("허용 문구 밖의 같은 낱말 · 라틴 낱말 경계 · camelCase 경계는 막는다", () => {
    const dir = makeRepo("g7b")
    const cap = W.latin[0].toUpperCase() + W.latin.slice(1)
    write(
      dir,
      "msg.txt",
      `${W.insidePhrase}\n${W.latin}_config\nuse${cap}Client\n`
    )
    const r = guard(dir, ["--message", "msg.txt"])
    assert.equal(r.code, 1)
    for (const n of [1, 2, 3])
      assert.match(r.out, new RegExp(`커밋 메시지:${n} · 금지어`))
  })
})

describe("G-8 절대 경로 · 이메일 · 전화번호", () => {
  const home = ["", "Us" + "ers", "someone", "work"].join("/")
  const linuxHome = ["", "ho" + "me", "someone", "src"].join("/")
  const win = ["C:", "Us" + "ers", "someone"].join("\\")
  const wsl = "\\\\" + "ws" + "l$\\Ubuntu\\x"
  const email = ["someone", "mail" + ".co.kr"].join("@")
  const mobile = ["010", "1234", "5678"].join("-")
  const landline = ["02", "345", "6789"].join("-")
  const intl = "+82 10 " + ["1234", "5678"].join(" ")

  const cases = [
    ["맥 홈", home, "절대 경로"],
    ["리눅스 홈", linuxHome, "절대 경로"],
    ["Windows 사용자 폴더", win, "절대 경로"],
    ["WSL 공유", wsl, "절대 경로"],
    ["이메일", email, "이메일"],
    ["휴대폰", mobile, "전화"],
    ["휴대폰(구분자 없음)", mobile.replaceAll("-", ""), "전화"],
    ["지역 번호", landline, "전화"],
    ["국가 번호", intl, "전화"],
  ]
  for (const [name, value, kind] of cases) {
    test(`${name} → 실패(${kind})`, () => {
      const dir = stagedRepo(`g8-${cases.findIndex((c) => c[0] === name)}`, {
        "a.txt": `값: ${value}\n`,
      })
      const r = guard(dir, ["--staged"])
      assert.equal(r.code, 1, r.out)
      assert.match(r.out, new RegExp(`a\\.txt:1 · ${kind}`))
    })
  }

  test("예시 도메인 · 커밋 꼬리말 메일 · URL 속 /home/ · 판 번호는 통과", () => {
    const allowed = [
      ["dev", "example" + ".com"].join("@"),
      ["no" + "reply", "anthropic" + ".com"].join("@"),
      ["12345+someone", "users.noreply.github" + ".com"].join("@"),
      "https://example.org/home/page",
      "react@19.2.8 · @tanstack/react-query@5.108.7",
      "0.0101234567 · v2026.12.17",
    ]
    const dir = stagedRepo("g8-ok", { "ok.txt": allowed.join("\n") + "\n" })
    const r = guard(dir, ["--staged"])
    assert.equal(r.code, 0, r.out)
  })
})

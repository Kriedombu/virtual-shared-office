// 갱신 자격 보관 단위 시험 — 가짜 safeStorage(DT-30 - DT-33 · 정할 것 8번)
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { BASIC_TEXT, createCredentialStore } from "../src/credential.js"
import { CREDENTIAL_FILE } from "../src/values.js"

const CRED = "Zq3_-".padEnd(43, "x")
const dirs = /** @type {string[]} */ ([])
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** 가짜 보안 저장소 — 뒤집은 글을 「암호문」으로(원문이 파일에 그대로 남지 않는지 볼 수 있게) */
function fakeSafe({
  available = true,
  reEncrypt = false,
  broken = false,
} = {}) {
  return {
    available,
    async isAsyncEncryptionAvailable() {
      return this.available
    },
    /** @param {string} s */
    async encryptStringAsync(s) {
      return Buffer.from(`enc:${[...s].reverse().join("")}`)
    },
    /** @param {Buffer} b */
    async decryptStringAsync(b) {
      if (broken) throw new Error("bad")
      const s = b.toString()
      return {
        shouldReEncrypt: reEncrypt,
        result: [...s.slice(4)].reverse().join(""),
      }
    },
  }
}

/** @param {import("../src/credential.js").SafeStorageLike} [safe] */
function setup(safe = fakeSafe()) {
  const dir = mkdtempSync(join(tmpdir(), "vso-desktop-unit-"))
  dirs.push(dir)
  /** @type {string[]} */
  const events = []
  const store = createCredentialStore({
    dir,
    safeStorage: safe,
    log: (e) => events.push(e),
  })
  return { dir, file: join(dir, CREDENTIAL_FILE), store, events, safe }
}

describe("보안 저장소를 쓸 수 있을 때", () => {
  it("암호문만 파일에 · 꺼내면 원문 · 지우면 없음", async () => {
    const t = setup()
    expect(await t.store.save(CRED)).toBe(true)
    expect(readFileSync(t.file, "utf8")).not.toContain(CRED)
    const again = createCredentialStore({
      dir: t.dir,
      safeStorage: fakeSafe(),
      log: () => {},
    })
    expect(await again.load()).toBe(CRED)
    await t.store.clear()
    expect(existsSync(t.file)).toBe(false)
    expect(await again.load()).toBeNull()
    expect(t.events).toEqual(["credential-saved", "credential-cleared"])
  })
  it("다시 암호화하라면 다시 씀", async () => {
    const safe = fakeSafe({ reEncrypt: true })
    let writes = 0
    const encrypt = safe.encryptStringAsync.bind(safe)
    safe.encryptStringAsync = async (s) => {
      writes += 1
      return encrypt(s)
    }
    const t = setup(safe)
    await t.store.save(CRED)
    expect(await t.store.load()).toBe(CRED)
    expect(writes).toBe(2)
    expect(readFileSync(t.file, "utf8")).not.toContain(CRED)
    expect(t.events.at(-1)).toBe("credential-loaded")
  })
  it("풀 수 없는 암호문은 지우고 null", async () => {
    const t = setup(fakeSafe({ broken: true }))
    writeFileSync(t.file, "garbage")
    expect(await t.store.load()).toBeNull()
    expect(existsSync(t.file)).toBe(false)
    expect(t.events).toEqual(["credential-unreadable"])
  })
})

describe("보안 저장소를 쓸 수 없을 때(DT-33)", () => {
  it("메모리에만 · 파일 없음 · 같은 프로세스에서는 꺼냄 · 새 프로세스(새 store)는 없음", async () => {
    const t = setup(fakeSafe({ available: false }))
    expect(await t.store.save(CRED)).toBe(false)
    expect(existsSync(t.file)).toBe(false)
    expect(await t.store.load()).toBe(CRED)
    const fresh = createCredentialStore({
      dir: t.dir,
      safeStorage: fakeSafe({ available: false }),
      log: () => {},
    })
    expect(await fresh.load()).toBeNull()
    expect(t.events).toEqual(["credential-memory-only"])
  })
  it("쓸 수 있다가 없어지면 남은 암호문을 지움", async () => {
    const safe = fakeSafe()
    const t = setup(safe)
    await t.store.save(CRED)
    safe.available = false
    await t.store.save(CRED)
    expect(existsSync(t.file)).toBe(false)
  })
  it("저장소 이름이 basic_text(소스에 박힌 키)면 isAsyncEncryptionAvailable이 참이어도 쓸 수 없음으로", async () => {
    const t = setup({
      ...fakeSafe(),
      getSelectedStorageBackend: () => BASIC_TEXT,
    })
    expect(await t.store.save(CRED)).toBe(false)
    expect(existsSync(t.file)).toBe(false)
    expect(t.events).toEqual(["credential-memory-only"])
  })
  it("다른 저장소 이름(Secret Service 등)이면 씀 · 이름을 알리지 않는 Electron도 씀", async () => {
    for (const safe of [
      { ...fakeSafe(), getSelectedStorageBackend: () => "gnome_libsecret" },
      fakeSafe(),
    ]) {
      const t = setup(safe)
      expect(await t.store.save(CRED)).toBe(true)
      expect(existsSync(t.file)).toBe(true)
    }
  })
  it("getSelectedStorageBackend가 던지면 쓸 수 없음으로", async () => {
    const t = setup({
      ...fakeSafe(),
      getSelectedStorageBackend: () => {
        throw new Error("x")
      },
    })
    expect(await t.store.save(CRED)).toBe(false)
  })
  it("isAsyncEncryptionAvailable이 던지면 쓸 수 없음으로", async () => {
    const t = setup({
      ...fakeSafe(),
      async isAsyncEncryptionAvailable() {
        throw new Error("no keychain")
      },
    })
    expect(await t.store.save(CRED)).toBe(false)
    expect(existsSync(t.file)).toBe(false)
  })
})

// 갱신 자격을 운영체제 보안 저장소로 — safeStorage 비동기 API(D-010 5번 · 동기 API는 지원 중단 예고 · 판정 표 12 DT-30 - DT-34)
// - 암호문만 앱 데이터 폴더의 파일 하나에(원문은 디스크 · 렌더러 저장소 · 기록에 두지 않음 — DT-31)
// - 단말 토큰은 여기 두지 않는다(렌더러 메모리에만 — kiosk terminal.ts)
// - 보안 저장소를 쓸 수 없으면 메인 프로세스 메모리에만(디스크 · sessionStorage로 물러서지 않음 — DT-33 · 정할 것 8번): 렌더러가 죽어 다시 떠도 이어지고, 앱을 다시 띄우면 K-1
// - 쓸 수 있는지는 부를 때마다 묻는다(시험이 메인 프로세스에서 safeStorage를 바꿔 「쓸 수 없음」을 넣는다)
// safeStorage는 받아 쓴다(단위 시험이 가짜를 넣음 — test/credential.test.js)
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { CREDENTIAL_FILE } from "./values.js"

/**
 * @typedef {{
 *   isAsyncEncryptionAvailable(): Promise<boolean>,
 *   encryptStringAsync(plain: string): Promise<Buffer>,
 *   decryptStringAsync(encrypted: Buffer): Promise<{ shouldReEncrypt: boolean, result: string }>,
 * }} SafeStorageLike
 */

/**
 * @param {{ dir: string, safeStorage: SafeStorageLike, log: (event: string, data?: Record<string, unknown>) => void }} o
 */
export function createCredentialStore({ dir, safeStorage, log }) {
  const file = join(dir, CREDENTIAL_FILE)
  /** @type {string | undefined} 보안 저장소를 쓸 수 없을 때만 — 메인 프로세스 메모리 */
  let memory

  const available = async () => {
    try {
      return (await safeStorage.isAsyncEncryptionAvailable()) === true
    } catch {
      return false
    }
  }
  const removeFile = () => rm(file, { force: true })

  /** @param {string} value */
  const writeCipher = async (value) => {
    const cipher = await safeStorage.encryptStringAsync(value)
    await mkdir(dir, { recursive: true })
    const tmp = `${file}.tmp`
    await writeFile(tmp, cipher, { mode: 0o600 })
    await rename(tmp, file)
  }

  return {
    /** 저장 — 보안 저장소에 두면 true · 메모리에만 두면 false
     * @param {string} value */
    async save(value) {
      if (!(await available())) {
        memory = value
        await removeFile()
        log("credential-memory-only")
        return false
      }
      memory = undefined
      await writeCipher(value)
      log("credential-saved")
      return true
    },
    /** 꺼내기 — 없거나 풀 수 없으면 null(풀 수 없는 암호문은 지움)
     * @returns {Promise<string | null>} */
    async load() {
      if (memory !== undefined) return memory
      if (!(await available())) return null
      /** @type {Buffer} */
      let cipher
      try {
        cipher = await readFile(file)
      } catch {
        return null
      }
      try {
        const { result, shouldReEncrypt } =
          await safeStorage.decryptStringAsync(cipher)
        if (shouldReEncrypt) await writeCipher(result)
        log("credential-loaded")
        return result
      } catch {
        await removeFile()
        log("credential-unreadable")
        return null
      }
    },
    /** 지우기 — 메모리 · 파일 모두 */
    async clear() {
      memory = undefined
      await removeFile()
      log("credential-cleared")
      return true
    },
  }
}

// 묶음 설정 — Electron Forge(판정 표 12 사람이 정할 것 1번 — 묶는 도구 · D-029 권고대로) · 서명 · 공증 없음(플랜 526-527행)
// - 묶은 앱이 읽는 허용 출처: 묶을 때 환경 변수 VSO_DESKTOP_KIOSK_URL(https 출처 하나 · loopback 아님 — 정할 것 2번 · DT-23b)을
//   build-config.json(`kioskUrl`)으로 앱 안(asar)에 넣는다. 개발 실행의 VSO_KIOSK_URL과 다른 길이다. 틀리면 묶지 않는다
// - Fuses(DT-24 · 정할 것 10번): 묶을 때 FusesPlugin이 실행 파일에 건다 · 승인 값은 아래 APPROVED_FUSES 한 곳(검사 test/fuses.mjs가 같은 값을 읽음)
// - 묶음 갈래 둘(VSO_DESKTOP_PACK): release(배포판 — 승인 값 그대로) · test(묶은 앱 시험 — `nodeCliInspect` 하나만 켬).
//   Playwright `_electron`은 메인 프로세스에 Node 검사기(--inspect)로 붙어 그 Fuse가 꺼져 있으면 띄우지 못한다(검증 기록 12 §14)
// - 앱에 넣는 것: package.json · src/ 만(시험 · 설정 · node_modules를 넣지 않음 — 실행 의존이 없다)
import { FuseV1Options, FuseVersion } from "@electron/fuses"
import { MakerZIP } from "@electron-forge/maker-zip"
import { FusesPlugin } from "@electron-forge/plugin-fuses"
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseKioskOrigin } from "./src/policy.js"

const { productName } = JSON.parse(
  readFileSync(join(import.meta.dirname, "package.json"), "utf8")
)

/** 승인 값(정할 것 10번 — 권고대로) — 이름은 `@electron/fuses read`가 찍는 이름 */
export const APPROVED_FUSES = /** @type {const} */ ({
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  GrantFileProtocolExtraPrivileges: false,
  OnlyLoadAppFromAsar: true,
  EnableEmbeddedAsarIntegrityValidation: true,
})

/** 묶은 앱 시험 갈래가 배포판과 다른 Fuse — 이 하나뿐(검증 기록 12 §14) */
export const TEST_ONLY_FUSES = /** @type {const} */ ({
  EnableNodeCliInspectArguments: true,
})

/** 묶음 갈래 — release(기본) · test */
export const PACK = process.env.VSO_DESKTOP_PACK === "test" ? "test" : "release"

/** 묶은 앱이 놓이는 곳(git이 무시하는 dist-*) */
export const OUT_DIR = `dist-pack/${PACK}`

const fuses = { ...APPROVED_FUSES, ...(PACK === "test" ? TEST_ONLY_FUSES : {}) }

/**
 * 묶은 앱에 넣을 build-config.json 글 — 묶은 앱의 허용 출처 꼴(https · loopback 아님 · 출처만)이 아니면 던진다(DT-2 · DT-23b)
 * @param {string | undefined} raw
 */
export function buildConfigJson(raw) {
  const parsed = parseKioskOrigin(raw, { packaged: true })
  if (!parsed.ok)
    throw new Error(
      `VSO_DESKTOP_KIOSK_URL이 묶은 앱의 허용 출처 꼴이 아닙니다(${parsed.reason}) — https 출처 하나(loopback 아님)`
    )
  return `${JSON.stringify({ kioskUrl: parsed.origin })}\n`
}

export default {
  outDir: OUT_DIR,
  packagerConfig: {
    asar: true,
    prune: false,
    ignore: (/** @type {string} */ p) =>
      p !== "" &&
      p !== "/package.json" &&
      p !== "/src" &&
      !p.startsWith("/src/"),
  },
  hooks: {
    // 앱 폴더를 옮겨 적은 뒤 · asar로 묶기 전 — 허용 출처를 넣는다(asar 무결성 해시에 들어감)
    packageAfterCopy: async (
      /** @type {unknown} */ _config,
      /** @type {string} */ buildPath
    ) => {
      writeFileSync(
        join(buildPath, "build-config.json"),
        buildConfigJson(process.env.VSO_DESKTOP_KIOSK_URL)
      )
    },
    // 묶은 뒤 — Fuse를 뒤집어 서명이 깨진 Electron Framework만 ad-hoc(신원 없음 — 서명 · 공증이 아님)으로 다시 서명하고 확인한다.
    // 앱 실행 파일은 Electron이 준 링커 서명 그대로 둔다 — 키체인 접근 허용이 그 해시에 묶여, 앱 코드만 바꿔 다시 묶어도 그대로다(DT-34)
    postPackage: async (
      /** @type {unknown} */ _config,
      /** @type {{ outputPaths: string[], platform: string }} */ {
        outputPaths,
        platform,
      }
    ) => {
      if (platform !== "darwin") return
      for (const out of outputPaths) {
        const framework = join(
          out,
          `${productName}.app/Contents/Frameworks/Electron Framework.framework`
        )
        execFileSync("codesign", ["--sign", "-", "--force", framework])
        execFileSync("codesign", ["--verify", "--strict", framework])
      }
    },
  },
  makers: [new MakerZIP({}, ["darwin"])],
  plugins: [
    new FusesPlugin({
      version: FuseVersion.V1,
      // 플러그인 기본(arm64 · 서명 설정 없음)은 Fuse를 뒤집은 뒤 앱 전체를 ad-hoc으로 다시 서명(--deep)한다 — 그런데 그 뒤에 packager가
      // Info.plist(asar 무결성 해시)와 app.asar를 쓰므로 봉인이 깨진다(codesign: 「invalid Info.plist」 · 보안 저장소가 암호화를 거절 —
      // 검증 기록 12 §13). 그래서 끄고, 묶은 뒤(postPackage) Fuse가 든 Electron Framework 하나만 ad-hoc으로 다시 서명한다
      resetAdHocDarwinSignature: false,
      [FuseV1Options.RunAsNode]: fuses.RunAsNode,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]:
        fuses.EnableNodeOptionsEnvironmentVariable,
      [FuseV1Options.EnableNodeCliInspectArguments]:
        fuses.EnableNodeCliInspectArguments,
      [FuseV1Options.GrantFileProtocolExtraPrivileges]:
        fuses.GrantFileProtocolExtraPrivileges,
      [FuseV1Options.OnlyLoadAppFromAsar]: fuses.OnlyLoadAppFromAsar,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]:
        fuses.EnableEmbeddedAsarIntegrityValidation,
    }),
  ],
}

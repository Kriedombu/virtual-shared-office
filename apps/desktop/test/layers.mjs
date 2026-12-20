// 층마다 다른 것 한 곳 — 사례(cases-*.mjs)는 이 층 객체(ctx)만 보고 a · b가 같은 단언을 함께 쓴다(판정 표 12 「층」 · DT-28)
// a(개발): 소스의 main · kiosk 미리 보기(http · 이 기계) — 허용 출처는 실행 때 환경 변수
// b(묶음): 묶은 앱(test 갈래) · 같은 kiosk 빌드를 https 미리 보기로 — 허용 출처는 묶을 때 넣은 PACKED_ORIGIN(바꿀 수 없음).
//   시험은 그 호스트를 이 기계의 시험 서버 포트로 돌리고(--host-resolver-rules) 시험 인증서 하나의 공개 키만 믿게 한다(실행 인자 — 앱에 들지 않음)
//   시험 인증서는 실행마다 openssl로 새로 만든다(레포 밖 임시 폴더 · 하루짜리)
import { execFileSync } from "node:child_process"
import { createHash, X509Certificate } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { createServer as createHttpServer } from "node:http"
import { createServer as createHttpsServer, request } from "node:https"
import { join } from "node:path"
import { KIOSK, load, startPreview } from "../../../scripts/lib/flow-env.mjs"
import { appPath, exePath } from "./fuses.mjs"
import { launchDev, launchPacked, tempDir } from "./harness.mjs"

/** 묶은 앱 시험 갈래 · 게이트의 배포판 묶음에 넣는 허용 출처(.test — 예약된 이름 · 밖에서 풀리지 않음) */
export const PACKED_ORIGIN = "https://kiosk.vso.test"
const PACKED_HOST = new URL(PACKED_ORIGIN).hostname

const proxyTo = (target) => ({
  "/api": { target, changeOrigin: true },
  "/mqtt": { target, ws: true, changeOrigin: true },
})

/** 서버 하나를 빈 포트(또는 정한 포트)에 — { port, stop } */
async function listen(server, port = 0) {
  await new Promise((ok, fail) => {
    server.once("error", fail)
    server.listen(port, "127.0.0.1", ok)
  })
  return {
    port: server.address().port,
    stop: () => new Promise((r) => server.close(r)),
  }
}

/** 층 a — 개발 실행 */
export async function devLayer(simUrl) {
  const preview = await startPreview(simUrl, { root: KIOSK })
  const urlOf = (port) => `http://127.0.0.1:${port}`
  return {
    L: /** @type {const} */ ("a"),
    kioskUrl: preview.url,
    /** @param {{ port?: number, userData?: string, env?: Record<string, string> }} [o] */
    launch: ({ port, userData, env } = {}) =>
      launchDev({
        kioskUrl: port === undefined ? preview.url : urlOf(port),
        userData,
        env,
      }),
    /** kiosk 미리 보기를 정한 포트에(처음엔 닿지 않던 주소가 뒤에 살아남 — DT-11) */
    startKiosk: (port) => startPreview(simUrl, { root: KIOSK, port }),
    /** CSP 머리글 없는 서버 — DT-19 */
    serve: (handler) => listen(createHttpServer(handler)),
    cspOf: async (path) =>
      (await fetch(`${preview.url}${path}`)).headers.get(
        "content-security-policy"
      ),
    /** 같은 서버 · 다른 호스트 이름(DT-15) */
    otherHost: () => preview.url.replace("127.0.0.1", "localhost"),
    stop: () => preview.stop(),
  }
}

/** 시험 인증서 — PACKED_HOST 하나(SAN) · EC P-256 · 1일 · 공개 키 SPKI sha256(base64) */
function testCertificate() {
  const dir = tempDir("cert")
  const cnf = join(dir, "req.cnf")
  writeFileSync(
    cnf,
    [
      "[req]",
      "distinguished_name=dn",
      "prompt=no",
      "x509_extensions=v3",
      "[dn]",
      `CN=${PACKED_HOST}`,
      "[v3]",
      `subjectAltName=DNS:${PACKED_HOST}`,
      "basicConstraints=critical,CA:FALSE",
      "extendedKeyUsage=serverAuth",
      "",
    ].join("\n")
  )
  // prettier-ignore
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "1",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"), "-config", cnf], { stdio: "pipe" })
  const key = readFileSync(join(dir, "key.pem"))
  const cert = readFileSync(join(dir, "cert.pem"))
  const spki = createHash("sha256")
    .update(
      new X509Certificate(cert).publicKey.export({
        type: "spki",
        format: "der",
      })
    )
    .digest("base64")
  return { key, cert, spki }
}

/** kiosk 빌드를 https 미리 보기로 — 같은 vite.config.ts(CSP 머리글 플러그인) · /api · /mqtt 프록시 */
async function startHttpsPreview(simUrl, { key, cert, port }) {
  const preview = await load("vite", "preview")
  const server = await preview({
    root: KIOSK,
    logLevel: "silent",
    preview: {
      port: port ?? 0,
      host: "127.0.0.1",
      strictPort: port !== undefined,
      https: { key, cert },
      // vite 미리 보기는 모르는 Host 머리글을 막는다(DNS 리바인딩 막음) — 시험 호스트 하나만 더함
      allowedHosts: [PACKED_HOST],
      proxy: proxyTo(simUrl),
    },
  })
  return {
    port: Number(new URL(server.resolvedUrls.local[0]).port),
    stop: () => server.close(),
  }
}

/** 층 b — 묶은 앱(test 갈래 — dist-pack/test) */
export async function packedLayer(simUrl) {
  const { key, cert, spki } = testCertificate()
  const preview = await startHttpsPreview(simUrl, { key, cert })
  const executablePath = exePath(appPath("test"))
  return {
    L: /** @type {const} */ ("b"),
    kioskUrl: PACKED_ORIGIN,
    /** @param {{ port?: number, userData?: string, env?: Record<string, string>, trustCert?: boolean }} [o] */
    launch: ({ port = preview.port, userData, env, trustCert = true } = {}) =>
      launchPacked({
        executablePath,
        origin: PACKED_ORIGIN,
        port,
        spki: trustCert ? spki : undefined,
        userData,
        env,
      }),
    startKiosk: (port) => startHttpsPreview(simUrl, { key, cert, port }),
    serve: (handler) => listen(createHttpsServer({ key, cert }, handler)),
    cspOf: (path) =>
      new Promise((ok, fail) => {
        const req = request(
          {
            host: "127.0.0.1",
            port: preview.port,
            path,
            servername: PACKED_HOST,
            headers: { host: PACKED_HOST },
            ca: cert,
          },
          (res) => {
            res.resume()
            ok(res.headers["content-security-policy"] ?? null)
          }
        )
        req.on("error", fail)
        req.end()
      }),
    otherHost: () => `https://127.0.0.1:${preview.port}`,
    stop: () => preview.stop(),
  }
}

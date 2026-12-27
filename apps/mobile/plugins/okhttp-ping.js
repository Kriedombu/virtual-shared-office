// 설정 플러그인 — Android 공용 OkHttpClient에 HTTP/2 ping을 건다(D-121)
// 까닭: React Native 기본 OkHttpClient는 시간 제한 · ping이 없고, 이쪽이 취소한 요청(fetch abort)은 연결을 버리지 않는다.
//   망이 끊겼다 돌아오면 죽은 HTTP/2 연결이 연결 풀에 「건강한」 연결로 남아, 전체 상태 요청(/api/state)을 다시 낼 때마다
//   그 연결에 실려 커널이 소켓을 포기할 때(약 370초)까지 「서버가 10초 넘게 응답하지 않습니다」를 되풀이했다(검증기록 15 §11)
// 고침: pingInterval — pong이 다음 ping 전에 오지 않으면 OkHttp가 연결을 닫아 그 위 요청은 망 오류로 끝나고 다음 요청은 새 연결로 간다
//   (OkHttp OkHttpClient.Builder.pingInterval — HTTP/2 · WebSocket 연결). 값은 MQTT Keep Alive와 같은 10초
// 바꿀 자리를 찾지 못하면 던진다 — 조용히 넘어가면 ping 없는 빌드가 나온다
const { withMainApplication } = require("expo/config-plugins")

const PING_SECONDS = 10
const MARK = "OkHttpClientProvider.setOkHttpClientFactory"
const IMPORTS = [
  "com.facebook.react.modules.network.OkHttpClientProvider",
  "java.util.concurrent.TimeUnit",
]

/** MainApplication.kt 글에 ping 공장을 넣는다 — super.onCreate() 바로 뒤(네트워크 모듈이 클라이언트를 만들기 전 · loadReactNative 앞) */
function addOkHttpPing(src) {
  if (src.includes(MARK)) return src
  const pkg = /^package [^\n]+\n/m
  if (!pkg.test(src))
    throw new Error("okhttp-ping: MainApplication.kt에 package 줄이 없습니다")
  const onCreate = /^([ \t]*)super\.onCreate\(\)\n/m
  const m = onCreate.exec(src)
  if (m === null)
    throw new Error(
      "okhttp-ping: MainApplication.kt에 super.onCreate() 줄이 없습니다"
    )
  const indent = m[1]
  const factory = [
    `${indent}${MARK} {`,
    `${indent}  OkHttpClientProvider.createClientBuilder(this)`,
    `${indent}    .pingInterval(${PING_SECONDS}L, TimeUnit.SECONDS)`,
    `${indent}    .build()`,
    `${indent}}`,
    "",
  ].join("\n")
  const imports = IMPORTS.filter((i) => !src.includes(`import ${i}\n`))
    .map((i) => `import ${i}\n`)
    .join("")
  return src
    .replace(pkg, (line) => `${line}\n${imports}`)
    .replace(onCreate, (line) => `${line}${factory}`)
}

function withOkHttpPing(config) {
  return withMainApplication(config, (cfg) => {
    if (cfg.modResults.language !== "kt")
      throw new Error(
        `okhttp-ping: MainApplication이 Kotlin이 아닙니다(${cfg.modResults.language})`
      )
    cfg.modResults.contents = addOkHttpPing(cfg.modResults.contents)
    return cfg
  })
}

module.exports = withOkHttpPing
module.exports.addOkHttpPing = addOkHttpPing
module.exports.PING_SECONDS = PING_SECONDS

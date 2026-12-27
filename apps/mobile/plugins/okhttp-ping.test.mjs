// Android 공용 OkHttpClient의 HTTP/2 ping(D-121) — 설정 플러그인이 MainApplication.kt에 ping 공장을 넣는지 · 앱 설정이 플러그인을 쓰는지
// 견본은 Expo SDK 58 prebuild가 만든 MainApplication.kt 그대로(2026-12-28) — SDK를 올려 꼴이 바뀌면 플러그인이 던져 빌드가 멈춘다
import { describe, expect, it } from "vitest"

import config from "../app.config.ts"
import plugin from "./okhttp-ping.js"

const SDK58 =
  "package com.kriedombu.virtualsharedoffice\n\nimport android.app.Application\nimport android.content.res.Configuration\n\nimport com.facebook.react.PackageList\nimport com.facebook.react.ReactApplication\nimport com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative\nimport com.facebook.react.ReactPackage\nimport com.facebook.react.ReactHost\nimport com.facebook.react.common.ReleaseLevel\nimport com.facebook.react.defaults.DefaultNewArchitectureEntryPoint\n\nimport expo.modules.ApplicationLifecycleDispatcher\nimport expo.modules.ExpoReactHostFactory\n\nclass MainApplication : Application(), ReactApplication {\n\n  override val reactHost: ReactHost by lazy {\n    ExpoReactHostFactory.getDefaultReactHost(\n      context = applicationContext,\n      packageList =\n        PackageList(this).packages.apply {\n          // Packages that cannot be autolinked yet can be added manually here, for example:\n          // add(MyReactNativePackage())\n        }\n    )\n  }\n\n  override fun onCreate() {\n    super.onCreate()\n    DefaultNewArchitectureEntryPoint.releaseLevel = try {\n      ReleaseLevel.valueOf(BuildConfig.REACT_NATIVE_RELEASE_LEVEL.uppercase())\n    } catch (e: IllegalArgumentException) {\n      ReleaseLevel.STABLE\n    }\n    loadReactNative(this)\n    ApplicationLifecycleDispatcher.onApplicationCreate(this)\n  }\n\n  override fun onConfigurationChanged(newConfig: Configuration) {\n    super.onConfigurationChanged(newConfig)\n    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)\n  }\n}\n"

describe("okhttp-ping 설정 플러그인(D-121)", () => {
  it("앱 설정이 플러그인을 쓴다 — 빼면 ping 없는 빌드가 나온다", () => {
    expect(config.plugins).toContain("./plugins/okhttp-ping.js")
  })

  it("super.onCreate() 바로 뒤 · loadReactNative 앞에 ping 공장을 넣는다", () => {
    const out = plugin.addOkHttpPing(SDK58)
    expect(plugin.PING_SECONDS).toBe(10)
    expect(out).toContain(".pingInterval(10L, TimeUnit.SECONDS)")
    expect(out).toContain("OkHttpClientProvider.createClientBuilder(this)")
    const onCreate = out.indexOf("super.onCreate()\n")
    const factory = out.indexOf("OkHttpClientProvider.setOkHttpClientFactory {")
    const load = out.indexOf("loadReactNative(this)")
    expect(onCreate).toBeGreaterThan(-1)
    expect(factory).toBeGreaterThan(onCreate)
    expect(load).toBeGreaterThan(factory)
    for (const i of [
      "import com.facebook.react.modules.network.OkHttpClientProvider\n",
      "import java.util.concurrent.TimeUnit\n",
    ])
      expect(out.split(i)).toHaveLength(2)
  })

  it("두 번 돌려도 한 번만 넣는다", () => {
    const once = plugin.addOkHttpPing(SDK58)
    expect(plugin.addOkHttpPing(once)).toBe(once)
  })

  it("바꿀 자리가 없으면 던진다 — 조용히 넘어가지 않음", () => {
    expect(() =>
      plugin.addOkHttpPing(SDK58.replace("super.onCreate()\n", ""))
    ).toThrow(/super\.onCreate/)
    expect(() =>
      plugin.addOkHttpPing(SDK58.replace(/^package [^\n]+\n/m, ""))
    ).toThrow(/package/)
  })
})

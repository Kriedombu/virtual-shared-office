// @vitest-environment happy-dom
// 판정 표 06 U-2 · U-3 · U-4 · U-5 · U-7 · U-8 · U-9 · U-14 — 부품 단위(React 시험 도구 · happy-dom — D-023의 판)
// 시험 자료의 글은 앱이 넘길 글을 흉내 낸 것(ui는 글을 품지 않음 — U-14). 크기 · 폭 · 초점은 부품 쪽(scripts/checks/check-ui.mjs)이 본다
import { act, cleanup, render, screen } from "@testing-library/react"
import { createRef } from "react"
import { afterEach, describe, expect, expectTypeOf, test, vi } from "vitest"
import {
  ActionDenied,
  CommandProgress,
  ConnectionNotice,
  DeviceMarker,
  FloorPlan,
  LiveStatTiles,
  OccupancyStatus,
  PlanSpot,
  SharedDemoAlert,
  SharedDemoPanel,
  SharedDemoStrip,
  SignInRequired,
  StateDot,
  retrySeconds,
  type DeviceMarkerProps,
  type LiveStat,
  type OccupancyShow,
  type SharedDemoPanelText,
  type SharedDemoText,
} from "./index.ts"

afterEach(cleanup)

const LIVE_ROLES =
  '[aria-live], [role="status"], [role="alert"], [role="log"], [role="marquee"], [role="timer"]'

describe("U-2 실시간 수치 카드(StatTiles 위)", () => {
  const stats = (power: number | null): LiveStat[] => [
    {
      id: "power",
      label: "전력 사용량",
      value: power,
      unit: "kW",
      lastSeen: "마지막 수신 오후 2:03:12",
    },
    {
      id: "pm",
      label: "미세먼지",
      value: 82,
      unit: "㎍/㎥",
      alert: "기준 넘음",
    },
    {
      id: "temp",
      label: "평균 온도",
      value: 23.5,
      unit: "℃",
      disconnected: "끊김",
      lastSeen: "마지막 수신 오후 2:01:40",
    },
  ]

  test("U-2 값 없음은 「—」 · 단위 · 마지막 수신 글 · 큰 수는 천 단위 쉼표", () => {
    const { container, rerender } = render(
      <LiveStatTiles label="관제 값" stats={stats(null)} />
    )
    const power = screen.getByText("전력 사용량").closest("li")
    expect(power?.textContent).toContain("—")
    expect(power?.textContent).toContain("마지막 수신 오후 2:03:12")
    rerender(<LiveStatTiles label="관제 값" stats={stats(12345.6)} />)
    expect(container.textContent).toContain("12,345.6")
    expect(container.textContent).toContain("kW")
  })

  test("U-2 앱 표지(data-*)는 묶음 루트에 남는다(데모 안내 둘러보기가 짚을 곳 — D-077)", () => {
    const { container } = render(
      <LiveStatTiles
        label="관제 값"
        stats={stats(1)}
        data-tour="live-refresh"
      />
    )
    const root = container.querySelector('[data-tour="live-refresh"]')
    expect(root).not.toBeNull()
    expect(root?.textContent).toContain("전력 사용량")
  })

  test("U-2 기준을 넘으면 경고 배지 — 아이콘 + 글(색만으로 말하지 않음)", () => {
    render(<LiveStatTiles label="관제 값" stats={stats(1)} />)
    const badge = screen
      .getByText("기준 넘음")
      .closest('[data-part="stat-alert"]')
    expect(badge?.getAttribute("data-tone")).toBe("warning")
    expect(badge?.querySelector("svg")).not.toBeNull()
  })

  test("U-2 끊긴 기기는 「끊김」과 마지막 수신 시각 · 값은 마지막 받은 그대로", () => {
    render(<LiveStatTiles label="관제 값" stats={stats(1)} />)
    const temp = screen.getByText("평균 온도").closest("li")
    expect(temp?.textContent).toContain("끊김")
    expect(temp?.textContent).toContain("마지막 수신 오후 2:01:40")
    expect(temp?.textContent).toContain("23.5")
  })

  test("U-2 1초마다 바뀌어도 라이브 영역이 없다(낭독을 쏟지 않음)", () => {
    const { container, rerender } = render(
      <LiveStatTiles label="관제 값" stats={stats(1)} />
    )
    for (let i = 2; i < 5; i++)
      rerender(<LiveStatTiles label="관제 값" stats={stats(i)} />)
    expect(container.querySelectorAll(LIVE_ROLES)).toHaveLength(0)
  })
})

describe("U-3 도면 위 기기 표시", () => {
  type Reported = DeviceMarkerProps["reported"]
  const plan = (
    reported: Reported,
    onPress = () => {},
    extra?: DeviceMarkerProps["extra"]
  ) => (
    <FloorPlan
      label="3층 도면"
      width={1200}
      height={800}
      drawing={<rect x={0} y={0} width={1200} height={800} />}
    >
      <PlanSpot x={300} y={200}>
        <DeviceMarker
          name="회의실 A 조명 1"
          reported={reported}
          onPress={onPress}
          extra={extra}
        />
      </PlanSpot>
    </FloorPlan>
  )

  test("U-3 배율 — 기본은 칸 너비(100%) · 1보다 크면 그만큼 넓힘 · 1 아래 · 숫자가 아니면 1", () => {
    const canvas = (scale?: number) => {
      cleanup()
      render(
        <FloorPlan
          label="3층 도면"
          width={1200}
          height={800}
          drawing={null}
          scale={scale}
        >
          {null}
        </FloorPlan>
      )
      return document.querySelector<HTMLElement>(
        '[data-part="floor-plan-canvas"]'
      )!.style.inlineSize
    }
    expect(canvas()).toBe("100%")
    expect(canvas(2.5)).toBe("250%")
    expect(canvas(0.5)).toBe("100%")
    expect(canvas(Number.NaN)).toBe("100%")
  })

  test("U-3 칸 높이 상한 — 넘긴 길이를 칸에 · 칸 안에서 스크롤 · 배율은 1 아래로 줄지 않음 · 없으면 상한 없음", () => {
    const cap = "calc(var(--kui-screen-h) - var(--kui-header-h))"
    const { container, rerender } = render(
      <FloorPlan
        label="3층 도면"
        width={1200}
        height={800}
        drawing={null}
        maxBlockSize={cap}
      >
        {null}
      </FloorPlan>
    )
    const box = () =>
      container.querySelector<HTMLElement>('[data-part="floor-plan"]')!
    expect(box().style.maxBlockSize).toBe(cap)
    expect(box().style.overflow).toBe("auto")
    expect(box().hasAttribute("data-capped")).toBe(true)
    expect(
      container.querySelector<HTMLElement>('[data-part="floor-plan-canvas"]')!
        .style.inlineSize
    ).toBe("100%")
    rerender(
      <FloorPlan label="3층 도면" width={1200} height={800} drawing={null}>
        {null}
      </FloorPlan>
    )
    expect(box().style.maxBlockSize).toBe("")
    expect(box().hasAttribute("data-capped")).toBe(false)
  })

  test("U-3 상태 점 모양 셋 — 채운 점 · 빈 점 · 줄표가 서로 다른 그림(색만으로 가르지 않음 · WCAG 1.4.1)", () => {
    const drawn = (dot: Reported["dot"]) => {
      cleanup()
      // 같은 tone으로 그려 색이 아니라 모양이 다른지 본다
      render(plan({ tone: "neutral", text: "상태", dot }))
      const svg = document.querySelector('[data-part="marker-dot"]')!
      expect(svg.getAttribute("data-dot")).toBe(dot)
      expect(svg.getAttribute("aria-hidden")).toBe("true")
      return svg.innerHTML
    }
    const shapes = new Set([drawn("filled"), drawn("hollow"), drawn("dash")])
    expect(shapes.size).toBe(3)
  })

  test("U-3 내보낸 StateDot은 기기 표시 안 점과 같은 그림(범례가 모양 · 색을 복제하지 않음)", () => {
    for (const dot of ["filled", "hollow", "dash"] as const) {
      cleanup()
      render(plan({ tone: "warning", text: "상태", dot }))
      const inMarker = document.querySelector(
        '[data-part="marker-dot"]'
      )!.outerHTML
      cleanup()
      render(<StateDot dot={dot} tone="warning" />)
      expect(
        document.querySelector('[data-part="marker-dot"]')!.outerHTML
      ).toBe(inMarker)
    }
  })

  test("U-3 기기가 보고한 상태만 그린다 — 점 + tone, 글은 표시 안에 없고 읽는 이름 「이름 보고 상태」와 툴팁에", () => {
    render(plan({ tone: "success", text: "켜짐", dot: "filled" }))
    const button = screen.getByRole("button", { name: "회의실 A 조명 1 켜짐" })
    const dot = button.querySelector('[data-part="marker-dot"]')
    expect(dot?.getAttribute("data-tone")).toBe("success")
    expect(dot?.getAttribute("data-dot")).toBe("filled")
    // 표시 폭을 줄이려고 글은 표시 안에 두지 않는다(D-034 6번)
    expect(button.textContent).toBe("")
  })

  test("U-3 덧표시 — 아이콘은 표시 안 칸에 · 글은 읽는 이름 끝에 · 없을 때도 같은 칸을 비워 둠(표시 폭 같음)", () => {
    render(
      plan({ tone: "neutral", text: "꺼짐", dot: "hollow" }, () => {}, {
        icon: <svg data-testid="fault-icon" />,
        text: "장애 주입 중",
      })
    )
    const withExtra = screen.getByRole("button", {
      name: "회의실 A 조명 1 꺼짐 장애 주입 중",
    })
    const slot = withExtra.querySelector('[data-part="marker-extra"]')
    expect(slot?.contains(screen.getByTestId("fault-icon"))).toBe(true)
    expect(slot?.getAttribute("aria-hidden")).toBe("true")
    expect(withExtra.hasAttribute("data-extra")).toBe(true)
    expect(withExtra.textContent).toBe("")
    cleanup()
    render(plan({ tone: "neutral", text: "꺼짐", dot: "hollow" }))
    const plain = screen.getByRole("button", { name: "회의실 A 조명 1 꺼짐" })
    const empty = plain.querySelector<HTMLElement>('[data-part="marker-extra"]')
    expect(empty).not.toBeNull()
    expect(empty?.childNodes).toHaveLength(0)
    expect(empty?.style.minInlineSize).toBe("var(--kui-space-4)")
    expect(plain.hasAttribute("data-extra")).toBe(false)
  })

  test("U-3 표시의 입력에는 명령 상태 자리가 없다 — 명령 결과로 덮을 길이 없음(형 · tsc가 판정)", () => {
    expectTypeOf<DeviceMarkerProps>().not.toHaveProperty("command")
    expectTypeOf<keyof DeviceMarkerProps>().toEqualTypeOf<
      "name" | "reported" | "icon" | "extra" | "onPress" | "isDisabled" | "ref"
    >()
    expectTypeOf<keyof DeviceMarkerProps["reported"]>().toEqualTypeOf<
      "tone" | "text" | "dot"
    >()
  })

  test("U-3 도면 좌표를 비율로 놓는다(크기 숫자 없이)", () => {
    const { container } = render(
      plan({ tone: "neutral", text: "꺼짐", dot: "hollow" })
    )
    const spot = container.querySelector<HTMLElement>('[data-part="plan-spot"]')
    expect(spot?.style.insetInlineStart).toBe("25%")
    expect(spot?.style.insetBlockStart).toBe("25%")
    // 오른쪽 끝 점도 표시 너비 그대로(남은 너비로 접히지 않음 — W2-7 · W2-8)
    expect(spot?.style.inlineSize).toBe("max-content")
    expect(
      container.querySelector('[role="group"]')?.getAttribute("aria-label")
    ).toBe("3층 도면")
  })

  test("U-3 누르면 부르는 쪽에 알린다 · ref는 누르는 대상(팝오버 기준점)", async () => {
    const onPress = vi.fn()
    const ref = createRef<HTMLButtonElement>()
    render(
      <FloorPlan label="도면" width={10} height={10} drawing={null}>
        <PlanSpot x={5} y={5}>
          <DeviceMarker
            ref={ref}
            name="회의실 A 조명 1"
            reported={{ tone: "neutral", text: "꺼짐", dot: "hollow" }}
            onPress={onPress}
          />
        </PlanSpot>
      </FloorPlan>
    )
    const button = screen.getByRole("button", { name: "회의실 A 조명 1 꺼짐" })
    expect(ref.current).toBe(button)
    await act(async () => {
      button.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" })
      )
      button.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, pointerType: "mouse" })
      )
      button.click()
    })
    expect(onPress).toHaveBeenCalled()
  })
})

describe("U-4 연결 모드 표시", () => {
  test("U-4 서버 연결은 한 줄 · 로컬은 까닭과 「다른 화면과 맞춰지지 않음」", () => {
    const { container, rerender } = render(
      <ConnectionNotice view={{ kind: "server", title: "서버 연결" }} />
    )
    expect(container.textContent).toContain("서버 연결")
    rerender(
      <ConnectionNotice
        view={{
          kind: "local",
          title: "오프라인 모드",
          reason: "서버가 10초 넘게 답하지 않습니다.",
          note: "다른 화면과 맞춰지지 않습니다.",
        }}
      />
    )
    const alert = container.querySelector('[data-mode="local"]')
    expect(alert?.textContent).toContain("서버가 10초 넘게 답하지 않습니다.")
    expect(alert?.textContent).toContain("다른 화면과 맞춰지지 않습니다.")
  })

  test("U-4 끊김은 까닭과 다음 시도까지 남은 초(올림 · 0 아래 없음) · 라이브 영역이 아님", () => {
    const text = (s: number) => `${s}초 뒤 다시 연결합니다.`
    const { container } = render(
      <ConnectionNotice
        view={{
          kind: "offline",
          title: "연결 끊김",
          reason: "서버와 연결이 끊겼습니다.",
          retryInMs: 7200,
          retryText: text,
        }}
      />
    )
    expect(container.textContent).toContain("서버와 연결이 끊겼습니다.")
    expect(container.textContent).toContain("8초 뒤 다시 연결합니다.")
    expect(container.querySelectorAll(LIVE_ROLES)).toHaveLength(0)
    expect(retrySeconds(-50)).toBe(0)
    expect(retrySeconds(1)).toBe(1)
  })
})

describe("U-5 명령 진행 표시", () => {
  const seven = [
    ["보냄", "info", true],
    ["접수됨", "info", true],
    ["응답 성공 — 반영을 기다립니다", "info", true],
    ["반영 확인", "success", false],
    ["실패", "danger", false],
    ["시간 초과", "warning", false],
    ["알 수 없음", "neutral", false],
  ] as const

  test("U-5 일곱 상태를 글로 가르고 같은 자리(같은 요소)에 남긴다", () => {
    const { container, rerender } = render(<CommandProgress />)
    const line = container.querySelector('[data-part="command-progress"]')
    expect(line).not.toBeNull()
    const seen = new Set<string>()
    for (const [text, tone, busy] of seven) {
      rerender(<CommandProgress text={text} tone={tone} busy={busy} />)
      expect(container.querySelector('[data-part="command-progress"]')).toBe(
        line
      )
      expect(line?.textContent).toContain(text)
      expect(
        line
          ?.querySelector('[data-part="command-state"]')
          ?.getAttribute("data-tone")
      ).toBe(tone)
      expect(line?.hasAttribute("data-busy")).toBe(busy)
      seen.add(line?.textContent ?? "")
    }
    expect(seen.size).toBe(7)
  })

  test("U-5 기기 표시와 다른 자리 — 명령 진행을 바꿔도 기기 표시의 보고 상태는 그대로", () => {
    const view = (progress: string) => (
      <>
        <FloorPlan label="도면" width={10} height={10} drawing={null}>
          <PlanSpot x={5} y={5}>
            <DeviceMarker
              name="조명 1"
              reported={{ tone: "neutral", text: "꺼짐", dot: "hollow" }}
            />
          </PlanSpot>
        </FloorPlan>
        <CommandProgress text={progress} tone="info" busy />
      </>
    )
    const { rerender } = render(view("보냄"))
    rerender(view("응답 성공 — 반영을 기다립니다"))
    const marker = screen.getByRole("button", { name: "조명 1 꺼짐" })
    expect(marker.textContent).not.toContain("응답 성공")
    expect(
      marker
        .querySelector('[data-part="marker-dot"]')
        ?.getAttribute("data-tone")
    ).toBe("neutral")
  })
})

describe("U-7 인증 · 권한 오류", () => {
  test("U-7 인증 거절은 화면 오류 + 데모 로그인으로 가는 길 · problem code를 그대로 받음", () => {
    render(
      <SignInRequired
        title="로그인 시간이 끝났습니다"
        description="데모 계정으로 다시 들어갈 수 있습니다."
        action={<a href="/login">데모 로그인</a>}
        problemCode="TOKEN_EXPIRED"
        status={401}
      />
    )
    const box = document.querySelector('[data-part="sign-in-required"]')
    expect(
      box?.contains(
        screen.getByRole("heading", { name: "로그인 시간이 끝났습니다" })
      )
    ).toBe(true)
    expect(box?.getAttribute("data-problem-code")).toBe("TOKEN_EXPIRED")
    expect(box?.getAttribute("data-status")).toBe("401")
    expect(screen.getByRole("link", { name: "데모 로그인" })).not.toBeNull()
    expect(box?.textContent).toContain("TOKEN_EXPIRED")
  })

  test("U-7 인증 거절 card 꼴 — 본문 바탕 위 상자로 넘김(kriedombu-ui ErrorState card · 장부 K-5)", () => {
    render(
      <SignInRequired
        title="로그인 시간이 끝났습니다"
        description="데모 계정으로 다시 들어갈 수 있습니다."
        action={<a href="/login">데모 로그인</a>}
        variant="card"
      />
    )
    expect(
      document
        .querySelector('[data-part="sign-in-required"]')
        ?.getAttribute("data-variant")
    ).toBe("card")
  })

  test("U-7 권한 거절은 그 동작만 막는 위험 얼럿 — 둘 다 오프라인 모드(경고 모드 표시)으로 그리지 않음", () => {
    const { container } = render(
      <ActionDenied
        title="이 기기를 제어할 권한이 없습니다"
        problemCode="FORBIDDEN"
        status={403}
      />
    )
    const alert = container.querySelector('[data-part="action-denied"]')
    expect(alert?.getAttribute("data-problem-code")).toBe("FORBIDDEN")
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    expect(container.querySelector('[data-part="connection"]')).toBeNull()
    expect(container.innerHTML).not.toContain('data-tone="warning"')
  })
})

describe("U-8 재실 「알 수 없음」", () => {
  test("U-8 알 수 없음은 수 · 「없음」이 아니라 그 글과 마지막 정상 보고 시각", () => {
    const { container } = render(
      <OccupancyStatus
        show={{
          known: false,
          text: "알 수 없음",
          lastOk: "마지막 정상 보고 오후 2:01:40",
        }}
      />
    )
    expect(container.textContent).toContain("알 수 없음")
    expect(container.textContent).toContain("마지막 정상 보고 오후 2:01:40")
    expect(container.textContent).not.toMatch(/\d+명/)
    expect(
      container
        .querySelector('[data-part="occupancy-state"]')
        ?.getAttribute("data-tone")
    ).toBe("neutral")
  })

  test("U-8 알 수 없음에는 수 · tone 자리가 없고 마지막 정상 보고 글이 반드시 있다(형 · tsc가 판정)", () => {
    type Unknown = Extract<OccupancyShow, { known: false }>
    expectTypeOf<Unknown>().not.toHaveProperty("count")
    expectTypeOf<Unknown>().not.toHaveProperty("tone")
    expectTypeOf<{ known: false; text: string }>().not.toExtend<OccupancyShow>()
  })
})

describe("U-9 「함께 쓰는 데모」 안내", () => {
  const t = {
    label: "데모 안내",
    text: "이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다.",
    shortText: "함께 쓰는 데모 · 매일 04:00 초기화",
  }
  const reset =
    "되돌리는 법: 매일 04:00(한국 시간)에 초기화되고, 관리자는 「초기화」 단추로 되돌릴 수 있습니다."

  test("U-9 kiosk Drawer 본문 · kiosk 띠 · admin 얼럿이 앱의 글을 그대로 싣고, 띠는 좁은 폭의 짧은 글을 따로 싣는다", () => {
    const { container } = render(
      <>
        <SharedDemoPanel t={{ text: t.text, reset }} />
        <SharedDemoStrip t={t} />
        <SharedDemoAlert
          title={t.label}
          description={t.text}
          shortDescription={t.shortText}
        />
      </>
    )
    expect(container.textContent).toContain("함께 쓰는")
    expect(container.textContent).toContain("04:00")
    expect(container.textContent).toContain("초기화")
    // 띠의 짧은 글 자리에 짧은 글(넓은 글이 들어가면 짧은 글이 화면 어디에도 없다)
    // 띠는 이름 붙은 region(kriedombu-ui v0.12.0 Banner — 앞은 note)
    const strip = container.querySelector(
      '[data-part="shared-demo"][role="region"]'
    )
    expect(strip?.textContent).toContain(t.shortText)
  })

  test("U-9 kiosk Drawer 본문은 글 → 시나리오 자리 → 되돌리는 법 차례이고, 머리 · 접는 겉 없이 넘긴 글만 그린다", () => {
    const { container } = render(
      <SharedDemoPanel t={{ text: t.text, reset }}>
        <ul data-part="slot">
          <li>시나리오</li>
        </ul>
      </SharedDemoPanel>
    )
    const panel = container.querySelector('[data-part="shared-demo"]')
    const order = [
      ...(panel?.querySelectorAll(
        '[data-part="shared-demo-text"], [data-part="slot"], [data-part="shared-demo-reset"]'
      ) ?? []),
    ].map((e) => e.getAttribute("data-part"))
    expect(order).toEqual(["shared-demo-text", "slot", "shared-demo-reset"])
    expect(
      panel?.querySelector('[data-part="shared-demo-text"]')?.textContent
    ).toBe(t.text)
    expect(
      panel?.querySelector('[data-part="shared-demo-reset"]')?.textContent
    ).toBe(reset)
    // Drawer가 제목(머리)을 가진다 — 본문에 제목 · 펼치기 단추가 없다(앞 SharedDemoCard의 Panel + Disclosure)
    expect(panel?.querySelectorAll("h1, h2, h3, h4, button").length).toBe(0)
    expect(panel?.textContent).toBe(`${t.text}시나리오${reset}`)
  })

  test("U-9 좁은 폭의 짧은 글은 반드시 준다(형 · tsc가 판정)", () => {
    expectTypeOf<{
      label: string
      text: string
    }>().not.toExtend<SharedDemoText>()
    expectTypeOf<{ text: string }>().not.toExtend<SharedDemoPanelText>()
  })

  test("U-9 admin 얼럿은 부모 폭이 640 이하면 짧은 설명 · 넘으면 넓은 설명만 그린다(kiosk 띠와 같은 기준)", () => {
    // happy-dom은 배치를 하지 않는다 — 감싼 상자의 폭(offsetWidth)과 ResizeObserver 알림을 흉내 낸다
    let width = 1280
    const boxes: { cb: ResizeObserverCallback; el: Element }[] = []
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      () => width
    )
    vi.stubGlobal(
      "ResizeObserver",
      class {
        readonly cb: ResizeObserverCallback
        constructor(cb: ResizeObserverCallback) {
          this.cb = cb
        }
        observe(el: Element) {
          boxes.push({ cb: this.cb, el })
        }
        disconnect() {}
        unobserve() {}
      }
    )
    try {
      const { container } = render(
        <SharedDemoAlert
          title={t.label}
          description={t.text}
          shortDescription={t.shortText}
        />
      )
      const alert = () =>
        container.querySelector('[data-part="shared-demo"]')?.textContent ?? ""
      expect(alert()).toContain(t.text)
      expect(alert()).not.toContain(t.shortText)
      // 좁아짐(640 — 경계 포함) → 짧은 설명만
      width = 640
      act(() => {
        for (const b of boxes)
          b.cb(
            [
              {
                target: b.el,
                contentRect: { width } as DOMRectReadOnly,
              } as ResizeObserverEntry,
            ],
            {} as ResizeObserver
          )
      })
      expect(alert()).toContain(t.shortText)
      expect(alert()).not.toContain(t.text)
      expect(alert()).toContain(t.label)
    } finally {
      vi.restoreAllMocks()
      vi.unstubAllGlobals()
    }
  })

  test("U-9 admin 얼럿의 짧은 설명은 반드시 준다(형 · tsc가 판정)", () => {
    expectTypeOf<{
      title: string
      description: string
    }>().not.toExtend<Parameters<typeof SharedDemoAlert>[0]>()
  })
})

describe("U-14 화면 문구", () => {
  test("U-14 부품은 넘긴 글만 그린다 — 넘긴 글을 바꾸면 화면 글이 따라 바뀜", () => {
    const { container, rerender } = render(
      <CommandProgress text="ㄱ" tone="info" />
    )
    expect(container.textContent).toContain("ㄱ")
    rerender(<CommandProgress text="ㄴ" tone="info" />)
    expect(container.textContent).not.toContain("ㄱ")
  })
})

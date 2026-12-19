// 안쪽 주소 링크 — kriedombu-ui AriaRouter의 `link`(AppLink가 안쪽 주소에 쓰는 앱의 링크 컴포넌트)
// 이것이 없으면 SiteFrame 메뉴 · 패키지 안 글 링크가 맨 <a>라 누를 때마다 페이지를 새로 불러온다 —
// 실시간 연결을 끊고 다시 붙어 다시 맞추고, 스켈레톤이 다시 보인다(판정 표 07 W1-46 1번)
// 새 탭 · 수정 키 · 가운데 단추 · 이미 막힌 클릭은 브라우저 그대로 둔다
// AppLink는 안쪽 주소에 `prefetch` · `scroll`(Next.js 꼴 링크 칸)도 넘긴다 — 이 앱의 라우터에는 뜻이 없으므로 받아서 버린다.
// <a>에 그대로 흘리면 React가 「non-boolean attribute」 경고를 낸다(CellLink의 `prefetch: false` — 판정 표 09 W-3에서 드러남)
import type { AnchorHTMLAttributes, MouseEvent, Ref } from "react"
import { navigate } from "./router.ts"

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  readonly href: string
  readonly replace?: boolean
  readonly prefetch?: boolean
  readonly scroll?: boolean
  readonly ref?: Ref<HTMLAnchorElement>
}

const APP_LINK_ONLY: ReadonlySet<string> = new Set(["prefetch", "scroll"])
const domOnly = <T extends object>(p: T) =>
  Object.fromEntries(
    Object.entries(p).filter(([k]) => !APP_LINK_ONLY.has(k))
  ) as Omit<T, "prefetch" | "scroll">

export function RouterLink({ href, replace, onClick, ref, ...props }: Props) {
  const rest = domOnly(props)
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      (rest.target !== undefined && rest.target !== "_self")
    )
      return
    e.preventDefault()
    navigate(href, { replace })
  }
  return <a {...rest} ref={ref} href={href} onClick={go} />
}

// 시안 고르기 — 임시 원고(모의 서버 시드를 snapshot.mjs로 뜬 office.json)를 앱의 형으로
import type { Reservation } from "@vso/api"
import type { OfficeData } from "../../types.ts"
import raw from "./office.json"

type Raw = {
  readonly state: {
    readonly devices: OfficeData["devices"] extends ReadonlyMap<string, infer D>
      ? readonly D[]
      : never
    readonly rooms: OfficeData["rooms"] extends ReadonlyMap<string, infer R>
      ? readonly R[]
      : never
    readonly reservations: unknown[]
  } & Omit<OfficeData, "devices" | "rooms" | "reservations">
  readonly reservations: { readonly reservations: readonly Reservation[] }
  readonly accounts: {
    readonly accounts: readonly {
      readonly userId: string
      readonly role: "admin" | "operator" | "user"
      readonly zoneIds: readonly string[]
      readonly name: string
    }[]
  }
  readonly terminals: {
    readonly terminals: readonly {
      readonly terminalId: string
      readonly name: string
      readonly trial: boolean
    }[]
  }
}

const r = raw as unknown as Raw
const byId = <T extends { readonly id: string }>(xs: readonly T[]) =>
  new Map(xs.map((x) => [x.id, x]))

export const office: OfficeData = {
  ...r.state,
  devices: byId(r.state.devices),
  rooms: byId(r.state.rooms),
  reservations: byId(
    r.state.reservations as { readonly id: string }[]
  ) as unknown as OfficeData["reservations"],
}

export const reservations: readonly Reservation[] = r.reservations.reservations
export const accounts = r.accounts.accounts
export const terminals = r.terminals.terminals

/** 「지금」 — 뜬 때의 가장 늦은 보고 시각(ms) */
export const NOW: number = Math.max(
  ...r.state.devices.flatMap((d) =>
    d.state === null ? [] : [Date.parse(d.state.lastReportAt)]
  )
)
export const siteName = String(r.state.site)

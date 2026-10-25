import { Relay } from 'applesauce-relay'
import { firstValueFrom, timeout } from 'rxjs'
import type { SignedEvent } from './types.ts'

export type RelayListLoader = (
  bootstrapRelay: string,
  authorPubkey: string,
) => Promise<SignedEvent | undefined>

export const FALLBACK_READ_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.tchncs.de',
  'wss://relay.edufeed.org',
  // Host-varianten aus der echten NIP-65-liste des autors: 'primal.net' und
  // 'relay-rpi.edufeed.org' sind ANDERE hosts als 'relay.primal.net' und
  // 'relay.edufeed.org', keine schreibweisen. Beide abfragen, sonst haengt
  // es vom codepfad ab, welche haelfte der posts gefunden wird.
  'wss://primal.net',
  'wss://relay-rpi.edufeed.org',
]

/**
 * Vereinheitlicht relay-URLs fuer den set-vergleich: trailing slash weg,
 * lowercase, umgebende whitespaces weg. Ohne das zaehlen 'wss://nos.lol/'
 * und 'wss://nos.lol' als zwei relays und werden doppelt abgefragt.
 */
export function normalizeRelayUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '')
}

export function extractReadRelays(kind10002: SignedEvent): string[] {
  const out: string[] = []
  for (const tag of kind10002.tags) {
    if (tag[0] !== 'r' || !tag[1]) continue
    const marker = tag[2]
    if (marker === 'write') continue
    out.push(tag[1])
  }
  return out
}

export const defaultRelayListLoader: RelayListLoader = async (bootstrap, pubkey) => {
  try {
    const relay = new Relay(bootstrap)
    const ev = await firstValueFrom(
      relay.request({ kinds: [10002], authors: [pubkey], limit: 1 })
        .pipe(timeout({ first: 5_000 })),
    )
    return ev as SignedEvent
  } catch {
    return undefined
  }
}

/**
 * Liefert die VEREINIGUNGSMENGE aus NIP-65-liste und fallback, normalisiert
 * und dedupliziert, NIP-65-eintraege zuerst.
 *
 * Frueher war das ein entweder-oder: NIP-65 wenn vorhanden, sonst fallback.
 * Das hat den 404 von 'protocol-anthropology' erzeugt — das event lag nur
 * auf relay.primal.net, waehrend nos.lol und relay.tchncs.de die uebrigen
 * 27 posts hielten und primal die nicht lieferte. Je nachdem, welche liste
 * griff, fehlte entweder der neue post oder fast alle alten. Union statt
 * oder: ein einzelnes relay, das nur ein event kennt, reicht jetzt aus.
 */
export async function loadReadRelays(
  bootstrapRelay: string,
  authorPubkey: string,
  loader: RelayListLoader = defaultRelayListLoader,
  fallback: string[] = FALLBACK_READ_RELAYS,
): Promise<string[]> {
  const ev = await loader(bootstrapRelay, authorPubkey)
  const fromList = ev ? extractReadRelays(ev) : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const url of [...fromList, ...fallback]) {
    const normalized = normalizeRelayUrl(url)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    out.push(normalized)
  }
  return out
}

export interface FetchEventsResult {
  events: SignedEvent[]
  responded: string[]
  queried: string[]
  /**
   * Relays, die tatsaechlich mindestens einen post (kind:30023) oder eine
   * loeschung (kind:5) geliefert haben. Getrennt von `responded`, weil der
   * fetcher bei timeout mit leerem array resolved — "hat geantwortet"
   * heisst also nur "hat nicht geworfen" und ist als gesundheitsmass
   * wertlos. Ein relay, das nur das profil (kind:0) kennt, zaehlt ebenfalls
   * nicht: es bestaetigt nichts ueber den post-bestand und wuerde das
   * quorum (MIN_RELAYS_WITH_EVENTS) sonst still aushoehlen.
   */
  withEvents: string[]
}

/** Event-kinds, die ein relay als quelle fuer das quorum qualifizieren. */
const QUORUM_KINDS: ReadonlySet<number> = new Set([30023, 5])

export type EventFetcher = (relay: string, pubkey: string) => Promise<SignedEvent[]>

export const defaultEventFetcher: EventFetcher = async (relay, pubkey) => {
  const out: SignedEvent[] = []
  const r = new Relay(relay)
  return await new Promise<SignedEvent[]>((resolve) => {
    const sub = r.request({ kinds: [30023, 5, 0], authors: [pubkey] })
      .pipe(timeout({ first: 10_000 }))
      .subscribe({
        next: (ev) => out.push(ev as SignedEvent),
        error: () => resolve(out),
        complete: () => resolve(out),
      })
    // Belt-and-suspenders: falls subscribe-callback weder error noch
    // complete feuert (z.B. timeout-operator wird intern verschluckt),
    // schliessen wir nach timeout+1s manuell. Resolve() kommt dann nicht
    // mehr durch (Promise schon settled), aber der Relay-Handle wird
    // entsorgt — kein leak.
    setTimeout(() => sub.unsubscribe(), 11_000)
  })
}

export async function fetchEvents(
  relays: string[],
  authorPubkey: string,
  fetcher: EventFetcher = defaultEventFetcher,
): Promise<FetchEventsResult> {
  const results = await Promise.all(
    relays.map(async (url) => {
      try {
        const events = await fetcher(url, authorPubkey)
        return { url, ok: true as const, events }
      } catch {
        return { url, ok: false as const, events: [] as SignedEvent[] }
      }
    }),
  )
  const events: SignedEvent[] = []
  for (const r of results) events.push(...r.events)
  return {
    events,
    responded: results.filter((r) => r.ok).map((r) => r.url),
    withEvents: results
      .filter((r) => r.events.some((ev) => QUORUM_KINDS.has(ev.kind)))
      .map((r) => r.url),
    queried: relays,
  }
}

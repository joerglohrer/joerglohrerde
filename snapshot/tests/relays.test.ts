import { assertEquals } from '@std/assert'
import {
  type EventFetcher,
  extractReadRelays,
  fetchEvents,
  loadReadRelays,
  normalizeRelayUrl,
  type RelayListLoader,
} from '../src/core/relays.ts'
import type { SignedEvent } from '../src/core/types.ts'

const KIND_10002: SignedEvent = {
  id: 'r',
  pubkey: 'P',
  created_at: 1,
  kind: 10002,
  sig: 's',
  content: '',
  tags: [
    ['r', 'wss://relay.damus.io'],
    ['r', 'wss://nos.lol', 'read'],
    ['r', 'wss://relay.write-only.example', 'write'],
  ],
}

Deno.test('extractReadRelays: ohne marker = read+write, "read" = read, "write" = nicht', () => {
  assertEquals(extractReadRelays(KIND_10002), [
    'wss://relay.damus.io',
    'wss://nos.lol',
  ])
})

Deno.test('loadReadRelays: nutzt fallback wenn kein kind:10002', async () => {
  const loader: RelayListLoader = async () => undefined
  const relays = await loadReadRelays('wss://bootstrap', 'P', loader, [
    'wss://fallback1',
    'wss://fallback2',
  ])
  assertEquals(relays, ['wss://fallback1', 'wss://fallback2'])
})

Deno.test('loadReadRelays: kind:10002-relays stehen vorn, fallback haengt an', async () => {
  const loader: RelayListLoader = async () => KIND_10002
  const relays = await loadReadRelays('wss://bootstrap', 'P', loader, ['wss://fallback'])
  assertEquals(relays, ['wss://relay.damus.io', 'wss://nos.lol', 'wss://fallback'])
})

Deno.test('normalizeRelayUrl: trailing slash und case werden vereinheitlicht', () => {
  assertEquals(normalizeRelayUrl('wss://NOS.lol/'), 'wss://nos.lol')
  assertEquals(normalizeRelayUrl('wss://nos.lol'), 'wss://nos.lol')
  assertEquals(normalizeRelayUrl('  wss://nos.lol/  '), 'wss://nos.lol')
})

Deno.test('loadReadRelays: union aus kind:10002 UND fallback', async () => {
  // Regression fuer den 404 von protocol-anthropology: das event lag nur auf
  // einem relay, das je nach codepfad nicht abgefragt wurde. Union statt
  // entweder-oder.
  const loader: RelayListLoader = async () => KIND_10002
  const relays = await loadReadRelays('wss://bootstrap', 'P', loader, [
    'wss://relay.primal.net',
    'wss://nos.lol',
  ])
  assertEquals(relays, [
    'wss://relay.damus.io',
    'wss://nos.lol',
    'wss://relay.primal.net',
  ])
})

Deno.test('loadReadRelays: union dedupliziert ueber normalisierung', async () => {
  const withSlash: SignedEvent = { ...KIND_10002, tags: [['r', 'wss://nos.lol/']] }
  const loader: RelayListLoader = async () => withSlash
  const relays = await loadReadRelays('wss://bootstrap', 'P', loader, ['wss://nos.lol'])
  assertEquals(relays, ['wss://nos.lol'])
})

Deno.test('fetchEvents: withEvents zaehlt nur relays mit posts oder loeschungen, nicht nur kind:0', async () => {
  const post: SignedEvent = {
    id: 'p',
    pubkey: 'P',
    created_at: 1,
    kind: 30023,
    sig: 's',
    content: '',
    tags: [['d', 'x']],
  }
  const profile: SignedEvent = {
    id: 'k0',
    pubkey: 'P',
    created_at: 1,
    kind: 0,
    sig: 's',
    content: '{}',
    tags: [],
  }
  const deletion: SignedEvent = {
    id: 'k5',
    pubkey: 'P',
    created_at: 2,
    kind: 5,
    sig: 's',
    content: '',
    tags: [['a', '30023:P:y']],
  }
  const byRelay: Record<string, SignedEvent[]> = {
    'wss://posts': [post, profile],
    'wss://profile-only': [profile],
    'wss://deletions': [deletion],
    'wss://empty': [],
  }
  const fetcher: EventFetcher = (relay) => Promise.resolve(byRelay[relay] ?? [])
  const result = await fetchEvents(Object.keys(byRelay), 'P', fetcher)
  assertEquals(result.withEvents, ['wss://posts', 'wss://deletions'])
  assertEquals(result.responded.length, 4)
  assertEquals(result.events.length, 4)
})

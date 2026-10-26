import { describe, expect, it } from 'vitest';
import { deletionsFromEvents, isDeleted, mergePosts, summaryFromEvent } from './live';
import type { PostSummary } from '$lib/snapshot/types';
import type { NostrEvent } from './loaders';

function post(slug: string, created_at: number, published_at = created_at): PostSummary {
	return { slug, lang: 'de', created_at, published_at, title: slug, summary: '', cover_image: null, tags: [] };
}

const PUBKEY = 'p';
function deletion(coords: string[], created_at: number, pubkey = PUBKEY): NostrEvent {
	return { id: `del-${created_at}`, pubkey, kind: 5, sig: '', created_at, content: '', tags: coords.map((c) => ['a', c]) } as unknown as NostrEvent;
}

describe('mergePosts', () => {
	it('liefert null, wenn live nichts neues bringt', () => {
		expect(mergePosts([post('a', 10)], [post('a', 10)])).toBeNull();
		expect(mergePosts([post('a', 10)], [post('a', 5)])).toBeNull();
		expect(mergePosts([post('a', 10)], [])).toBeNull();
	});

	it('ergaenzt neue posts und ersetzt neuere versionen, sortiert nach published_at', () => {
		const merged = mergePosts([post('a', 10, 100), post('b', 10, 50)], [post('c', 20, 70), post('b', 30, 50)]);
		expect(merged?.map((p) => p.slug)).toEqual(['a', 'c', 'b']);
		expect(merged?.find((p) => p.slug === 'b')?.created_at).toBe(30);
	});

	it('nimmt live-only posts nur auf, wenn sie juenger als der snapshot sind', () => {
		// Snapshot um t=1000s erzeugt: ein aelterer post, der im snapshot fehlt,
		// wurde bewusst herausgefiltert (geloescht) und kommt nicht zurueck.
		const generatedAt = new Date(1000 * 1000).toISOString();
		expect(mergePosts([post('a', 10)], [post('old', 900)], { generatedAt })).toBeNull();
		const merged = mergePosts([post('a', 10)], [post('old', 900), post('new', 1100)], { generatedAt });
		expect(merged?.map((p) => p.slug)).toEqual(['new', 'a']);
	});

	it('ersetzt aeltere snapshot-versionen auch bei gesetztem cutoff', () => {
		const generatedAt = new Date(1000 * 1000).toISOString();
		const merged = mergePosts([post('a', 10)], [post('a', 20)], { generatedAt });
		expect(merged?.[0].created_at).toBe(20);
	});

	it('entfernt geloeschte posts aus snapshot und live', () => {
		const deletions = deletionsFromEvents([deletion(['30023:p:a', '30023:p:c'], 50)], PUBKEY);
		const merged = mergePosts([post('a', 10), post('b', 10)], [post('c', 20)], { deletions });
		expect(merged?.map((p) => p.slug)).toEqual(['b']);
	});

	it('behaelt einen nach der loeschung neu publizierten post', () => {
		const deletions = deletionsFromEvents([deletion(['30023:p:a'], 50)], PUBKEY);
		expect(mergePosts([post('a', 60)], [], { deletions })).toBeNull();
		const merged = mergePosts([], [post('a', 60)], { deletions });
		expect(merged?.map((p) => p.slug)).toEqual(['a']);
	});
});

describe('deletionsFromEvents / isDeleted', () => {
	it('merkt sich pro slug die juengste loeschung des autors', () => {
		const d = deletionsFromEvents(
			[deletion(['30023:p:a'], 10), deletion(['30023:p:a'], 30), deletion(['30023:p:b'], 20)],
			PUBKEY
		);
		expect(d.get('a')).toBe(30);
		expect(d.get('b')).toBe(20);
	});

	it('ignoriert fremde pubkeys, andere kinds und kaputte koordinaten', () => {
		const d = deletionsFromEvents(
			[
				deletion(['30023:p:x'], 10, 'fremd'),
				deletion(['1:p:y', '30023:anders:z', 'kaputt', '30023:p:'], 10),
				{ ...deletion(['30023:p:w'], 10), kind: 1 } as NostrEvent
			],
			PUBKEY
		);
		expect(d.size).toBe(0);
	});

	it('isDeleted: post zaehlt als geloescht, wenn er nicht juenger als die loeschung ist', () => {
		const d = deletionsFromEvents([deletion(['30023:p:a'], 50)], PUBKEY);
		expect(isDeleted(post('a', 50), d)).toBe(true);
		expect(isDeleted(post('a', 40), d)).toBe(true);
		expect(isDeleted(post('a', 51), d)).toBe(false);
		expect(isDeleted(post('b', 1), d)).toBe(false);
	});
});

describe('summaryFromEvent', () => {
	it('bildet listen-eintrag aus kind:30023-tags', () => {
		const ev = {
			id: 'x', pubkey: 'p', kind: 30023, sig: '', created_at: 200, content: '',
			tags: [['d', 'slug'], ['title', 'T'], ['summary', 'S'], ['image', 'https://i/x.png'],
				['published_at', '100'], ['l', 'en', 'ISO-639-1'], ['t', 'oer'], ['t', 'nostr']]
		} as unknown as NostrEvent;
		expect(summaryFromEvent(ev)).toEqual({
			slug: 'slug', lang: 'en', created_at: 200, published_at: 100, title: 'T', summary: 'S',
			cover_image: { url: 'https://i/x.png', alt: 'T' }, tags: ['oer', 'nostr']
		});
	});

	it('leitet die summary wie der snapshot aus dem content ab, wenn der tag fehlt', () => {
		const ev = {
			id: 'x', pubkey: 'p', kind: 30023, sig: '', created_at: 1,
			content: 'Erster  Satz.\n\nZweiter Satz. ' + 'x'.repeat(300),
			tags: [['d', 's']]
		} as unknown as NostrEvent;
		const s = summaryFromEvent(ev)!.summary;
		expect(s.startsWith('Erster Satz. Zweiter Satz. ')).toBe(true);
		expect(s.endsWith('…')).toBe(true);
		expect(s.length).toBeLessThanOrEqual(201);
	});

	it('ignoriert events ohne d-tag', () => {
		expect(summaryFromEvent({ tags: [], created_at: 1 } as unknown as NostrEvent)).toBeNull();
	});
});

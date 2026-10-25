import { describe, expect, it } from 'vitest';
import { postJsonFromEvent } from './livePost';
import type { NostrEvent } from './loaders';

const PUBKEY = '4fa5d1c413e2b45e10d40bf3562ab701a5331206e359c90baae0e99bfd6c6e41';

describe('postJsonFromEvent', () => {
	it('baut ein PostJson in der form des snapshots, inkl. naddr und translations', () => {
		const ev = {
			id: 'ev1', pubkey: PUBKEY, kind: 30023, sig: '', created_at: 200,
			content: '# Titel\n\nText',
			tags: [['d', 'slug-de'], ['title', 'Titel'], ['published_at', '100'], ['t', 'oer'],
				['a', `30023:${PUBKEY}:slug-en`, '', 'translation'], ['a', `30023:${PUBKEY}:other`]]
		} as unknown as NostrEvent;
		const json = postJsonFromEvent(ev, '<p>Text</p>');
		expect(json.slug).toBe('slug-de');
		expect(json.event_id).toBe('ev1');
		expect(json.lang).toBe('de');
		expect(json.content_html).toBe('<p>Text</p>');
		expect(json.naddr.startsWith('naddr1')).toBe(true);
		expect(json.habla_url).toBe(`https://habla.news/a/${json.naddr}`);
		expect(json.translations).toEqual([{ lang: 'en', slug: 'slug-en', title: 'slug-en' }]);
		expect(json.tags).toEqual(['oer']);
	});
});

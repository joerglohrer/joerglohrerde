import { describe, expect, it } from 'vitest';
import { isPrerenderableTag, isSafeSlug } from './guards';

describe('isSafeSlug', () => {
	it('laesst nicht-ASCII und sonderzeichen aus d-tags durch', () => {
		for (const s of ['dampfnudeln', 'bibel-selfies', 'Käsespätzle', 'a b', 'c++', '100%', 'x~y', 'post.2024']) {
			expect(isSafeSlug(s), s).toBe(true);
		}
	});
	it('weist alles ab, was den pfad aus posts/ herausfuehren kann', () => {
		for (const s of ['', '..', '../etc', 'a/b', 'a\\b', 'x/../y']) {
			expect(isSafeSlug(s), s).toBe(false);
		}
	});
});

describe('isPrerenderableTag', () => {
	it('akzeptiert leerzeichen und umlaute', () => {
		for (const t of ['Nostr', 'Eric Carle', 'Künstliche Intelligenz', 'Open Educational Practices', '3DDruck']) {
			expect(isPrerenderableTag(t), t).toBe(true);
		}
	});
	it('lehnt URL-reservierte zeichen und leere tags ab', () => {
		for (const t of ['', '  ', 'AI/ML', '24/7', '/lead', 'trail/', 'C#', 'was?', '100%']) {
			expect(isPrerenderableTag(t), t).toBe(false);
		}
	});
});

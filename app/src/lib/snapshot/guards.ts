import type { PostSummary } from './types';

/**
 * Pruefungen fuer werte, die als pfad-segment aus dem snapshot in den
 * prerender wandern. Beide stammen aus Nostr-events (d-tag, t-tags), sind
 * also autor-kontrollierte fremddaten, die niemand im repo validiert.
 */

/**
 * Slugs sind rohe d-tags und duerfen umlaute, leerzeichen, `+` usw.
 * enthalten — nur was den dateipfad aus `posts/` herausfuehren koennte,
 * wird abgewiesen. Eine ASCII-allowlist wuerde solche posts still mit 404
 * aus dem prerender werfen und damit den ganzen build abbrechen.
 */
export function isSafeSlug(slug: string): boolean {
	return slug.length > 0 && !/[/\\]/.test(slug) && !slug.includes('..');
}

/**
 * Tags mit URL-reservierten zeichen bekommen keine prerenderte seite:
 * SvelteKit encodiert `entries`-params nicht, ein `/` im tag wuerde also
 * auf `[...slug]` matchen und den ganzen build abbrechen; `?` und `#`
 * wuerden den pfad abschneiden, `%` die decodierung stoeren. Solche tags
 * erreicht der client ueber den SPA-fallback (PostCard encodiert mit
 * encodeURIComponent).
 */
export function isPrerenderableTag(tag: string): boolean {
	return tag.trim().length > 0 && !/[/\\?#%]/.test(tag);
}

/** Tag-vergleich ohne gross/klein (fuer tag-seite und live-abgleich). */
export function hasTag(tagName: string): (p: PostSummary) => boolean {
	const norm = tagName.toLowerCase();
	return (p) => p.tags.some((t) => t.toLowerCase() === norm);
}

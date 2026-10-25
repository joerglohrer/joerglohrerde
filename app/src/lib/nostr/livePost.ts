import type { PostJson, TranslationRef } from '$lib/snapshot/types';
import { renderMarkdown } from '$lib/render/markdown';
import { stripLeadingTitle } from '$lib/render/stripTitle';
import { buildHablaLink, buildNaddr } from './naddr';
import { deletionsFromEvents, isDeleted, summaryFromEvent, tagValue } from './live';
import type { NostrEvent } from './loaders';

/**
 * Fallback der post-seite fuer slugs, die der snapshot nicht kennt: ein
 * frisch publizierter post steht schon in den listen (live-abgleich),
 * sein JSON gibt es aber erst nach dem naechsten deploy. Dieses modul
 * zieht markdown-renderer und relay-code mit und wird deshalb nur
 * dynamisch aus `[...slug]/+page.ts` importiert.
 */

/** Relay-budget fuer den fallback; ein echter 404 soll nicht 15 s warten. */
const LIVE_POST_TIMEOUT_MS = 6000;

/** Spiegelt `buildPostJson` im snapshot (post-json.ts), mit fertigem HTML. */
export function postJsonFromEvent(ev: NostrEvent, contentHtml: string): PostJson {
	const summary = summaryFromEvent(ev);
	if (!summary) throw new Error('event ohne d-tag');
	const naddr = buildNaddr({ pubkey: ev.pubkey, kind: ev.kind, identifier: summary.slug });
	const translations: TranslationRef[] = [];
	for (const tag of ev.tags) {
		if (tag[0] !== 'a' || tag[3] !== 'translation' || !tag[1]) continue;
		const parts = tag[1].split(':');
		if (parts.length !== 3 || !parts[2]) continue;
		translations.push({ lang: summary.lang === 'de' ? 'en' : 'de', slug: parts[2], title: parts[2] });
	}
	return {
		...summary,
		event_id: ev.id,
		content_html: contentHtml,
		naddr,
		habla_url: buildHablaLink({ pubkey: ev.pubkey, kind: ev.kind, identifier: summary.slug }),
		translations
	};
}

/** Post per d-tag von den relays; `undefined` bei unbekannt, geloescht oder fehler. */
export async function fetchLivePost(dtag: string): Promise<PostJson | undefined> {
	try {
		const { loadPost, loadDeletions } = await import('./loaders');
		const [ev, deletionEvents] = await Promise.all([
			loadPost(dtag, LIVE_POST_TIMEOUT_MS),
			loadDeletions(LIVE_POST_TIMEOUT_MS)
		]);
		if (!ev) return undefined;
		const deletions = deletionsFromEvents(deletionEvents, ev.pubkey);
		if (isDeleted({ slug: dtag, created_at: ev.created_at }, deletions)) return undefined;
		const html = renderMarkdown(stripLeadingTitle(ev.content, tagValue(ev, 'title') ?? ''));
		return postJsonFromEvent(ev, html);
	} catch {
		return undefined;
	}
}

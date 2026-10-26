import { error, redirect } from '@sveltejs/kit';
import { browser } from '$app/environment';
import { parseLegacyUrl, canonicalPostPath } from '$lib/url/legacy';
import { loadSnapshotPost } from '$lib/snapshot/client';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ url, fetch }) => {
	const pathname = url.pathname;

	const legacyDtag = parseLegacyUrl(pathname);
	if (legacyDtag) {
		throw redirect(301, canonicalPostPath(legacyDtag));
	}

	const segments = pathname.replace(/^\/+|\/+$/g, '').split('/');
	if (segments.length !== 1 || !segments[0]) {
		throw error(404, 'Seite nicht gefunden');
	}
	let dtag: string;
	try {
		dtag = decodeURIComponent(segments[0]);
	} catch {
		throw error(404, 'Seite nicht gefunden');
	}

	// Zur build-zeit beantwortet SvelteKit den fetch intern ueber
	// snapshot-data/posts/[slug].json/+server.ts; im browser (clientseitige
	// navigation) kommt das JSON vom webserver.
	let snapshot = await loadSnapshotPost(fetch, dtag);
	if (!snapshot && browser) {
		// Kennt der snapshot den slug nicht, ist der post evtl. nach dem
		// letzten deploy publiziert worden (die listen zeigen ihn schon per
		// live-abgleich). Dann direkt von den relays holen und client-seitig
		// rendern; renderer und relay-code kommen als eigener chunk.
		const { fetchLivePost } = await import('$lib/nostr/livePost');
		snapshot = await fetchLivePost(dtag);
	}
	if (!snapshot) throw error(404, 'Post nicht gefunden');
	return { dtag, snapshot };
};

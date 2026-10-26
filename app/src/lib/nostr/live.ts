import type { PostSummary } from '$lib/snapshot/types';
import type { NostrEvent } from './loaders';

/**
 * Live-abgleich der listen mit den relays: der snapshot ist seit dem letzten
 * deploy evtl. veraltet (neuer post via publish-pipeline, deploy ist manuell).
 * Der relay-code (applesauce, rxjs) wird erst hier dynamisch nachgeladen,
 * damit er nicht im initialen bundle der seite haengt.
 */

const POST_KIND = 30023;
const SUMMARY_MAX = 200;

/** slug → created_at der juengsten kind:5-loeschung des autors. */
export type DeletionMap = Map<string, number>;

export function tagValue(ev: NostrEvent, name: string): string | undefined {
	return ev.tags.find((t) => t[0] === name)?.[1];
}

/** Wie `deriveSummary` im snapshot (post-json.ts), damit live-karten gleich aussehen. */
function deriveSummary(content: string): string {
	const flat = content.replace(/\s+/g, ' ').trim();
	if (flat.length <= SUMMARY_MAX) return flat;
	const cut = flat.slice(0, SUMMARY_MAX);
	const lastSpace = cut.lastIndexOf(' ');
	const trimmed = lastSpace > SUMMARY_MAX * 0.5 ? cut.slice(0, lastSpace) : cut;
	return trimmed + '…';
}

export function summaryFromEvent(ev: NostrEvent): PostSummary | null {
	const slug = tagValue(ev, 'd');
	if (!slug) return null;
	const image = tagValue(ev, 'image');
	const title = tagValue(ev, 'title') ?? '';
	const summaryTag = tagValue(ev, 'summary');
	return {
		slug,
		lang: ev.tags.find((t) => t[0] === 'l' && t[2] === 'ISO-639-1')?.[1] ?? 'de',
		created_at: ev.created_at,
		published_at: parseInt(tagValue(ev, 'published_at') ?? `${ev.created_at}`, 10) || ev.created_at,
		title,
		summary: summaryTag && summaryTag.length > 0 ? summaryTag : deriveSummary(ev.content ?? ''),
		cover_image: image ? { url: image, alt: title || undefined } : null,
		tags: ev.tags.filter((t) => t[0] === 't' && typeof t[1] === 'string').map((t) => t[1])
	};
}

/**
 * NIP-09: kind:5-events des autors mit `a`-tags `30023:<pubkey>:<slug>`.
 * Gleiche logik wie `filterDeleted` im snapshot — relays muessen loeschungen
 * nicht ausfuehren, viele liefern den geloeschten post weiter aus.
 */
export function deletionsFromEvents(events: NostrEvent[], authorPubkey: string): DeletionMap {
	const prefix = `${POST_KIND}:${authorPubkey}:`;
	const out: DeletionMap = new Map();
	for (const ev of events) {
		if (ev.kind !== 5 || ev.pubkey !== authorPubkey) continue;
		for (const tag of ev.tags) {
			if (tag[0] !== 'a' || typeof tag[1] !== 'string' || !tag[1].startsWith(prefix)) continue;
			const slug = tag[1].slice(prefix.length);
			if (!slug) continue;
			const previous = out.get(slug);
			if (previous === undefined || ev.created_at > previous) out.set(slug, ev.created_at);
		}
	}
	return out;
}

/** Ein post gilt als geloescht, wenn er nicht juenger als die loeschung ist. */
export function isDeleted(post: Pick<PostSummary, 'slug' | 'created_at'>, deletions: DeletionMap): boolean {
	const deletedAt = deletions.get(post.slug);
	return deletedAt !== undefined && post.created_at <= deletedAt;
}

export interface MergeOptions {
	/** Loeschungen, die auf snapshot- UND live-eintraege angewendet werden. */
	deletions?: DeletionMap;
	/**
	 * `generated_at` des snapshots (ISO). Live-only posts, die aelter sind,
	 * fehlen im snapshot absichtlich (z.B. geloescht, aber ein relay kennt
	 * die loeschung nicht) und werden nicht wieder aufgenommen.
	 */
	generatedAt?: string;
}

/**
 * Vereinigt snapshot und live-liste per slug; bei konflikt gewinnt die
 * neuere event-version (created_at). Liefert `null`, wenn sich gegenueber
 * dem snapshot nichts geaendert hat — dann muss nicht neu gerendert werden.
 */
export function mergePosts(
	snapshot: PostSummary[],
	live: PostSummary[],
	opts: MergeOptions = {}
): PostSummary[] | null {
	const deletions = opts.deletions ?? new Map();
	const cutoffRaw = opts.generatedAt ? Date.parse(opts.generatedAt) / 1000 : undefined;
	const cutoff = cutoffRaw !== undefined && Number.isFinite(cutoffRaw) ? cutoffRaw : undefined;

	const bySlug = new Map<string, PostSummary>();
	let changed = false;
	for (const p of snapshot) {
		if (isDeleted(p, deletions)) {
			changed = true;
			continue;
		}
		bySlug.set(p.slug, p);
	}
	for (const p of live) {
		if (isDeleted(p, deletions)) continue;
		const existing = bySlug.get(p.slug);
		if (existing) {
			if (p.created_at <= existing.created_at) continue;
		} else if (cutoff !== undefined && p.created_at <= cutoff) {
			continue;
		}
		bySlug.set(p.slug, p);
		changed = true;
	}
	if (!changed) return null;
	return [...bySlug.values()].sort((a, b) => b.published_at - a.published_at);
}

export interface LiveList {
	posts: PostSummary[];
	deletions: DeletionMap;
}

/** Holt post-liste und loeschungen von den relays; bei fehler leer (snapshot bleibt). */
export async function fetchLivePosts(): Promise<LiveList> {
	try {
		const [{ loadPostList, loadDeletions }, { AUTHOR_PUBKEY_HEX }] = await Promise.all([
			import('./loaders'),
			import('./config')
		]);
		const [events, deletionEvents] = await Promise.all([loadPostList(), loadDeletions()]);
		return {
			posts: events.map(summaryFromEvent).filter((p): p is PostSummary => p !== null),
			deletions: deletionsFromEvents(deletionEvents, AUTHOR_PUBKEY_HEX)
		};
	} catch {
		return { posts: [], deletions: new Map() };
	}
}

/**
 * Startet den live-abgleich fuer eine listen-seite (start, archiv, tag).
 * `apply` wird nur gerufen, wenn sich gegenueber dem snapshot etwas aendert;
 * `filter` schraenkt die live-liste ein (z.B. auf einen tag). Rueckgabe
 * ist die cancel-funktion fuer `onMount`.
 */
export function startLiveMerge(
	snapshot: PostSummary[],
	generatedAt: string | undefined,
	apply: (posts: PostSummary[]) => void,
	filter: (p: PostSummary) => boolean = () => true
): () => void {
	let cancelled = false;
	fetchLivePosts().then(({ posts, deletions }) => {
		if (cancelled) return;
		const merged = mergePosts(snapshot, posts.filter(filter), { deletions, generatedAt });
		if (merged) apply(merged);
	});
	return () => {
		cancelled = true;
	};
}

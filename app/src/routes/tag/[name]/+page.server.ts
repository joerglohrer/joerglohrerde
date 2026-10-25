import { readSnapshotIndex } from '$lib/snapshot/read.server';
import { isPrerenderableTag } from '$lib/snapshot/guards';
import type { EntryGenerator } from './$types';

/**
 * Eine seite pro tag aus dem snapshot; unbekannte und nicht prerenderbare
 * tags (siehe isPrerenderableTag) rendert die SPA ueber den fallback.
 */
export const entries: EntryGenerator = async () => {
	const idx = await readSnapshotIndex();
	const names = new Set<string>();
	for (const p of idx.posts) for (const tag of p.tags) if (isPrerenderableTag(tag)) names.add(tag);
	return [...names].map((name) => ({ name }));
};

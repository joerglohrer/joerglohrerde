import { loadSnapshotIndex } from '$lib/snapshot/client';
import { hasTag } from '$lib/snapshot/guards';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params, fetch }) => {
	let tagName: string;
	try {
		tagName = decodeURIComponent(params.name);
	} catch {
		tagName = params.name;
	}
	const index = await loadSnapshotIndex(fetch);
	const posts = index.posts.filter(hasTag(tagName));
	return { tagName, posts, generated_at: index.generated_at };
};

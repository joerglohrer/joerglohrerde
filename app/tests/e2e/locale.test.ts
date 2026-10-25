import { expect, test } from '@playwright/test';

test('EN-Locale: Startseite hydriert ohne Mismatch und wechselt danach die Sprache', async ({ page }) => {
	// Die seiten sind mit locale 'de' prerendert. Ein EN-besucher darf die
	// hydration nicht gegen das falsche markup laufen lassen (svelte wuerde
	// `hydration_mismatch` warnen und die seite neu mounten).
	const hydrationWarnings: string[] = [];
	page.on('console', (msg) => {
		if (/hydration/i.test(msg.text())) hydrationWarnings.push(msg.text());
	});
	await page.addInitScript(() => window.localStorage.setItem('locale', 'en'));
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 2, name: /Latest posts/ })).toBeVisible();
	// Nach dem wechsel steht nur noch die EN-liste da.
	const index = (await (await page.request.get('/snapshot-data/index.json')).json()) as {
		posts: { slug: string; lang: string }[];
	};
	const enPaths = new Set(index.posts.filter((p) => p.lang === 'en').map((p) => `/${p.slug}/`));
	expect(enPaths.size).toBeGreaterThan(0);
	const cards = page.locator('a.card');
	await expect(cards.first()).toBeVisible({ timeout: 15_000 });
	await expect(cards).toHaveCount(Math.min(enPaths.size, 5));
	for (const href of await cards.evaluateAll((els) => els.map((e) => e.getAttribute('href')))) {
		expect(enPaths.has(href ?? '')).toBe(true);
	}
	expect(hydrationWarnings).toEqual([]);
});

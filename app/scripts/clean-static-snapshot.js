// Laeuft als npm-`predev`/`prebuild`-hook. Bis Oktober 2026 kopierte das
// deploy-skript die snapshot-JSONs nach static/snapshot-data/; seitdem
// prerendert SvelteKit /snapshot-data/ selbst (app/src/routes/snapshot-data/).
// Liegt der alte ordner noch im checkout, gewinnt er als static-asset gegen
// die route — die rohen JSONs haben kein content_html, die postseiten
// bleiben leer. Deshalb hier bei jedem start weg damit.
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'snapshot-data');
if (existsSync(dir)) {
	rmSync(dir, { recursive: true, force: true });
	console.log(`clean-static-snapshot: veraltetes ${dir} entfernt`);
}

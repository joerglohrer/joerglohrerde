#!/usr/bin/env bash
# Doppelpush: erst Forgejo (führende Quelle), dann GitHub (Spiegel).
# Die neue Forgejo-Instanz (VM 230) spiegelt nicht mehr selbst nach außen,
# deshalb geht derselbe Stand von der Arbeitskopie aus an beide Remotes.
# GitHub wird nur bedient, wenn der Push nach Forgejo geklappt hat.
#
# Erwartet ein Remote namens `forgejo` und eines, dessen URL auf github.com
# zeigt (Name egal). Argumente gehen an beide Pushes, Default: aktueller Zweig.
#
#   ./scripts/push-beide.sh            # aktueller Zweig
#   ./scripts/push-beide.sh main --tags

set -euo pipefail
cd "$(dirname "$0")/.."

if ! git remote get-url forgejo >/dev/null 2>&1; then
  echo "FEHLER: Remote 'forgejo' fehlt." >&2
  echo "  git remote add forgejo ssh://git@192.168.178.228:2222/joerglohrer/joerglohrerde.git" >&2
  exit 1
fi

GITHUB_REMOTE=""
for r in $(git remote); do
  if git remote get-url "$r" | grep -q 'github\.com'; then
    GITHUB_REMOTE="$r"
    break
  fi
done
if [ -z "$GITHUB_REMOTE" ]; then
  echo "FEHLER: kein Remote mit github.com-URL gefunden." >&2
  exit 1
fi

if [ "$#" -eq 0 ]; then
  set -- "$(git rev-parse --abbrev-ref HEAD)"
fi

echo "→ forgejo"
git push forgejo "$@"
echo "→ $GITHUB_REMOTE (GitHub)"
git push "$GITHUB_REMOTE" "$@"

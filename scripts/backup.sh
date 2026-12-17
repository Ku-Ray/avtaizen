#!/usr/bin/env bash
# 後から取り直せない記録を、非公開のリポジトリ（Ku-Ray/fanza-kiroku-backup）にも置く（12-17 Ray OK・毎週月曜の朝。daily.yml から）
#   ledger/   作品と女優の変化の台帳（scripts/ledger.mjs）
#   prices/   価格の記録（月ごとに1つ・その月の最後の状態）
#   banzuke/  AV番付の台帳（毎日の順位・週間番付）
# 消さない・足すだけ（rsync に --delete を付けない）。中身はログに出さない
set -euo pipefail
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/id_backup -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
B=$(mktemp -d)
"$(dirname "$0")/retry.sh" sh -c 'rm -rf "$0"; git clone -q --depth 1 git@github.com:Ku-Ray/fanza-kiroku-backup.git "$0"' "$B"
mkdir -p "$B/ledger" "$B/prices" "$B/banzuke/days"
rsync -a data/ledger/ "$B/ledger/"
gzip -9nc data/prices.sqlite > "$B/prices/$(TZ=Asia/Tokyo date +%Y-%m).sqlite.gz"
T=$(mktemp -d)
"$(dirname "$0")/retry.sh" rsync -az -e "ssh -i $HOME/.ssh/id_deploy" "$REMOTE:avbanzuke-data/banzuke/" "$T/"
for f in "$T"/days/*.json; do gzip -9nc "$f" > "$B/banzuke/days/$(basename "$f").gz"; done
rsync -a --exclude days "$T/" "$B/banzuke/"
cd "$B"
git config user.name kiroku-backup; git config user.email kiroku-backup@users.noreply.github.com
git add -A
if git diff --cached --quiet; then echo "backup: 変わりなし"; exit 0; fi
git commit -qm "控え $(TZ=Asia/Tokyo date +%F)"
git push -q origin HEAD:main
echo "backup: OK 台帳 $(ls ledger/works | wc -l | tr -d ' ')日分・番付 $(ls banzuke/days | wc -l | tr -d ' ')日分・全体 $(du -sh --exclude=.git . | cut -f1)"

#!/bin/sh
# 取得→ビルド→サーバーへ公開（手元の Mac から。毎日の定時は .github/workflows/daily.yml が同じことをする）
#   sh deploy.sh            … サーバーの保管データを取る→毎日の取得→ビルド→公開
#   SKIP_FETCH=1 sh deploy.sh … 取得せずに今の data/ でビルドして公開
set -eu
cd "$(dirname "$0")"
# .env に DEPLOY_REMOTE（user@host）と DEPLOY_KEY（鍵のパス）
set -a; . ./.env; set +a
SSH="ssh -i $DEPLOY_KEY -o IdentitiesOnly=yes"
REMOTE=$DEPLOY_REMOTE
# 公開フォルダ（追加ドメインのドキュメントルート）
DOCROOT=${DOCROOT:-public_html/avtaizen.com}
mkdir -p data
# サーバーの保管データ（~/avtaizen-data。公開フォルダの外）の方が新しければ取る
rsync -azu -e "$SSH" "$REMOTE:avtaizen-data/" data/ 2>/dev/null || true
if [ -z "${SKIP_FETCH:-}" ]; then
  node --env-file=.env scripts/fetch.mjs daily
  rsync -az --delete -e "$SSH" data/ "$REMOTE:avtaizen-data/"
fi
npm run build
# 中身の変わったファイルだけ送る（-c）。消えた作品のページはサーバーからも消す
rsync -azc --delete --exclude cgi-bin --exclude .well-known -e "$SSH" dist/ "$REMOTE:$DOCROOT/"
echo "公開しました：https://avtaizen.com/"
node scripts/indexnow.mjs || true

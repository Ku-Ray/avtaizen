#!/bin/bash
# サーバーの cron から AV大全 の毎朝の処理（daily.yml）を起こす。daily も full も全件を取る（月曜の full は名前だけの違い）
#   置き場所：サーバーの ~/bin/avtaizen_dispatch.sh。cron：0 5 * * * $HOME/bin/avtaizen_dispatch.sh
#   鍵：~/.x_dispatch_token（GitHub の token。このリポジトリの Actions に書き込める権限が要る）
TOKEN_FILE="$HOME/.x_dispatch_token"
[ -s "$TOKEN_FILE" ] || exit 0
MODE=daily
[ "$(TZ=Asia/Tokyo date +%u)" = "1" ] && MODE=full
for wait in 0 60 300; do
  sleep $wait
  curl -sf -X POST \
    -H "Authorization: Bearer $(cat "$TOKEN_FILE")" \
    -H "Accept: application/vnd.github+json" \
    https://api.github.com/repos/Ku-Ray/avtaizen/actions/workflows/daily.yml/dispatches \
    -d "{\"ref\":\"main\",\"inputs\":{\"mode\":\"$MODE\"}}" && { echo "$(TZ=Asia/Tokyo date '+%F %T') 起動 $MODE" >> "$HOME/avtaizen_dispatch.log"; exit 0; }
done
echo "$(TZ=Asia/Tokyo date '+%F %T') dispatch 失敗" >> "$HOME/avtaizen_dispatch.log"

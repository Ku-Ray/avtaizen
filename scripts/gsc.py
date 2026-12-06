# Search Console：ページの種類ごとの表示・クリック・平均順位と、サイトマップの送信件数を data/gsc/YYYY-MM-DD.json に保存する
#   python3 scripts/gsc.py [日数=7] [--print]
# 鍵：環境変数 GSC_KEY（サービスアカウントの JSON の中身）か GSC_KEY_FILE（ファイルの場所）
# Actions のログは公開なので、--print を付けないときは数字を出さない
import os, sys, json, datetime, warnings, collections
warnings.filterwarnings("ignore")
from google.oauth2 import service_account
from googleapiclient.discovery import build

SITE = "sc-domain:avtaizen.com"
SCOPES = ["https://www.googleapis.com/auth/webmasters.readonly"]
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if not a.startswith("--")]
days = int(args[0]) if args else 7
if os.environ.get("GSC_KEY"):
    creds = service_account.Credentials.from_service_account_info(json.loads(os.environ["GSC_KEY"]), scopes=SCOPES)
else:
    creds = service_account.Credentials.from_service_account_file(os.environ["GSC_KEY_FILE"], scopes=SCOPES)
svc = build("searchconsole", "v1", credentials=creds, cache_discovery=False)
today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date()
end = today - datetime.timedelta(days=2)
start = end - datetime.timedelta(days=days - 1)

def kind(url):
    path = url.split("avtaizen.com", 1)[-1] or "/"
    for k in ["works", "actress", "series", "maker", "label", "genre", "date", "ranking"]:
        if path.startswith(f"/{k}/") or path == f"/{k}": return k
    return path if path in ("/", "/sale", "/cheap", "/new", "/upcoming") else "other"

rows, start_row = [], 0
while True:
    r = svc.searchanalytics().query(siteUrl=SITE, body={"startDate": str(start), "endDate": str(end), "dimensions": ["page"], "rowLimit": 25000, "startRow": start_row}).execute().get("rows", [])
    rows += r
    if len(r) < 25000: break
    start_row += 25000
agg = collections.defaultdict(lambda: {"pages": 0, "impressions": 0, "clicks": 0, "pos_w": 0.0})
for r in rows:
    a = agg[kind(r["keys"][0])]
    a["pages"] += 1; a["impressions"] += r["impressions"]; a["clicks"] += r["clicks"]; a["pos_w"] += r["position"] * r["impressions"]
out = {"range": [str(start), str(end)], "kinds": {k: {"pages": v["pages"], "impressions": v["impressions"], "clicks": v["clicks"], "position": round(v["pos_w"] / v["impressions"], 1) if v["impressions"] else None} for k, v in sorted(agg.items(), key=lambda x: -x[1]["impressions"])}}
out["sitemaps"] = [{"path": s["path"], "submitted": sum(int(c.get("submitted", 0)) for c in s.get("contents", [])), "lastDownloaded": s.get("lastDownloaded")} for s in svc.sitemaps().list(siteUrl=SITE).execute().get("sitemap", [])]
os.makedirs(os.path.join(REPO, "data/gsc"), exist_ok=True)
json.dump(out, open(os.path.join(REPO, f"data/gsc/{today}.json"), "w"), ensure_ascii=False, indent=1)
if "--print" not in sys.argv:
    print(f"gsc: data/gsc/{today}.json に保存しました")
    sys.exit()
print(f"{start}〜{end}（{days}日）")
for k, v in out["kinds"].items(): print(f"  {k:10} 表示ページ {v['pages']:>6,}・表示 {v['impressions']:>7,}・クリック {v['clicks']:>5,}・平均順位 {v['position']}")
if not out["kinds"]: print("  まだ表示なし")
for s in out["sitemaps"]: print(f"  サイトマップ {s['path']} 送信 {s['submitted']:,}・最終読み込み {s['lastDownloaded']}")

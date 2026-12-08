# GA4 のカスタム定義（イベント単位）とキーイベントを登録する（1回きり・何度流しても同じ結果）
# 鍵：GA4_KEY_FILE（プロパティの編集者のサービスアカウント）
import os, sys, warnings
warnings.filterwarnings("ignore")
from google.oauth2 import service_account
from googleapiclient.discovery import build

PROPERTY = "properties/568271514"
DIMS = {"placement": "置き場所", "page_type": "ページの種類", "work_cid": "品番", "dest": "行き先",
        "sample_kind": "サンプルの種類", "search_hit": "検索の当たり", "search_term": "検索した語"}
creds = service_account.Credentials.from_service_account_file(os.path.expanduser(os.environ["GA4_KEY_FILE"]),
    scopes=["https://www.googleapis.com/auth/analytics.edit"])
admin = build("analyticsadmin", "v1beta", credentials=creds, cache_discovery=False)
have = {d["parameterName"] for d in admin.properties().customDimensions().list(parent=PROPERTY).execute().get("customDimensions", [])}
for param, name in DIMS.items():
    if param in have: print("あり", param); continue
    admin.properties().customDimensions().create(parent=PROPERTY, body={"parameterName": param, "displayName": name, "scope": "EVENT"}).execute()
    print("登録", param)
keys = {k["eventName"] for k in admin.properties().keyEvents().list(parent=PROPERTY).execute().get("keyEvents", [])}
if "fanza_click" in keys: print("あり キーイベント fanza_click")
else:
    admin.properties().keyEvents().create(parent=PROPERTY, body={"eventName": "fanza_click", "countingMethod": "ONCE_PER_EVENT"}).execute()
    print("登録 キーイベント fanza_click")

// 価格の記録（data/prices.sqlite）。scripts/fetch.mjs が取得のたびに追記する
// 作品が多いので毎日の行は持たず、価格・定価・セールが同じ間を1行（start〜end）にまとめる
// 取得できなかった日は end が伸びないので、記録の日数（days）に入らない
// data/ は公開フォルダの外（DMM API 規約 第9条1項(8)）。価格の保存と推移の表示は DMM に確認済み
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const PRICES_DB = process.env.AV_PRICES_DB ?? 'data/prices.sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS price_runs (
  cid TEXT NOT NULL,
  start TEXT NOT NULL,        -- この値を最初に記録した日（JST）
  end TEXT NOT NULL,          -- この値を最後に記録した日（JST）
  days INTEGER NOT NULL,      -- この間に実際に記録した日数
  price INTEGER,
  list_price INTEGER,
  campaign TEXT,
  PRIMARY KEY (cid, start)
);
CREATE TABLE IF NOT EXISTS campaigns (
  cid TEXT NOT NULL,
  name TEXT NOT NULL,
  date_begin TEXT NOT NULL,
  date_end TEXT,
  PRIMARY KEY (cid, name, date_begin)
);
`;

export function openPrices(path = PRICES_DB) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  return db;
}

// その日に取得した作品の価格を記録する。同じ日に2回流しても1日分にしか数えない
export function recordPrices(db, works, date) {
  const last = db.prepare('SELECT start, end, price, list_price, campaign FROM price_runs WHERE cid = ? ORDER BY start DESC LIMIT 1');
  const extend = db.prepare('UPDATE price_runs SET end = ?, days = days + 1 WHERE cid = ? AND start = ?');
  const replace = db.prepare('UPDATE price_runs SET price = ?, list_price = ?, campaign = ? WHERE cid = ? AND start = ?');
  const insert = db.prepare('INSERT INTO price_runs (cid, start, end, days, price, list_price, campaign) VALUES (?, ?, ?, 1, ?, ?, ?)');
  const campaign = db.prepare(`INSERT INTO campaigns (cid, name, date_begin, date_end) VALUES (?, ?, ?, ?)
    ON CONFLICT(cid, name, date_begin) DO UPDATE SET date_end = excluded.date_end`);
  let changed = 0;
  db.exec('BEGIN');
  try {
    for (const work of works) {
      if (work.price === undefined) continue;
      const value = [work.price, work.listPrice ?? null, work.sale?.title ?? null];
      const row = last.get(work.cid);
      const same = row && row.price === value[0] && row.list_price === value[1] && row.campaign === value[2];
      if (row && row.end === date) {
        // 同じ日の2回目：値が変わっていればその日の値を新しい方にする（その日1日だけの行のとき）
        if (!same && row.start === date) replace.run(...value, work.cid, row.start);
        else if (!same) {
          db.prepare('UPDATE price_runs SET end = ?, days = days - 1 WHERE cid = ? AND start = ?').run(previousDay(date), work.cid, row.start);
          insert.run(work.cid, date, date, ...value);
          changed += 1;
        }
      } else if (same) extend.run(date, work.cid, row.start);
      else {
        insert.run(work.cid, date, date, ...value);
        changed += 1;
      }
      if (work.sale?.title && work.sale.begin) campaign.run(work.cid, work.sale.title, work.sale.begin, work.sale.end ?? null);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return changed;
}

const previousDay = (date) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

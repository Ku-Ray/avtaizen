// 特定済の全件取得（.github/workflows/identify.yml）の途中かどうか。途中なら exit 0（daily は特定済を動かさず、identify.json を書き戻さない）
//   途中＝av-wiki の全件が終わっていない、または seesaa の wiki の残りが 500 件より多い（まだ一度も回していないときも途中とみる）
import { existsSync, readFileSync } from 'node:fs';
const file = 'data/identify.json';
const store = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
const busy = Boolean(store) && (store.backfill?.done === false || (store.seesaaPending ?? Infinity) > 500);
process.exit(busy ? 0 : 1);

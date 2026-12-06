// dist のファイル数（サーバーの inode の上限に気をつける）。5.5万を超えたら警告、7万を超えたら止める
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
let files = 0;
let dirs = 0;
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) { dirs += 1; walk(join(dir, entry.name)); } else files += 1;
  }
};
walk('dist');
const total = files + dirs;
console.log(`dist：ファイル ${files.toLocaleString()}・フォルダ ${dirs.toLocaleString()}（inode 約 ${total.toLocaleString()}）`);
if (total > 70000) { console.error('inode が7万を超えた。公開せずに止めます（カタログの期間 CATALOG_DAYS を縮めるか、プランを上げる）'); process.exit(1); }
if (total > 55000) console.warn('⚠ inode が5.5万を超えた。サーバーの上限を確認する');

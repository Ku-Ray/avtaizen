import { defineConfig } from 'astro/config';

// 1ページ1ファイル（/works/nhdtc-271 → dist/works/nhdtc-271.html）。サーバーの inode を節約する
// 拡張子なしの URL で開けるようにするのは public/.htaccess
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://avtaizen.com',
  trailingSlash: 'never',
  build: { format: 'file', concurrency: 4, inlineStylesheets: 'always' },
  compressHTML: true,
});

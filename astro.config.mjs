import { defineConfig } from 'astro/config';

// 1ページ1ファイル（/works/nhdtc-271 → dist/works/nhdtc-271.html）。サーバーの inode を節約する
// 拡張子なしの URL で開けるようにするのは public/.htaccess
// CSS は全ページで1つのファイル（ページに埋め込むと1ページ約20KB増える）
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://avtaizen.com',
  trailingSlash: 'never',
  build: { format: 'file', concurrency: 4, inlineStylesheets: 'never' },
  compressHTML: true,
});

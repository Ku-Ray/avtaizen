// 新作の RSS（12-09 SEO レビュー④）：発売済みの新しい作品 100 本。アンテナ・RSS 収集サイトへの登録用（クロールの入口とアクセス）
// 文章は API のデータだけ（品番・作品名・出演・発売日・メーカー）
import { SITE } from '../site';
import { castOf, isFanCast, isUpcoming, works } from '../lib/data';

const esc = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const rfc822 = (date: string) => new Date(`${date}T10:00:00+09:00`).toUTCString();

export const GET = () => {
  const list = works.filter((work) => !isUpcoming(work)).slice(0, 100);
  const items = list.map((work) => {
    const cast = castOf(work).map((a) => a.name).join('、');
    const title = `${work.code} ${work.title.length > 60 ? `${work.title.slice(0, 60)}…` : work.title}${cast ? `（${cast}）` : ''}`;
    const desc = `${work.code}${cast ? `の女優は${cast}${isFanCast(work) ? '（特定済）' : ''}` : ''}。${work.maker ? `${work.maker.name}・` : ''}${work.date}発売。FANZA公式の無料サンプル動画つき。`;
    const url = `${SITE.url}/works/${work.slug}`;
    return `<item><title>${esc(title)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid><pubDate>${rfc822(work.date)}</pubDate><description>${esc(desc)}</description><enclosure url="${esc(work.image)}" type="image/jpeg" length="0"/></item>`;
  });
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(SITE.fullName)}｜新作</title><link>${SITE.url}/new</link><atom:link href="${SITE.url}/feed.xml" rel="self" type="application/rss+xml"/><description>FANZAの新作AVを品番・出演女優つきで毎日更新</description><language>ja</language>${items.join('')}</channel></rss>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};

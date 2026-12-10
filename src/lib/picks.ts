// 「迷ったらこの3本」（12-10 行動経済学レビュー B3：選択過多を減らす）。売れ筋1位・評価が一番高い（5件以上）・一番新しい（発売済み）。重ならないように選ぶ
import { today } from './data';
import type { Book } from '../components/BookGrid.astro';

export function pickTrio<T extends Book>(rank: T[], pool: T[]): { books: T[]; labels: string[] } {
  const used = new Set<string>();
  const books: T[] = [];
  const labels: string[] = [];
  const add = (book: T | undefined, label: string) => {
    if (!book || used.has(book.cid)) return;
    used.add(book.cid);
    books.push(book);
    labels.push(label);
  };
  add(rank[0], '売れ筋1位');
  const all = [...rank, ...pool].filter((book) => book.date <= today);
  const rated = all.filter((book) => (book.reviewCount ?? 0) >= 5 && !used.has(book.cid)).sort((a, b) => (b.reviewAverage ?? 0) - (a.reviewAverage ?? 0) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0))[0];
  if (rated) add(rated, `評価がいちばん高い ★${rated.reviewAverage!.toFixed(2)}`);
  const newest = all.filter((book) => !used.has(book.cid)).sort((a, b) => b.date.localeCompare(a.date))[0];
  add(newest, 'いちばん新しい');
  return { books, labels };
}
// 売れ筋の順位（カードに「売れ筋◯位」・B6 社会的証明）
export const withRank = <T extends Book>(list: T[], rank: Book[]): (T & { rankNo?: number })[] => {
  const order = new Map(rank.map((book, index) => [book.cid, index + 1]));
  return list.map((book) => ({ ...book, rankNo: order.get(book.cid) }));
};

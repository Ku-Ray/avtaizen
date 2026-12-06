// 発売日のカレンダー（月ごと）
import { byDate, today } from './data';

export const months = [...new Set([...byDate.keys()].map((date) => date.slice(0, 7)))].sort().reverse();

export function weeksOf(month: string) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: ({ date: string; day: number; n: number; today: boolean } | null)[] = Array(first).fill(null);
  for (let day = 1; day <= days; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    cells.push({ date, day, n: byDate.get(date)?.length ?? 0, today: date === today });
  }
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
export const monthLabel = (month: string) => `${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月`;

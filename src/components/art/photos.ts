import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Photo = { id: string; title: string; location: string; alt: string; ratio: number; focus: string };

export const all: Photo[] = JSON.parse(readFileSync(join(process.cwd(), 'public/config/photos.json'), 'utf-8'));

const by = new Map(all.map((p) => [p.id, p]));
export const columns = ['aa ai ak ad', 'ab al aj ae', 'ac ag ah af']
  .map((ids) => ids.split(' ').flatMap((id) => by.get(id) ?? []));
const placed = new Set(columns.flat());
const tall = (c: Photo[]) => c.reduce((n, p) => n + 1 / p.ratio, 0);
all.filter((p) => !placed.has(p)).forEach((p) => {
  columns.reduce((a, b) => (tall(b) < tall(a) ? b : a)).push(p);
});

export const attrs = (p: Photo) => ({
  src: `/photos/${p.id}.jpg`,
  alt: p.alt,
  loading: 'lazy' as const,
  decoding: 'async' as const,
  style: `--r:${p.ratio};object-position:${p.focus}`,
});

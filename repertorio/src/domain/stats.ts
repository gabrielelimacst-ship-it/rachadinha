import { experienceDate, experienceScore, isFinished, KINDS } from "./rules";
import type { Entry, Experience, Goal, Kind } from "./types";

export interface Completion { entry: Entry; exp: Experience; date: string | null; repeat: boolean }

/** Toda vez que uma obra foi terminada, em ordem. `repeat` = já tinha sido terminada antes. */
export function completions(entries: Entry[]): Completion[] {
  return entries
    .flatMap((entry) => entry.experiences.filter(isFinished).map((exp, i) => ({ entry, exp, date: experienceDate(exp), repeat: i > 0 })))
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.exp.created_at.localeCompare(b.exp.created_at));
}
export const inYear = (cs: Completion[], year: number) => cs.filter((c) => c.date?.startsWith(`${year}-`));

const firstPerWork = (cs: Completion[]) => {
  const seen = new Set<string>();
  return cs.filter((c) => !seen.has(c.entry.work_id) && seen.add(c.entry.work_id));
};
export const countByKind = (cs: Completion[]) =>
  Object.fromEntries(KINDS.map((k) => [k, firstPerWork(cs.filter((c) => c.entry.work.kind === k)).length])) as Record<Kind, number>;

/** Doze meses, por categoria; dentro do período, cada obra conta uma vez. */
export function monthly(cs: Completion[]): Record<Kind, number>[] {
  const months = Array.from({ length: 12 }, () => ({ filme: 0, serie: 0, livro: 0 }));
  for (const c of firstPerWork(cs)) if (c.date) months[Number(c.date.slice(5, 7)) - 1][c.entry.work.kind]++;
  return months;
}

export interface GoalProgress { done: number; pct: number; remaining: number; perMonth: number | null; repeats: number; months: number[] }

/** `today` em AAAA-MM-DD. perMonth = ritmo para completar, contando o mês atual; nulo se cumprida ou se o ano acabou. */
export function goalProgress(goal: Goal, all: Completion[], today: string): GoalProgress {
  const year = inYear(all, goal.year).filter((c) => c.entry.work.kind === goal.kind);
  const counted = goal.count_mode === "todas" ? year : goal.count_mode === "so_primeira_vez" ? year.filter((c) => !c.repeat) : firstPerWork(year);
  const done = counted.length, remaining = Math.max(0, goal.target - done), now = Number(today.slice(0, 4));
  const left = goal.year > now ? 12 : goal.year < now ? 0 : 13 - Number(today.slice(5, 7));
  const months = Array<number>(12).fill(0);
  for (const c of counted) months[Number(c.date!.slice(5, 7)) - 1]++;
  return { done, remaining, months, pct: Math.round((done / goal.target) * 100), perMonth: remaining && left ? remaining / left : null, repeats: year.filter((c) => c.repeat).length };
}

const mean = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : null);
export interface Ranked { name: string; count: number; score: number | null; rated: number }

/** Agrupa obras (não sessões) por gênero, diretor, autor, ator… */
export function rank(entries: Entry[], names: (e: Entry) => string[]): Ranked[] {
  const g = new Map<string, Entry[]>();
  for (const e of entries) for (const n of new Set(names(e))) g.set(n, [...(g.get(n) ?? []), e]);
  return [...g].map(([name, es]) => {
    const s = es.flatMap((e) => e.score ?? []);
    return { name, count: es.length, score: mean(s), rated: s.length };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}
/** Com menos que isso, uma média é acaso, não preferência. */
export const MIN_SAMPLE = 3;
export const bestRated = (r: Ranked[]) => r.filter((x) => x.rated >= MIN_SAMPLE).sort((a, b) => b.score! - a.score! || b.rated - a.rated);

/** 11 faixas: 0, 1, … 10 (nota arredondada). */
export function distribution(scores: number[]): number[] {
  const d = Array<number>(11).fill(0);
  for (const s of scores) d[Math.round(s)]++;
  return d;
}

export function summary(entries: Entry[], cs: Completion[]) {
  const works = [...new Set(cs.map((c) => c.entry))];
  const scores = cs.flatMap((c) => experienceScore(c.exp) ?? []);
  let pages = 0, minutes = 0, unknown = 0;
  for (const c of cs) {
    const w = c.entry.work;
    if (w.kind === "livro") { if (w.pages) pages += w.pages; else unknown++; }
    else {
      const m = w.kind === "filme" ? w.runtime_min : w.runtime_min && w.episodes_count ? w.runtime_min * w.episodes_count : null;
      if (m) minutes += m; else unknown++;
    }
  }
  return { works, scores, mean: mean(scores), pages, minutes, unknown, repeats: cs.filter((c) => c.repeat).length, dropped: entries.filter((e) => e.status === "abandonado").length };
}

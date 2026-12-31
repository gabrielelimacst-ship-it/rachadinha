import type { Curation, Entry, Experience, Kind, Outcome, Rating, Status } from "./types";

/** Nota = Σ(nota × peso) ÷ Σ(pesos), só com critérios avaliados. O banco refaz esta conta ao salvar; aqui é a prévia. */
export function weightedScore(items: { weight: number; score: number | null | undefined }[]): number | null {
  const rated = items.filter((i) => i.score != null);
  const total = rated.reduce((a, i) => a + i.weight, 0);
  return total ? rated.reduce((a, i) => a + i.score! * i.weight, 0) / total : null;
}

/** A nota geral dada à mão, quando existe, vale mais que a média. */
export const ratingValue = (r: Rating) => r.manual_score ?? r.weighted_score;
export const currentRating = (e: Experience): Rating | undefined => e.ratings[e.ratings.length - 1];
export const experienceScore = (e: Experience) => { const r = currentRating(e); return r ? ratingValue(r) : null; };
export const experienceDate = (e: Experience) => e.finished_on ?? e.started_on;

/** Sem data vem primeiro: "não lembro quando" é tratado como o registro mais antigo. */
export const byDate = (a: Experience, b: Experience) =>
  (experienceDate(a) ?? "").localeCompare(experienceDate(b) ?? "") || (a.at_time ?? "").localeCompare(b.at_time ?? "") || a.created_at.localeCompare(b.created_at);

/** Nota da obra = a da experiência completa avaliada mais recente (temporada só conta se não houver outra). */
export function entryScore(experiences: Experience[]): number | null {
  const rated = [...experiences].sort(byDate).filter((e) => experienceScore(e) != null);
  const e = rated.filter((x) => x.season_number == null).pop() ?? rated.pop();
  return e ? experienceScore(e) : null;
}

/** Status sugerido depois de um registro. Terminar uma temporada nunca conclui a série. */
export function statusAfter(outcome: Outcome, season: number | null, current: Status | undefined, finishedBefore: boolean): Status {
  if (outcome === "abandonada") return "abandonado";
  if (outcome === "concluida" && season == null) return finishedBefore ? "repetido" : "concluido";
  if (season != null && (current === "concluido" || current === "repetido")) return current;
  return "consumindo";
}

export const isFinished = (e: Experience) => e.outcome === "concluida" && e.season_number == null;

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const matches = (haystack: (string | null | undefined)[], needle: string) => {
  const h = fold(haystack.filter(Boolean).join(" "));
  return fold(needle).split(/\s+/).every((w) => h.includes(w));
};

/** Outras edições do mesmo livro que já estão na biblioteca (mesmo título principal e autor em comum). */
export function otherEditions(entries: Entry[], book: { title: string; authors?: string[]; original_title?: string | null }, exceptId?: string): Entry[] {
  const main = (t: string) => fold(t.split(":")[0]).trim();
  const authors = (book.authors ?? []).map(fold);
  return entries.filter((e) => e.work.kind === "livro" && e.work_id !== exceptId && main(e.work.title) === main(book.title) &&
    e.work.authors.some((a) => authors.includes(fold(a))));
}

export function sortCuration(c: Curation, entry: (id: string) => Entry | undefined) {
  const rows = c.curation_items.flatMap((i) => { const e = entry(i.work_id); return e ? [{ item: i, entry: e }] : []; });
  const cmp: Record<Curation["sort_mode"], (a: (typeof rows)[0], b: (typeof rows)[0]) => number> = {
    manual: (a, b) => a.item.position - b.item.position,
    nota: (a, b) => (b.entry.score ?? -1) - (a.entry.score ?? -1),
    data: (a, b) => b.item.added_at.localeCompare(a.item.added_at),
    titulo: (a, b) => a.entry.title.localeCompare(b.entry.title, "pt-BR"),
  };
  return rows.sort(cmp[c.sort_mode]);
}

export const people = (e: Entry): string[] =>
  e.work.kind === "livro" ? e.work.authors : e.work.kind === "filme" ? e.work.directors : e.work.creators;

export const KINDS: Kind[] = ["filme", "serie", "livro"];

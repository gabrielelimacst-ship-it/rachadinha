import { describe, expect, it } from "vitest";
import { entryScore, matches, otherEditions, statusAfter, weightedScore } from "./rules";
import { bestRated, completions, countByKind, goalProgress, inYear, monthly, rank } from "./stats";
import type { Entry, Experience, Goal, Kind } from "./types";

let n = 0;
const exp = (finished_on: string | null, o: Partial<Experience> & { nota?: number } = {}): Experience => ({
  id: `x${++n}`, work_id: "", season_number: null, outcome: "concluida", started_on: null, finished_on, at_time: null, company: null, place: null,
  platform: null, mood: null, impressions: null, comments: null, quotes: [], photos: [], created_at: String(n).padStart(5, "0"),
  ratings: o.nota == null ? [] : [{ id: "", experience_id: "", weighted_score: o.nota, manual_score: null, created_at: "", rating_scores: [] }], ...o,
});
const entry = (id: string, kind: Kind, experiences: Experience[], work: object = {}, genres: string[] = []): Entry =>
  ({ work_id: id, work: { id, kind, title: id, authors: [], ...work }, title: id, genres, tags: [], experiences, score: entryScore(experiences) }) as unknown as Entry;

describe("nota", () => {
  it("redistribui o peso dos critérios não avaliados", () => {
    expect(weightedScore([{ weight: 3, score: 8 }, { weight: 1, score: 6 }, { weight: 5, score: null }])).toBe(7.5);
  });
  it("trata zero como nota e ausência como ausência", () => {
    expect(weightedScore([{ weight: 1, score: 0 }, { weight: 1, score: 10 }])).toBe(5);
    expect(weightedScore([{ weight: 1, score: undefined }])).toBeNull();
  });
  it("usa a experiência completa mais recente, não a temporada", () => {
    expect(entryScore([exp("2026-01-01", { nota: 6 }), exp("2027-01-01", { nota: 9 }), exp("2028-01-01", { nota: 2, season_number: 1 })])).toBe(9);
  });
});

describe("status", () => {
  it("terminar uma temporada não conclui a série", () => expect(statusAfter("concluida", 2, "consumindo", false)).toBe("consumindo"));
  it("rever uma temporada não desfaz a conclusão", () => expect(statusAfter("concluida", 1, "concluido", true)).toBe("concluido"));
  it("segunda vez vira repetido", () => expect(statusAfter("concluida", null, "concluido", true)).toBe("repetido"));
});

describe("metas e contagem", () => {
  const all = completions([
    entry("a", "filme", [exp("2026-05-01"), exp("2027-01-10"), exp("2027-02-10")]),
    entry("b", "filme", [exp("2027-03-05")]),
    entry("c", "filme", [exp("2027-03-05", { outcome: "abandonada" }), exp(null)]),
    entry("d", "serie", [exp("2027-04-01", { season_number: 1 })]),
  ]);
  const goal = (count_mode: Goal["count_mode"]): Goal => ({ year: 2027, kind: "filme", target: 12, count_mode });
  it("conta conforme a regra escolhida", () => {
    expect(goalProgress(goal("unicas"), all, "2027-03-15").done).toBe(2);
    expect(goalProgress(goal("todas"), all, "2027-03-15").done).toBe(3);
    expect(goalProgress(goal("so_primeira_vez"), all, "2027-03-15").done).toBe(1);
    expect(goalProgress(goal("unicas"), all, "2027-03-15").repeats).toBe(2);
  });
  it("calcula o ritmo contando o mês atual", () => {
    expect(goalProgress(goal("unicas"), all, "2027-03-15").perMonth).toBe(1);
    expect(goalProgress(goal("unicas"), all, "2028-01-01").perMonth).toBeNull();
  });
  it("temporada, abandono e data desconhecida ficam fora do ano", () => {
    expect(countByKind(inYear(all, 2027))).toEqual({ filme: 2, serie: 0, livro: 0 });
    expect(monthly(inYear(all, 2027)).map((m) => m.filme).slice(0, 3)).toEqual([1, 0, 1]);
  });
});

it("não aponta gênero preferido com poucos dados", () => {
  const es = [1, 2].map((i) => entry(`t${i}`, "filme", [exp("2027-01-01", { nota: 10 })], {}, ["Terror"]))
    .concat([1, 2, 3].map((i) => entry(`d${i}`, "filme", [exp("2027-01-01", { nota: 7 })], {}, ["Drama"])));
  expect(bestRated(rank(es, (e) => e.genres)).map((r) => r.name)).toEqual(["Drama"]);
});

it("reconhece outra edição e ignora homônimos", () => {
  const es = [entry("Duna", "livro", [], { title: "Duna: edição especial", authors: ["Frank Herbert"] })];
  expect(otherEditions(es, { title: "Duna", authors: ["Frank Herbert"] })).toHaveLength(1);
  expect(otherEditions(es, { title: "Duna", authors: ["Outra Pessoa"] })).toHaveLength(0);
  expect(matches(["Ficção científica"], "ficcao")).toBe(true);
});

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { byDate, entryScore } from "../domain/rules";
import { completions, type Completion } from "../domain/stats";
import type { Activity, Criterion, Curation, Entry, Experience, Goal, Profile, Rating, Tag, UserWork, Work } from "../domain/types";
import { check, supabase } from "./supabase";

/** O Supabase devolve no máximo 1000 linhas por vez: aqui buscamos página a página até acabar. */
async function all<T>(table: string, select: string, order: string[]): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    let q = supabase.from(table).select(select);
    for (const o of order) q = q.order(o);
    const page = check(await q.range(rows.length, rows.length + 999)) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

type Row = UserWork & { works: Work; work_tags: { tag_id: string }[] };

export interface Library {
  profile: Profile; entries: Entry[]; byId: Map<string, Entry>; done: Completion[];
  criteria: Criterion[]; tags: Tag[]; curations: Curation[]; goals: Goal[]; activities: Activity[];
}

async function load(): Promise<Library> {
  const [profile, rows, exps, ratings, criteria, tags, curations, goals, activities] = await Promise.all([
    supabase.from("profiles").select("*").single().then((r) => check(r) as Profile),
    all<Row>("user_works", "*, works(*, seasons(*), work_external_ids(provider, external_id)), work_tags(tag_id)", ["added_at", "work_id"]),
    all<Experience>("experiences", "*", ["created_at", "id"]),
    all<Rating>("ratings", "*, rating_scores(*)", ["created_at", "id"]),
    all<Criterion>("criteria", "*", ["position", "id"]),
    all<Tag>("tags", "id, name", ["name", "id"]),
    all<Curation>("curations", "*, curation_items(*)", ["created_at", "id"]),
    all<Goal>("goals", "*", ["year", "kind"]),
    supabase.from("activities").select("*").order("id", { ascending: false }).limit(30).then((r) => check(r) as Activity[]),
  ]);
  const ratingsOf = Map.groupBy(ratings, (r) => r.experience_id), expsOf = Map.groupBy(exps, (e) => e.work_id);
  const tag = new Map(tags.map((t) => [t.id, t]));
  const entries = rows.map(({ works, work_tags, ...uw }): Entry => {
    const experiences = (expsOf.get(uw.work_id) ?? []).map((e) => ({ ...e, ratings: ratingsOf.get(e.id) ?? [] })).sort(byDate);
    works.seasons.sort((a, b) => a.number - b.number);
    return {
      ...uw, work: works, title: uw.custom_title ?? works.title, cover: uw.custom_cover_url ?? works.cover_url,
      genres: uw.custom_genres ?? works.genres, tags: work_tags.flatMap((t) => tag.get(t.tag_id) ?? []), experiences, score: entryScore(experiences),
    };
  });
  return { profile, entries, byId: new Map(entries.map((e) => [e.work_id, e])), done: completions(entries), criteria, tags, curations, goals, activities };
}

export const useLoadLibrary = () => useQuery({ queryKey: ["biblioteca"], queryFn: load, staleTime: 60_000 });
export const LibraryContext = createContext<Library | null>(null);
export const useLibrary = () => useContext(LibraryContext)!;

export const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});

/** Toda gravação passa por aqui: salva, recarrega a biblioteca e avisa se algo falhar. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>, success?: string) {
  const client = useQueryClient(), toast = useContext(ToastContext);
  const m = useMutation({
    mutationFn: (a: A) => fn(...a),
    onSuccess: () => { if (success) toast(success); return client.invalidateQueries({ queryKey: ["biblioteca"] }); },
    onError: (e) => { toast(e.message, true); client.invalidateQueries({ queryKey: ["biblioteca"] }); },
  });
  /** devolve undefined quando falha: o aviso já foi mostrado */
  return { run: (...a: A): Promise<R | undefined> => m.mutateAsync(a).catch(() => undefined), busy: m.isPending };
}

// ───────────── Gravações ─────────────
type ExpInput = Partial<Omit<Experience, "id" | "work_id" | "created_at" | "ratings">>;
export interface RatingInput { scores: Record<string, number>; manual: number | null }

export const save = {
  userWork: async (work_id: string, patch: Partial<UserWork>) => {
    check(await supabase.from("user_works").upsert({ work_id, ...patch }, { onConflict: "user_id,work_id" }).select("work_id"));
  },
  /** põe na biblioteca sem mexer em nada se já estiver lá */
  ensure: async (work_id: string, status: UserWork["status"] = "quero") => {
    check(await supabase.from("user_works").upsert({ work_id, status }, { onConflict: "user_id,work_id", ignoreDuplicates: true }).select("work_id"));
  },
  removeWork: async (e: Entry) => {
    check(await supabase.from("user_works").delete().eq("work_id", e.work_id).select("work_id"));
    if (e.work.source === "manual") check(await supabase.from("works").delete().eq("id", e.work_id).select("id"));
  },
  manualWork: async (w: Partial<Work>, id?: string): Promise<string> => {
    const { data } = await supabase.auth.getUser();
    const row = { ...w, source: "manual", created_by: data.user?.id };
    const r = id ? supabase.from("works").update(w).eq("id", id) : supabase.from("works").insert(row);
    return (check(await r.select("id").single()) as { id: string }).id;
  },
  register: async (work: string, status: string, exp: ExpInput, rating: RatingInput, tags: string[]) =>
    check(await supabase.rpc("register_experience", { p_work: work, p_status: status, p_exp: exp, p_scores: rating.scores, p_manual: rating.manual, p_tags: tags })) as string,
  updateExperience: async (e: Experience, status: UserWork["status"], exp: ExpInput, rating: RatingInput | null) => {
    check(await supabase.from("experiences").update(exp).eq("id", e.id).select("id"));
    if (rating) check(await supabase.rpc("rate_experience", { p_experience: e.id, p_scores: rating.scores, p_manual: rating.manual }));
    await save.userWork(e.work_id, { status });
  },
  removeExperience: async (e: Experience) => {
    check(await supabase.from("experiences").delete().eq("id", e.id).select("id"));
    if (e.photos.length) await supabase.storage.from("memorias").remove(e.photos);
  },
  tag: async (work: string, name: string) => { check({ data: true, error: (await supabase.rpc("tag_work", { p_work: work, p_name: name })).error }); },
  untag: async (work_id: string, tag_id: string) => { check(await supabase.from("work_tags").delete().match({ work_id, tag_id }).select("tag_id")); },
  curation: async (c: Partial<Curation>): Promise<string> => {
    const { id, ...row } = c;
    const r = id ? supabase.from("curations").update(row).eq("id", id) : supabase.from("curations").insert(row);
    return (check(await r.select("id").single()) as { id: string }).id;
  },
  removeCuration: async (id: string) => { check(await supabase.from("curations").delete().eq("id", id).select("id")); },
  addItem: async (curation_id: string, work_id: string) => {
    check(await supabase.from("curation_items").upsert({ curation_id, work_id }, { onConflict: "curation_id,work_id", ignoreDuplicates: true }).select("work_id"));
  },
  updateItem: async (curation_id: string, work_id: string, patch: { note?: string | null; position?: number }) => {
    check(await supabase.from("curation_items").update(patch).match({ curation_id, work_id }).select("work_id"));
  },
  removeItem: async (curation_id: string, work_id: string) => {
    check(await supabase.from("curation_items").delete().match({ curation_id, work_id }).select("work_id"));
  },
  goal: async (g: Goal) => { check(await supabase.from("goals").upsert(g, { onConflict: "user_id,year,kind" }).select("year")); },
  removeGoal: async (g: Pick<Goal, "year" | "kind">) => { check(await supabase.from("goals").delete().match({ year: g.year, kind: g.kind }).select("year")); },
  criterion: async (c: Partial<Criterion>) => {
    const { id, ...row } = c;
    check(await (id ? supabase.from("criteria").update(row).eq("id", id) : supabase.from("criteria").insert(row)).select("id"));
  },
  profile: async (p: Partial<Profile> & { id: string }) => {
    const { id, ...row } = p;
    check(await supabase.from("profiles").update(row).eq("id", id).select("id"));
  },
};

// ───────────── Fotos ─────────────
/** Reduz para no máximo 1600 px antes de enviar: foto de celular não precisa ocupar 8 MB. */
export async function uploadPhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("Não consegui abrir esta imagem. Use JPG, PNG ou WebP."); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  const { data } = await supabase.auth.getUser();
  const path = `${data.user!.id}/${crypto.randomUUID()}.jpg`;
  check(await supabase.storage.from("memorias").upload(path, blob!, { contentType: "image/jpeg" }));
  return path;
}
export const removePhotos = (paths: string[]) => supabase.storage.from("memorias").remove(paths);
export const usePhotoUrls = (paths: string[]) => useQuery({
  queryKey: ["fotos", ...paths], enabled: paths.length > 0, staleTime: 50 * 60_000,
  queryFn: async () => check(await supabase.storage.from("memorias").createSignedUrls(paths, 3600)).flatMap((d) => d.signedUrl || []),
});

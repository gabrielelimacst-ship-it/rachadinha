// Edge Function "catalogo": conversa com TMDB, Google Books e Open Library.
// Fica no servidor por dois motivos: esconder as chaves e ser a única que escreve no catálogo compartilhado.
// Sem dependências, em um arquivo só, para poder ser colada direto no painel do Supabase.
//
// Segredos: TMDB_TOKEN (obrigatório para filmes e séries) · GOOGLE_BOOKS_KEY (recomendado para livros)

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void };

type Provider = "tmdb_movie" | "tmdb_tv" | "google_books" | "open_library";
type Json = any;

const TMDB = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";
const GOOGLE = "https://www.googleapis.com/books/v1/volumes";
const OL = "https://openlibrary.org";
const AGENT = { "User-Agent": "catalogo-cultural/0.1" };

class Falha extends Error {
  constructor(public code: string, message: string, public status = 502) { super(message); }
}

const env = (k: string) => Deno.env.get(k)?.trim() || undefined;
const year = (d?: string) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : undefined);
const fullDate = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
const positive = (n: unknown) => (typeof n === "number" && n > 0 ? Math.round(n) : undefined);
const uniq = (a: (string | undefined)[]) => [...new Set(a.filter(Boolean) as string[])];
/** "Júnior" e "Junior" são a mesma pessoa */
const uniqNames = (a: (string | undefined)[]) =>
  [...new Map((a.filter(Boolean) as string[]).map((n) => [n.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(), n])).values()];
const plain = (s?: string) =>
  s?.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim() || undefined;

async function getJson(url: string, name: string, headers: Record<string, string> = {}): Promise<Json> {
  let r: Response;
  try {
    r = await fetch(url, { headers: { ...AGENT, ...headers }, signal: AbortSignal.timeout(12000) });
  } catch {
    throw new Falha("fora_do_ar", `${name} não respondeu. Tente de novo em instantes.`);
  }
  if (r.ok) return r.json();
  await r.body?.cancel();
  if (r.status === 401 || r.status === 403) throw new Falha("chave_recusada", `${name} recusou a chave de acesso. Confira o segredo no Supabase.`);
  if (r.status === 404) throw new Falha("nao_encontrada", `Obra não encontrada em ${name}.`, 404);
  if (r.status === 429) throw new Falha("limite", `Limite de consultas de ${name} atingido. Tente mais tarde.`, 429);
  throw new Falha("fornecedor", `${name} respondeu com erro ${r.status}.`);
}

// ───────────── TMDB ─────────────
function tmdb(path: string, params: Record<string, string> = {}) {
  const token = env("TMDB_TOKEN");
  if (!token) {
    throw new Falha("tmdb_sem_chave", "A busca de filmes e séries ainda não está ativa: falta o segredo TMDB_TOKEN na Edge Function.", 503);
  }
  const q = new URLSearchParams({ language: "pt-BR", ...params });
  const v4 = token.startsWith("eyJ"); // aceita tanto o "token de leitura" quanto a "chave da API"
  if (!v4) q.set("api_key", token);
  return getJson(`${TMDB}${path}?${q}`, "TMDB", v4 ? { Authorization: `Bearer ${token}` } : {});
}
const img = (p: string | null | undefined, size: string) => (p ? `${IMG}/${size}${p}` : undefined);

async function searchTmdb(kind: "filme" | "serie", query: string) {
  const d = await tmdb(kind === "filme" ? "/search/movie" : "/search/tv", { query, include_adult: "false" });
  return d.results.map((r: Json) => ({
    provider: kind === "filme" ? "tmdb_movie" : "tmdb_tv", id: String(r.id), kind,
    title: r.title ?? r.name, original_title: r.original_title ?? r.original_name,
    year: year(r.release_date ?? r.first_air_date), cover_url: img(r.poster_path, "w342"), synopsis: r.overview || undefined,
  }));
}

const AIRING: Record<string, string> = {
  "Returning Series": "Em exibição", Ended: "Encerrada", Canceled: "Cancelada", "In Production": "Em produção",
  Planned: "Planejada", Pilot: "Piloto",
};

async function detailTmdb(provider: "tmdb_movie" | "tmdb_tv", id: string) {
  const movie = provider === "tmdb_movie";
  const path = `/${movie ? "movie" : "tv"}/${id}`;
  const credits = movie ? "credits" : "aggregate_credits";
  const d = await tmdb(path, { append_to_response: credits });
  if (!d.overview) d.overview = (await tmdb(path, { language: "en-US" }).catch(() => ({}))).overview;
  const c = d[credits] ?? {};
  const region = new Intl.DisplayNames(["pt-BR"], { type: "region" });
  const codes: string[] = d.production_countries?.length ? d.production_countries.map((x: Json) => x.iso_3166_1) : d.origin_country ?? [];
  const work = {
    kind: movie ? "filme" : "serie", source: "tmdb",
    title: d.title ?? d.name, original_title: d.original_title ?? d.original_name,
    release_date: fullDate(d.release_date ?? d.first_air_date), year: year(d.release_date ?? d.first_air_date),
    synopsis: d.overview || undefined,
    cover_url: img(d.poster_path, "w500"), backdrop_url: img(d.backdrop_path, "w1280"),
    genres: d.genres?.map((g: Json) => g.name) ?? [],
    countries: codes.map((x) => region.of(x) ?? x), language: d.original_language,
    directors: uniq((c.crew ?? []).filter((p: Json) => p.job === "Director").map((p: Json) => p.name)),
    creators: uniq((d.created_by ?? []).map((p: Json) => p.name)),
    cast_members: uniq((c.cast ?? []).slice(0, 15).map((p: Json) => p.name)),
    runtime_min: positive(d.runtime ?? d.episode_run_time?.[0] ?? d.last_episode_to_air?.runtime),
    seasons_count: d.number_of_seasons, episodes_count: d.number_of_episodes,
    airing_status: movie ? undefined : AIRING[d.status] ?? d.status,
  };
  const seasons = (d.seasons ?? []).filter((s: Json) => s.season_number > 0).map((s: Json) => ({
    number: s.season_number, name: s.name, episode_count: s.episode_count, air_date: fullDate(s.air_date), cover_url: img(s.poster_path, "w342"),
  }));
  return { work, ids: { [provider]: id } as Record<string, string>, seasons };
}

// ───────────── Livros ─────────────
const CATEGORY: Record<string, string> = {
  Fiction: "Ficção", "Literary": "Literatura", "Literary Criticism": "Crítica literária", Fantasy: "Fantasia", "Science Fiction": "Ficção científica",
  Romance: "Romance", Horror: "Terror", Thrillers: "Suspense", Suspense: "Suspense", "Mystery & Detective": "Mistério", Classics: "Clássicos",
  "Biography & Autobiography": "Biografia", History: "História", Historical: "Histórico", Philosophy: "Filosofia", Psychology: "Psicologia",
  "Self-Help": "Desenvolvimento pessoal", "Business & Economics": "Negócios e economia", Poetry: "Poesia", Drama: "Drama", Religion: "Religião",
  Science: "Ciência", "Social Science": "Ciências sociais", "Political Science": "Ciência política", "Comics & Graphic Novels": "Quadrinhos",
  "Juvenile Fiction": "Infantojuvenil", "Young Adult Fiction": "Jovem adulto", Art: "Arte", Music: "Música", Cooking: "Culinária", Travel: "Viagem",
  "Health & Fitness": "Saúde", Computers: "Tecnologia", Education: "Educação", "True Crime": "Crime real", "Short Stories": "Contos", Humor: "Humor",
};
const categories = (c: string[] = []) =>
  uniq(c.flatMap((x) => x.split(" / ")).filter((x) => x !== "General").map((x) => CATEGORY[x.trim()] ?? x.trim())).slice(0, 6);

export function isbn13(raw?: string): string | undefined {
  const s = raw?.replace(/[-\s]/g, "").toUpperCase() ?? "";
  if (/^\d{13}$/.test(s)) return s;
  if (!/^\d{9}[\dX]$/.test(s)) return undefined;
  const b = "978" + s.slice(0, 9);
  const sum = [...b].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return b + ((10 - (sum % 10)) % 10);
}

function google(path: string, params: Record<string, string>) {
  const q = new URLSearchParams({ country: "BR", ...params });
  const key = env("GOOGLE_BOOKS_KEY");
  if (key) q.set("key", key);
  return getJson(`${GOOGLE}${path}?${q}`, "Google Books");
}
const googleCover = (v: Json) =>
  (v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail)?.replace(/^http:/, "https:").replace("&edge=curl", "");
const googleIsbn = (v: Json) => {
  const ids: Json[] = v.industryIdentifiers ?? [];
  return isbn13((ids.find((i) => i.type === "ISBN_13") ?? ids.find((i) => i.type === "ISBN_10"))?.identifier);
};
const fullTitle = (v: Json) => (v.subtitle ? `${v.title}: ${v.subtitle}` : v.title);

async function searchGoogle(query: string) {
  const isbn = isbn13(query);
  const d = await google("", { q: isbn ? `isbn:${isbn}` : query, maxResults: "20", printType: "books" });
  return (d.items ?? []).filter((i: Json) => i.volumeInfo?.title).map((i: Json) => {
    const v = i.volumeInfo;
    return {
      provider: "google_books", id: i.id, kind: "livro", title: fullTitle(v), year: year(v.publishedDate), cover_url: googleCover(v),
      authors: v.authors ?? [], publisher: v.publisher, pages: positive(v.pageCount), language: v.language, isbn13: googleIsbn(v),
      synopsis: plain(v.description),
    };
  });
}
async function detailGoogle(id: string) {
  const v = (await google(`/${encodeURIComponent(id)}`, {})).volumeInfo;
  const isbn = googleIsbn(v);
  return {
    work: {
      kind: "livro", source: "google_books", title: fullTitle(v), authors: v.authors ?? [], publisher: v.publisher,
      release_date: fullDate(v.publishedDate), year: year(v.publishedDate), synopsis: plain(v.description), cover_url: googleCover(v),
      genres: categories(v.categories), language: v.language, pages: positive(v.pageCount ?? v.printedPageCount), isbn13: isbn,
    },
    ids: { google_books: id, ...(isbn && { isbn13: isbn }) } as Record<string, string>, seasons: [],
  };
}

const LANG: Record<string, string> = { por: "pt", eng: "en", spa: "es", fre: "fr", ita: "it", ger: "de", jpn: "ja", rus: "ru" };
const olCover = (id?: number) => (id && id > 0 ? `https://covers.openlibrary.org/b/id/${id}-L.jpg` : undefined);
const text = (t: Json): string | undefined => plain(typeof t === "string" ? t : t?.value);

async function searchOpenLibrary(query: string) {
  const isbn = isbn13(query);
  const fields = "key,author_name,first_publish_year,cover_i,editions,editions.key,editions.title,editions.subtitle,editions.isbn,editions.language,editions.cover_i,editions.publisher,editions.publish_date";
  const q = new URLSearchParams({ q: isbn ? `isbn:${isbn}` : query, lang: "pt", limit: "12", fields });
  const d = await getJson(`${OL}/search.json?${q}`, "Open Library");
  // cada resultado aponta para uma EDIÇÃO concreta (OL…M), não para a obra genérica
  return (d.docs ?? []).flatMap((w: Json) => {
    const e = w.editions?.docs?.[0];
    if (!e?.title) return [];
    return [{
      provider: "open_library", id: e.key.replace("/books/", ""), kind: "livro", title: fullTitle(e), authors: uniqNames(w.author_name ?? []),
      year: Number(String(e.publish_date?.[0] ?? "").match(/\d{4}/)?.[0]) || w.first_publish_year,
      cover_url: olCover(e.cover_i ?? w.cover_i), publisher: e.publisher?.[0], language: LANG[e.language?.[0]] ?? e.language?.[0],
      isbn13: e.isbn?.map(isbn13).find(Boolean),
    }];
  });
}
async function detailOpenLibrary(id: string) {
  const e = await getJson(`${OL}/books/${id}.json`, "Open Library");
  const w = e.works?.[0] ? await getJson(`${OL}${e.works[0].key}.json`, "Open Library").catch(() => ({})) : {};
  // a autoria da obra é mais confiável que a da edição, que às vezes vem trocada
  const listed = w.authors?.length ? w.authors.map((a: Json) => a.author) : e.authors ?? [];
  const keys = uniq(listed.map((a: Json) => a?.key)).slice(0, 4);
  const authors = await Promise.all(keys.map((k) => getJson(`${OL}${k}.json`, "Open Library").then((a) => a.name, () => undefined)));
  const isbn = isbn13(e.isbn_13?.[0] ?? e.isbn_10?.[0]);
  const lang = e.languages?.[0]?.key.replace("/languages/", "");
  return {
    work: {
      kind: "livro", source: "open_library", title: fullTitle(e), original_title: w.title, authors: uniqNames(authors), publisher: e.publishers?.[0],
      year: Number((e.publish_date ?? w.first_publish_date)?.match(/\d{4}/)?.[0]) || undefined, synopsis: text(e.description) ?? text(w.description),
      cover_url: olCover(e.covers?.[0] ?? w.covers?.[0]), genres: categories((w.subjects ?? []).filter((s: string) => CATEGORY[s])),
      language: LANG[lang] ?? lang, pages: positive(e.number_of_pages), isbn13: isbn,
    },
    ids: { open_library: id, ...(isbn && { isbn13: isbn }) } as Record<string, string>, seasons: [],
  };
}

// Google primeiro; a Open Library completa quando ele falha ou traz pouco.
async function searchBooks(query: string) {
  const notices: string[] = [];
  let results: Json[] = [];
  let failure: Falha | undefined;
  try { results = await searchGoogle(query); } catch (e) {
    failure = e as Falha;
    notices.push(env("GOOGLE_BOOKS_KEY") ? failure.message : `${failure.message} Sem o segredo GOOGLE_BOOKS_KEY, a cota é dividida com outras pessoas e costuma acabar.`);
  }
  if (results.length < 5) {
    try {
      const seen = new Set(results.map((r) => r.isbn13).filter(Boolean));
      results = results.concat((await searchOpenLibrary(query)).filter((r: Json) => !r.isbn13 || !seen.has(r.isbn13)));
    } catch (e) {
      if (failure) throw failure;
      notices.push((e as Falha).message);
    }
  }
  return { results, notice: notices.join(" ") || undefined };
}

// ───────────── Roteamento ─────────────
const ID_FORMAT: Record<Provider, RegExp> = {
  tmdb_movie: /^\d+$/, tmdb_tv: /^\d+$/, google_books: /^[\w-]{6,40}$/, open_library: /^OL\d+M$/,
};
function detail(provider: Provider, id: string) {
  if (!ID_FORMAT[provider]?.test(id ?? "")) throw new Falha("pedido_invalido", "Identificador inválido.", 400);
  if (provider === "google_books") return detailGoogle(id);
  if (provider === "open_library") return detailOpenLibrary(id);
  return detailTmdb(provider, id);
}

const secretKey = () => env("SUPABASE_SERVICE_ROLE_KEY") ?? JSON.parse(env("SUPABASE_SECRET_KEYS") ?? "{}").default ?? "";
async function db(path: string, body?: Json) {
  const key = secretKey();
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") && { Authorization: `Bearer ${key}` }) },
  });
  if (!r.ok) {
    console.error("banco", r.status, await r.text());
    throw new Falha("banco", "Não foi possível salvar a obra no banco.", 500);
  }
  return r.json();
}

async function save(provider: Provider, id: string) {
  const d = await detail(provider, id);
  return { work_id: await db("rpc/import_work", { p_work: d.work, p_ids: d.ids, p_seasons: d.seasons }) };
}

async function refresh(workId: string) {
  if (!/^[0-9a-f-]{36}$/.test(workId ?? "")) throw new Falha("pedido_invalido", "Obra inválida.", 400);
  const ids: { provider: Provider; external_id: string }[] = await db(`work_external_ids?work_id=eq.${workId}&provider=neq.isbn13&select=provider,external_id&order=provider`);
  if (!ids.length) throw new Falha("sem_origem", "Esta obra foi cadastrada à mão: não há catálogo de onde atualizar.", 400);
  return save(ids[0].provider, ids[0].external_id);
}

async function route(b: Json) {
  if (b.action === "search") {
    const q = String(b.query ?? "").trim().slice(0, 200);
    if (q.length < 2) return { results: [] };
    if (b.kind === "livro") return searchBooks(q);
    if (b.kind === "filme" || b.kind === "serie") return { results: await searchTmdb(b.kind, q) };
  }
  if (b.action === "detail") return detail(b.provider, b.id);
  if (b.action === "import") return save(b.provider, b.id);
  if (b.action === "refresh") return refresh(b.work_id);
  throw new Falha("pedido_invalido", "Pedido inválido.", 400);
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (body: Json, status = 200) => Response.json(body, { status, headers: CORS });

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // só quem está logado usa as cotas das APIs
    const auth = req.headers.get("Authorization") ?? "";
    const me = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { Authorization: auth, apikey: secretKey() } });
    await me.body?.cancel();
    if (!me.ok) throw new Falha("sem_login", "Entre na sua conta para pesquisar.", 401);
    return reply(await route(await req.json()));
  } catch (e) {
    if (e instanceof Falha) return reply({ code: e.code, message: e.message }, e.status);
    console.error(e);
    return reply({ code: "erro", message: "Algo deu errado no catálogo." }, 500);
  }
}

Deno.serve(handler);

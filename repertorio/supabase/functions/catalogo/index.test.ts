import { afterEach, expect, it, vi } from "vitest";

const secrets: Record<string, string> = { SUPABASE_URL: "https://projeto.test", SUPABASE_SERVICE_ROLE_KEY: "secreta" };
vi.stubGlobal("Deno", { env: { get: (k: string) => secrets[k] }, serve: () => {} });
const { handler, isbn13 } = await import("./index.ts");

const post = async (body: object, routes: Record<string, unknown>, logged = true) => {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.includes("/auth/v1/user")) return new Response("{}", { status: logged ? 200 : 401 });
    const hit = Object.entries(routes).find(([k]) => url.includes(k));
    return !hit ? new Response("", { status: 503 }) : typeof hit[1] === "number" ? new Response("", { status: hit[1] }) : Response.json(hit[1]);
  });
  const r = await handler(new Request("https://f.test", { method: "POST", body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json(), calls };
};
afterEach(() => { delete secrets.TMDB_TOKEN; delete secrets.GOOGLE_BOOKS_KEY; });

const volume = { id: "abcdefgh", volumeInfo: { title: "Torto arado", authors: ["Itamar Vieira Junior"], publishedDate: "2019", description: "<b>Bibiana</b> &amp; Belonísia", imageLinks: { thumbnail: "http://books.google.com/x?id=1&edge=curl" }, industryIdentifiers: [{ type: "ISBN_10", identifier: "0306406152" }], categories: ["Fiction / General"] } };

it("converte ISBN-10 em ISBN-13 e recusa o resto", () => {
  expect(isbn13("0-306-40615-2")).toBe("9780306406157");
  expect(isbn13("torto arado")).toBeUndefined();
});
it("sem login não consulta nada", async () => {
  const r = await post({ action: "search", kind: "filme", query: "bacurau" }, {}, false);
  expect(r.status).toBe(401); expect(r.calls).toHaveLength(1);
});
it("sem a chave do TMDB, diz exatamente o que falta", async () => {
  const r = await post({ action: "search", kind: "filme", query: "bacurau" }, {});
  expect(r.body.code).toBe("tmdb_sem_chave"); expect(r.body.message).toContain("TMDB_TOKEN");
});
it("quando o Google Books falha, usa a Open Library e avisa", async () => {
  const r = await post({ action: "search", kind: "livro", query: "torto arado" }, { "googleapis.com": 429, "openlibrary.org/search": { docs: [{ key: "/works/OL1W", author_name: ["Itamar"], editions: { docs: [{ key: "/books/OL2M", title: "Torto arado", isbn: ["9786580309313"] }] } }, { key: "/works/OL9W" }] } });
  expect(r.body.results).toMatchObject([{ provider: "open_library", id: "OL2M", isbn13: "9786580309313" }]);
  expect(r.body.notice).toContain("GOOGLE_BOOKS_KEY");
});
it("importa livro limpo e guarda todos os identificadores", async () => {
  const r = await post({ action: "import", provider: "google_books", id: "abcdefgh" }, { "volumes/abcdefgh": volume, "rpc/import_work": "id-da-obra" });
  expect(r.body).toEqual({ work_id: "id-da-obra" });
  const sent = JSON.parse(r.calls.at(-1)!.init!.body as string);
  expect(sent.p_ids).toEqual({ google_books: "abcdefgh", isbn13: "9780306406157" });
  expect(sent.p_work).toMatchObject({ synopsis: "Bibiana & Belonísia", genres: ["Ficção"], year: 2019, cover_url: "https://books.google.com/x?id=1" });
  expect(sent.p_work.release_date).toBeUndefined();
});
it("não aceita identificador que mude o endereço consultado", async () => {
  expect((await post({ action: "detail", provider: "tmdb_movie", id: "1/../../account" }, {})).status).toBe(400);
});
it("na Open Library, a autoria da obra vale mais que a da edição", async () => {
  const r = await post({ action: "detail", provider: "open_library", id: "OL2M" }, {
    "/books/OL2M": { title: "Torto arado", works: [{ key: "/works/OL1W" }], authors: [{ key: "/authors/OL9A" }] },
    "/works/OL1W": { title: "Torto arado", authors: [{ author: { key: "/authors/OL1A" } }, { author: { key: "/authors/OL2A" } }] },
    "/authors/OL9A": { name: "Pessoa errada" }, "/authors/OL1A": { name: "Itamar Vieira Junior" }, "/authors/OL2A": { name: "Itamar Vieira Júnior" },
  });
  expect(r.body.work.authors).toEqual(["Itamar Vieira Júnior"]);
});

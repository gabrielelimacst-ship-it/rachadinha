import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RegisterSheet, type Target } from "../components/RegisterSheet";
import { Cover, Icon, Sheet, Tabs } from "../components/ui";
import { WorkForm } from "../components/WorkForm";
import { KINDS, matches, otherEditions } from "../domain/rules";
import type { Entry, Kind } from "../domain/types";
import { catalogDetail, importWork, searchCatalog, type Hit } from "../lib/catalog";
import { save, useAction, useLibrary } from "../lib/data";
import { byline, cap, duration, KIND, language, plural, statusLabel } from "../lib/format";
import { targetOf } from "./Inicio";

function useDebounced(v: string, ms = 400) {
  const [d, set] = useState(v);
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export function Buscar() {
  const lib = useLibrary();
  const [params, setParams] = useSearchParams();
  const kind = (KINDS.find((k) => k === params.get("em")) ?? "filme") as Kind;
  const [text, setText] = useState(params.get("q") ?? "");
  const q = useDebounced(text.trim());
  useEffect(() => { setParams({ em: kind, ...(q && { q }) }, { replace: true }); }, [q, kind, setParams]);
  const [open, setOpen] = useState<Hit>(), [manual, setManual] = useState(false), [reg, setReg] = useState<Target>();

  const search = useQuery({ queryKey: ["busca", kind, q], queryFn: () => searchCatalog(kind, q), enabled: q.length > 1, staleTime: 10 * 60_000, retry: false });
  const owned = new Map(lib.entries.flatMap((e) => e.work.work_external_ids.map((x) => [`${x.provider}:${x.external_id}`, e] as const)));
  const find = (h: Hit) => owned.get(`${h.provider}:${h.id}`) ?? (h.isbn13 ? owned.get(`isbn13:${h.isbn13}`) : undefined);
  const mine = useDeferredValue(q).length > 1 ? lib.entries.filter((e) => e.work.kind === kind && matches([e.title, e.work.title, e.work.original_title], q)).slice(0, 6) : [];

  return (
    <div className="page narrow">
      <h1 className="page-title">Buscar</h1>
      <div className="search-bar"><Icon n="busca" /><input type="search" autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Título" placeholder={kind === "livro" ? "Título, autor ou ISBN" : "Título em português ou no original"} /></div>
      <Tabs label="Categoria" value={kind} onChange={(k) => setParams({ em: k, ...(q && { q }) }, { replace: true })} options={KINDS.map((k) => [k, <><i className={`dot k-${k}`} /> {cap(KIND[k].many)}</>])} />

      {mine.length > 0 && <section><h2 className="sub">Já na sua biblioteca</h2><ul className="hits">{mine.map((e) => <li key={e.work_id}><Link className="hit" to={`/obra/${e.work_id}`}><Cover src={e.cover} title={e.title} kind={kind} /><span><b>{e.title}</b><span className="muted">{byline(e.work)}</span><span className="muted small">{statusLabel(e.status, kind)}</span></span></Link></li>)}</ul></section>}

      {q.length > 1 && <section aria-busy={search.isFetching}>
        <h2 className="sub">No catálogo</h2>
        {search.isPending && <p className="muted" role="status">Procurando…</p>}
        {search.error && <p className="note bad" role="alert">{search.error.message}</p>}
        {search.data?.notice && <p className="note">{search.data.notice}</p>}
        {search.data?.results.length === 0 && <p className="muted">Nada encontrado para “{q}”.</p>}
        <ul className="hits">{search.data?.results.map((h) => {
          const e = find(h);
          return <li key={h.provider + h.id}><button type="button" className="hit" onClick={() => setOpen(h)}><Cover src={h.cover_url} title={h.title} kind={kind} />
            <span><b>{h.title}</b><span className="muted">{[h.authors?.slice(0, 2).join(", "), h.year].filter(Boolean).join(" · ")}</span>
              {h.original_title && h.original_title !== h.title && <span className="muted small">{h.original_title}</span>}
              {kind === "livro" && <span className="muted small">{[h.publisher, h.pages && `${h.pages} p.`, language(h.language ?? null)].filter(Boolean).join(" · ")}</span>}
              {e && <span className="badge">{statusLabel(e.status, kind)}</span>}</span></button></li>;
        })}</ul>
      </section>}
      <p className="after">Não achou? <button type="button" className="link" onClick={() => setManual(true)}>Cadastrar à mão</button></p>

      {open && <Preview hit={open} entry={find(open)} onClose={() => setOpen(undefined)} onRegister={(t) => { setOpen(undefined); setReg(t); }} />}
      {manual && <WorkForm initial={{ kind, title: text }} onClose={() => setManual(false)} onSaved={async (work_id, k, title) => { setManual(false); setReg({ work_id, kind: k, title, seasons: [] }); }} />}
      {reg && <RegisterSheet target={{ ...reg, entry: lib.byId.get(reg.work_id) ?? reg.entry }} onClose={async () => setReg(undefined)} />}
    </div>
  );
}

function Preview({ hit, entry, onClose, onRegister }: { hit: Hit; entry?: Entry; onClose: () => void; onRegister: (t: Target) => void }) {
  const lib = useLibrary();
  const { data, error, isPending } = useQuery({ queryKey: ["detalhe", hit.provider, hit.id], queryFn: () => catalogDetail(hit), staleTime: Infinity, retry: false });
  const w = data?.work;
  const add = useAction(async (status: Entry["status"]) => { const id = await importWork(hit); await save.ensure(id, status); return id; }, "Guardado na biblioteca.");
  const register = useAction(async () => importWork(hit));
  const editions = hit.kind === "livro" && !entry ? otherEditions(lib.entries, { title: w?.title ?? hit.title, authors: w?.authors ?? hit.authors }) : [];
  const busy = add.busy || register.busy, read = hit.kind === "livro";
  const facts = w ? [byline({ year: null, ...w } as never), w.genres?.slice(0, 4).join(", "), w.runtime_min && hit.kind === "filme" && duration(w.runtime_min), w.seasons_count && plural(w.seasons_count, "temporada", "temporadas"), w.pages && `${w.pages} páginas`, w.publisher, w.countries?.join(", "), w.isbn13 && `ISBN ${w.isbn13}`] : [];
  return (
    <Sheet title={hit.title} onClose={onClose}>
      <div className="preview"><Cover src={w?.cover_url ?? hit.cover_url} title={hit.title} kind={hit.kind} />
        <div>{isPending && <p className="muted" role="status">Buscando detalhes…</p>}{error && <p className="note bad">{error.message}</p>}
          <ul className="facts">{facts.filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ul>
          {!!w?.cast_members?.length && <p className="muted small">Com {w.cast_members.slice(0, 5).join(", ")}</p>}</div></div>
      {(w?.synopsis ?? hit.synopsis) && <p className="synopsis">{w?.synopsis ?? hit.synopsis}</p>}
      {editions.length > 0 && <p className="note">Você já tem outra edição deste livro: <Link to={`/obra/${editions[0].work_id}`}>{[editions[0].work.publisher, editions[0].work.year].filter(Boolean).join(", ") || editions[0].title}</Link>. Se for a mesma leitura, registre por lá.</p>}
      <footer className="sheet-foot">
        {entry ? <Link className="btn ghost" to={`/obra/${entry.work_id}`}>Abrir na biblioteca</Link>
          : <button type="button" className="btn ghost" disabled={busy} onClick={async () => { if (await add.run("quero")) onClose(); }}>{add.busy ? "Guardando…" : statusLabel("quero", hit.kind)}</button>}
        <button type="button" className="btn" disabled={busy} onClick={async () => {
          if (entry) return onRegister(targetOf(entry));
          const work_id = await register.run();
          if (work_id) onRegister({ work_id, title: hit.title, kind: hit.kind, seasons: data?.seasons ?? [] });
        }}>{register.busy ? "Importando…" : entry ? "Registrar de novo" : read ? "Já li ou estou lendo" : "Já vi ou estou vendo"}</button>
      </footer>
    </Sheet>
  );
}

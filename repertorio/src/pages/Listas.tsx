import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Confirm, Cover, Empty, Icon, KindMark, Score, Sheet, Tabs } from "../components/ui";
import { matches, sortCuration } from "../domain/rules";
import type { Curation } from "../domain/types";
import { save, useAction, useLibrary } from "../lib/data";
import { byline, plural } from "../lib/format";

type Type = Curation["type"];
const WORDS = { lista: { one: "lista", many: "Listas", hint: "Listas organizam: o que quer ver, o que falta comprar, os melhores de um ano." }, colecao: { one: "coleção", many: "Coleções", hint: "Coleções contam algo: obras reunidas por uma ideia, com as suas anotações ao lado." } };

export function Listas() {
  const lib = useLibrary(), nav = useNavigate();
  const [type, setType] = useState<Type>("lista"), [creating, setCreating] = useState(false);
  const shown = lib.curations.filter((c) => c.type === type);
  return (
    <div className="page">
      <h1 className="page-title">Listas e coleções</h1>
      <div className="toolbar"><Tabs label="Tipo" value={type} onChange={setType} options={[["lista", "Listas"], ["colecao", "Coleções"]]} /><button type="button" className="btn small" onClick={() => setCreating(true)}>Criar {WORDS[type].one}</button></div>
      <p className="muted">{WORDS[type].hint}</p>
      {!shown.length ? <Empty title={`Nenhuma ${WORDS[type].one} ainda`} /> : <ul className={type === "lista" ? "curations" : "curations moods"}>{shown.map((c) => {
        const rows = sortCuration(c, (id) => lib.byId.get(id));
        return <li key={c.id}><Link to={`/listas/${c.id}`}>
          <span className={c.cover_url ? "fan one" : "fan"}>{c.cover_url ? <img src={c.cover_url} alt="" /> : rows.slice(0, type === "lista" ? 5 : 4).map(({ entry: e }) => <Cover key={e.work_id} src={e.cover} title={e.title} kind={e.work.kind} />)}</span>
          <b>{c.name}</b><span className="muted small">{plural(rows.length, "obra", "obras")}</span></Link></li>;
      })}</ul>}
      {creating && <CurationForm type={type} onClose={() => setCreating(false)} onSaved={(id) => nav(`/listas/${id}`)} />}
    </div>
  );
}

function CurationForm({ type, curation: c, onClose, onSaved }: { type: Type; curation?: Curation; onClose: () => void; onSaved: (id: string) => void }) {
  const { run, busy } = useAction((d: FormData) => save.curation({
    ...(c ? { id: c.id } : { type }), name: String(d.get("name")).trim(), description: String(d.get("description")).trim() || null, cover_url: String(d.get("cover")).trim() || null,
    tags: String(d.get("tags")).split(",").map((t) => t.trim()).filter(Boolean),
  }));
  return (
    <Sheet title={c ? "Editar" : type === "lista" ? "Nova lista" : "Nova coleção"} onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); const id = await run(new FormData(e.currentTarget)); if (id) onSaved(id); }}>
      <div className="fields">
        <label className="field full">Nome<input name="name" required maxLength={120} autoFocus defaultValue={c?.name} placeholder={type === "lista" ? "Para ver com alguém" : "Obras que me deixaram pensando por dias"} /></label>
        <label className="field full">Descrição<textarea name="description" rows={3} defaultValue={c?.description ?? ""} /></label>
        <label className="field">Tags<input name="tags" defaultValue={c?.tags.join(", ")} placeholder="separe por vírgula" /></label>
        <label className="field">Endereço da capa<input name="cover" type="url" pattern="https://.*" title="O endereço precisa começar com https://" defaultValue={c?.cover_url ?? ""} placeholder="https://…" /></label>
      </div><p className="muted small">Só você vê. Compartilhar chega com a parte social.</p>
      <footer className="sheet-foot"><button className="btn" disabled={busy}>Salvar</button></footer></form></Sheet>
  );
}

export function Lista() {
  const { id } = useParams(), lib = useLibrary(), nav = useNavigate(), c = lib.curations.find((x) => x.id === id);
  const [mode, setMode] = useState<"ver" | "organizar">("ver"), [sheet, setSheet] = useState<"editar" | "obras">(), [note, setNote] = useState<string>();
  const sort = useAction((sort_mode: Curation["sort_mode"]) => save.curation({ id, sort_mode }));
  const swap = useAction(async (a: { work_id: string; position: number }, b: { work_id: string; position: number }) => { await save.updateItem(id!, a.work_id, { position: b.position }); await save.updateItem(id!, b.work_id, { position: a.position }); });
  const drop = useAction((w: string) => save.removeItem(id!, w)), remove = useAction(async () => { await save.removeCuration(id!); return true; }, "Apagada. As obras continuam na biblioteca.");
  const saveNote = useAction(async (w: string, text: string) => { await save.updateItem(id!, w, { note: text.trim() || null }); return true; });
  if (!c) return <div className="page"><Empty title="Lista não encontrada"><Link className="btn" to="/listas">Ver todas</Link></Empty></div>;
  const rows = sortCuration(c, (w) => lib.byId.get(w)), organizing = mode === "organizar", noted = rows.find((r) => r.entry.work_id === note);
  return (
    <div className="page">
      <Link to="/listas" className="back"><Icon n="esq" /> Listas e coleções</Link>
      <h1 className="page-title">{c.name}</h1>
      {c.description && <p className="lead">{c.description}</p>}
      {c.tags.length > 0 && <p className="chips">{c.tags.map((t) => <span key={t} className="chip">{t}</span>)}</p>}
      <div className="toolbar"><button type="button" className="btn small" onClick={() => setSheet("obras")}>Adicionar obras</button>
        <select aria-label="Ordenar" value={c.sort_mode} disabled={organizing} onChange={(e) => sort.run(e.target.value as Curation["sort_mode"])}><option value="manual">Minha ordem</option><option value="nota">Maior nota</option><option value="data">Adicionadas por último</option><option value="titulo">Título</option></select>
        {rows.length > 0 && <button type="button" className="btn small ghost" aria-pressed={organizing} onClick={async () => { if (!organizing && c.sort_mode !== "manual") await sort.run("manual"); setMode(organizing ? "ver" : "organizar"); }}>{organizing ? "Pronto" : "Organizar"}</button>}
        <button type="button" className="link" onClick={() => setSheet("editar")}>Editar</button></div>
      {!rows.length && <Empty title="Ainda sem obras" />}
      <ol className={c.type === "colecao" && !organizing ? "mood" : "table-list numbered"}>{rows.map(({ entry: e, item }, i) => c.type === "colecao" && !organizing
        ? <li key={e.work_id}><Link to={`/obra/${e.work_id}`}><Cover src={e.cover} title={e.title} kind={e.work.kind} /></Link><button type="button" className="mood-note" onClick={() => setNote(e.work_id)}>{item.note ?? <span className="muted">Escrever uma nota</span>}</button></li>
        : <li key={e.work_id}><Link to={`/obra/${e.work_id}`}><span className="rank">{i + 1}</span><Cover src={e.cover} title={e.title} kind={e.work.kind} /><span className="grow"><b>{e.title}</b><small className="muted">{byline(e.work)}</small>{item.note && <small>{item.note}</small>}</span>{!organizing && <><KindMark kind={e.work.kind} label={false} /><Score value={e.score} /></>}</Link>
          {organizing && <span className="organize"><button type="button" className="round" aria-label={`Subir ${e.title}`} disabled={!i || swap.busy} onClick={() => swap.run(item, rows[i - 1].item)}><Icon n="cima" /></button><button type="button" className="round" aria-label={`Descer ${e.title}`} disabled={i === rows.length - 1 || swap.busy} onClick={() => swap.run(item, rows[i + 1].item)}><Icon n="baixo" /></button><button type="button" className="round" aria-label={`Tirar ${e.title}`} onClick={() => drop.run(e.work_id)}><Icon n="x" /></button></span>}</li>)}</ol>
      <p className="after"><Confirm ask="Apagar esta seleção?" busy={remove.busy} onConfirm={async () => { if (await remove.run()) nav("/listas"); }}>Apagar {WORDS[c.type].one}</Confirm></p>
      {sheet === "editar" && <CurationForm type={c.type} curation={c} onClose={() => setSheet(undefined)} onSaved={() => setSheet(undefined)} />}
      {sheet === "obras" && <PickWorks c={c} onClose={() => setSheet(undefined)} />}
      {noted && <Sheet title={noted.entry.title} onClose={() => setNote(undefined)}><form onSubmit={async (e) => { e.preventDefault(); if (await saveNote.run(noted.entry.work_id, String(new FormData(e.currentTarget).get("note")))) setNote(undefined); }}><label className="field full">Por que está aqui<textarea name="note" rows={4} autoFocus defaultValue={noted.item.note ?? ""} /></label><footer className="sheet-foot"><button className="btn" disabled={saveNote.busy}>Salvar</button></footer></form></Sheet>}
    </div>
  );
}

function PickWorks({ c, onClose }: { c: Curation; onClose: () => void }) {
  const { entries } = useLibrary(), [q, setQ] = useState("");
  const toggle = useAction((w: string, on: boolean) => (on ? save.addItem(c.id, w) : save.removeItem(c.id, w)));
  const has = new Set(c.curation_items.map((i) => i.work_id));
  const found = entries.filter((e) => !q || matches([e.title, e.work.original_title, ...e.work.authors, ...e.work.directors], q)).slice(-40).reverse();
  return (
    <Sheet title="Adicionar obras" onClose={onClose}>
      <div className="search-bar small"><Icon n="busca" /><input type="search" value={q} autoFocus onChange={(e) => setQ(e.target.value)} placeholder="Procurar na biblioteca" aria-label="Procurar na biblioteca" /></div>
      <ul className="checks">{found.map((e) => <li key={e.work_id}><label><input type="checkbox" checked={has.has(e.work_id)} onChange={(x) => toggle.run(e.work_id, x.target.checked)} /><Cover src={e.cover} title={e.title} kind={e.work.kind} /><span>{e.title}<small className="muted">{byline(e.work)}</small></span></label></li>)}</ul>
      <p className="muted">Não está aqui? <Link to="/buscar">Buscar no catálogo</Link></p>
    </Sheet>
  );
}

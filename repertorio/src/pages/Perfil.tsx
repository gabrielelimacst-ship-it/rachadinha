import { useState } from "react";
import { Icon, Tabs } from "../components/ui";
import { KINDS } from "../domain/rules";
import type { Criterion, Kind } from "../domain/types";
import { save, useAction, useLibrary } from "../lib/data";
import { cap, KIND, today } from "../lib/format";
import { supabase } from "../lib/supabase";
import { BLOCKS, blocksOf, type Block } from "./Inicio";

export function Perfil() {
  const lib = useLibrary(), [kind, setKind] = useState<Kind>("filme"), [name, setName] = useState(lib.profile.display_name);
  const [theme, setTheme] = useState<string>(localStorage.getItem("tema") ?? "auto");
  const profile = useAction(save.profile), criterion = useAction(save.criterion);
  const blocks = blocksOf(lib.profile.settings);
  const setBlocks = (inicio: Block[]) => profile.run({ id: lib.profile.id, settings: { ...lib.profile.settings, inicio } });
  const move = (i: number, d: number) => { const b = [...blocks]; [b[i], b[i + d]] = [b[i + d], b[i]]; setBlocks(b); };
  const applyTheme = (t: string) => { setTheme(t); if (t === "auto") { localStorage.removeItem("tema"); delete document.documentElement.dataset.theme; } else { localStorage.setItem("tema", t); document.documentElement.dataset.theme = t; } };
  const criteria = lib.criteria.filter((c) => c.kind === kind), active = criteria.filter((c) => !c.archived), archived = criteria.filter((c) => c.archived);

  function exportAll() {
    const { byId: _, done: __, activities: ___, ...data } = lib;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ exportado_em: new Date().toISOString(), ...data }, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `repertorio-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="page narrow">
      <h1 className="page-title">Perfil</h1>
      <section className="block"><label className="field">Nome<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== lib.profile.display_name && profile.run({ id: lib.profile.id, display_name: name.trim() })} /></label>
        <div className="field"><span>Aparência</span><Tabs label="Aparência" value={theme} onChange={applyTheme} options={[["auto", "Do aparelho"], ["light", "Clara"], ["dark", "Escura"]]} /></div></section>

      <section className="block"><h2>Critérios de avaliação</h2><p className="muted">Peso 2 vale o dobro na média. Mudanças valem para as próximas notas; as antigas ficam como foram dadas.</p>
        <Tabs label="Categoria" value={kind} onChange={setKind} options={KINDS.map((k) => [k, cap(KIND[k].many)])} />
        <ul className="criteria">{active.map((c) => <CriterionRow key={c.id} c={c} onSave={criterion.run} />)}</ul>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, n = String(new FormData(f).get("n")).trim(); if (n) criterion.run({ kind, name: n, position: Math.max(0, ...criteria.map((c) => c.position)) + 1 }).then(() => f.reset()); }}><input name="n" maxLength={60} placeholder="Novo critério" aria-label="Novo critério" /><button className="btn small ghost">Adicionar</button></form>
        {archived.length > 0 && <p className="muted small">Guardados: {archived.map((c) => <button type="button" key={c.id} className="chip" onClick={() => criterion.run({ id: c.id, archived: false })}>{c.name} +</button>)}</p>}
      </section>

      <section className="block"><h2>Tela de início</h2><ul className="criteria">
        {blocks.map((b, i) => <li key={b}><span className="grow">{BLOCKS[b]}</span><button type="button" className="round" aria-label={`Subir ${BLOCKS[b]}`} disabled={!i || profile.busy} onClick={() => move(i, -1)}><Icon n="cima" /></button><button type="button" className="round" aria-label={`Descer ${BLOCKS[b]}`} disabled={i === blocks.length - 1 || profile.busy} onClick={() => move(i, 1)}><Icon n="baixo" /></button><button type="button" className="round" aria-label={`Esconder ${BLOCKS[b]}`} disabled={profile.busy} onClick={() => setBlocks(blocks.filter((x) => x !== b))}><Icon n="x" /></button></li>)}
      </ul><p>{(Object.keys(BLOCKS) as Block[]).filter((b) => !blocks.includes(b)).map((b) => <button type="button" key={b} className="chip" onClick={() => setBlocks([...blocks, b])}>{BLOCKS[b]} +</button>)}</p></section>

      <section className="block"><h2>Seus dados</h2><p className="muted">Um arquivo com toda a biblioteca, diário, notas, listas e metas. As fotos não vão junto.</p><button type="button" className="btn ghost" onClick={exportAll}>Baixar cópia</button></section>
      <section className="block credits"><button type="button" className="btn ghost" onClick={() => supabase.auth.signOut()}>Sair</button>
        <p className="muted small">Este produto usa a API do TMDB, mas não é endossado nem certificado pelo <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">TMDB</a>. Livros: <a href="https://books.google.com" target="_blank" rel="noreferrer">Google Books</a> e <a href="https://openlibrary.org" target="_blank" rel="noreferrer">Open Library</a>.</p></section>
    </div>
  );
}

function CriterionRow({ c, onSave }: { c: Criterion; onSave: (c: Partial<Criterion>) => void }) {
  const [name, setName] = useState(c.name), [weight, setWeight] = useState(String(c.weight));
  const commit = () => { const w = Number(weight.replace(",", ".")); if (!name.trim() || !(w > 0)) { setName(c.name); setWeight(String(c.weight)); } else if (name.trim() !== c.name || w !== c.weight) onSave({ id: c.id, name: name.trim(), weight: w }); };
  return <li><input className="grow" value={name} maxLength={60} aria-label="Nome do critério" onChange={(e) => setName(e.target.value)} onBlur={commit} /><label className="weight">peso <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} onBlur={commit} /></label><button type="button" className="round" aria-label={`Guardar ${c.name}`} title="Guardar: deixa de aparecer, sem mexer nas notas antigas" onClick={() => onSave({ id: c.id, archived: true })}><Icon n="x" /></button></li>;
}

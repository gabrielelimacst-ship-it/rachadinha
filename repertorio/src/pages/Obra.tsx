import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bars, ScoreLine } from "../components/charts";
import { RegisterSheet } from "../components/RegisterSheet";
import { Confirm, Cover, Empty, Icon, KindMark, Score, Sheet } from "../components/ui";
import { WorkForm } from "../components/WorkForm";
import { currentRating, experienceDate, experienceScore, isFinished, otherEditions, ratingValue } from "../domain/rules";
import type { Entry, Experience } from "../domain/types";
import { refreshWork } from "../lib/catalog";
import { save, useAction, useLibrary, usePhotoUrls } from "../lib/data";
import { byline, duration, language, longDate, plural, score, shortDate, SOURCE, statusLabel, STATUSES } from "../lib/format";
import { targetOf } from "./Inicio";

export function Obra() {
  const { id } = useParams(), lib = useLibrary();
  const entry = lib.byId.get(id ?? "");
  if (!entry) return <div className="page"><Empty title="Esta obra não está na sua biblioteca"><Link className="btn" to="/buscar">Buscar uma obra</Link></Empty></div>;
  return <Detail key={entry.work_id} entry={entry} />;
}

type Reg = { exp?: Experience; season?: number; finish?: boolean };

function Detail({ entry }: { entry: Entry }) {
  const lib = useLibrary(), nav = useNavigate(), w = entry.work, kind = w.kind;
  const [reg, setReg] = useState<Reg>(), [sheet, setSheet] = useState<"personalizar" | "listas" | "editar">(), [tag, setTag] = useState("");
  const update = useAction((patch: Parameters<typeof save.userWork>[1]) => save.userWork(entry.work_id, patch));
  const refresh = useAction(() => refreshWork(entry.work_id), "Informações do catálogo atualizadas. O que é seu ficou como estava.");
  const remove = useAction(async () => { await save.removeWork(entry); return true; }, "Obra retirada da biblioteca.");
  const addTag = useAction((n: string) => save.tag(entry.work_id, n)), dropTag = useAction((t: string) => save.untag(entry.work_id, t));

  const ongoing = entry.experiences.findLast((e) => e.outcome === "em_andamento");
  const rated = entry.experiences.filter((e) => e.season_number == null && experienceScore(e) != null);
  const last = rated[rated.length - 1], rating = last && currentRating(last);
  const editions = kind === "livro" ? otherEditions(lib.entries, w, entry.work_id) : [];
  const inLists = lib.curations.filter((c) => c.curation_items.some((i) => i.work_id === entry.work_id));
  const facts: [string, React.ReactNode][] = ([
    ["Título original", w.original_title !== entry.title && w.original_title], ["Direção", w.directors.join(", ")], ["Criação", w.creators.join(", ")], ["Autoria", w.authors.join(", ")],
    ["Elenco", w.cast_members.slice(0, 8).join(", ")], ["Editora", w.publisher], [kind === "livro" ? "Publicação" : "Lançamento", w.release_date ? longDate(w.release_date) : w.year], ["País", w.countries.join(", ")],
    ["Idioma", language(w.language)], [kind === "serie" ? "Episódio" : "Duração", w.runtime_min && duration(w.runtime_min)], ["Páginas", w.pages], ["Temporadas", w.seasons_count], ["Episódios", w.episodes_count],
    ["Situação", w.airing_status], ["ISBN", w.isbn13],
  ] as [string, React.ReactNode][]).filter(([, v]) => v);

  return (
    <article className="page obra">
      <aside><Cover src={entry.cover} title={entry.title} kind={kind} />
        <button type="button" className="btn wide" onClick={() => setReg(ongoing ? { exp: ongoing, finish: true } : {})}>{ongoing ? "Terminei" : entry.experiences.length ? "Registrar de novo" : "Registrar"}</button>
        <div className="aside-row">
          <select aria-label="Status" value={entry.status} disabled={update.busy} onChange={(e) => update.run({ status: e.target.value as Entry["status"] })}>{STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s, kind)}</option>)}</select>
          <button type="button" className="round fav" aria-pressed={entry.is_favorite} aria-label="Favorito" onClick={() => update.run({ is_favorite: !entry.is_favorite })}><Icon n="coracao" fill={entry.is_favorite} /></button>
        </div>
      </aside>

      <div className="obra-main">
        <header><KindMark kind={kind} /><h1>{entry.title}</h1><p className="lead">{byline(w)}</p>
          <p className="muted">{entry.genres.join(", ")}{entry.custom_genres && <span className="yours">seus gêneros</span>}</p></header>

        {rating && <section><h2>Sua nota</h2>
          <div className="composition"><p className="big-score">{score(ratingValue(rating))}<small>{shortDate(rating.created_at)}{rating.manual_score != null && rating.weighted_score != null && `, dada por você. A média dos critérios é ${score(rating.weighted_score)}`}</small></p>
            {rating.rating_scores.length > 0 && <Bars max={10} format={score} rows={[...rating.rating_scores].sort((a, b) => b.score - a.score).map((s) => ({ name: s.name, value: s.score, note: s.weight !== 1 ? `peso ${s.weight.toLocaleString("pt-BR")}` : undefined }))} />}</div>
          {rated.length > 1 && <><h3>De uma vez para outra</h3><ScoreLine points={rated.map((e) => ({ label: experienceDate(e)?.slice(0, 4) ?? "sem data", value: experienceScore(e)! }))} /></>}
        </section>}

        <section><h2>Suas experiências</h2>
          {entry.experiences.length ? <ol className="history">{[...entry.experiences].reverse().map((e) => <HistoryItem key={e.id} exp={e} entry={entry} onEdit={() => setReg({ exp: e })} />)}</ol>
            : <p className="muted">Nada registrado ainda. Mudar o status não cria um registro: use “Registrar” para guardar quando e como foi.</p>}
        </section>

        {w.seasons.length > 0 && <section><h2>Temporadas</h2><ul className="seasons">{w.seasons.map((s) => {
          const e = entry.experiences.findLast((x) => x.season_number === s.number);
          const seen = e?.outcome === "concluida" || entry.experiences.some(isFinished);
          return <li key={s.number}><span><b>{s.name ?? `Temporada ${s.number}`}</b><small className="muted">{[s.air_date?.slice(0, 4), s.episode_count && plural(s.episode_count, "episódio", "episódios")].filter(Boolean).join(" · ")}</small></span>
            {e && <Score value={experienceScore(e)} />}{seen && <span className="badge">Vista</span>}
            <button type="button" className="btn small ghost" onClick={() => setReg(e?.outcome === "em_andamento" ? { exp: e, finish: true } : { season: s.number })}>{e?.outcome === "em_andamento" ? "Terminei" : "Registrar"}</button></li>;
        })}</ul></section>}

        {entry.note && <section><h2>Sua anotação</h2><p className="prose">{entry.note}</p></section>}

        <section><h2>Tags e listas</h2>
          <div className="chips">{entry.tags.map((t) => <button type="button" key={t.id} className="chip" aria-label={`Tirar a tag ${t.name}`} onClick={() => dropTag.run(t.id)}>{t.name} <Icon n="x" /></button>)}
            <form onSubmit={async (e) => { e.preventDefault(); if (tag.trim()) { await addTag.run(tag); setTag(""); } }}><input className="chip-input" list="todas-tags" value={tag} maxLength={60} placeholder="+ tag" aria-label="Nova tag" onChange={(e) => setTag(e.target.value)} /></form>
            <datalist id="todas-tags">{lib.tags.map((t) => <option key={t.id} value={t.name} />)}</datalist></div>
          <p className="chips">{inLists.map((c) => <Link key={c.id} className="chip" to={`/listas/${c.id}`}>{c.name}</Link>)}<button type="button" className="link" onClick={() => setSheet("listas")}>Pôr em uma lista ou coleção</button></p>
        </section>

        <section><h2>Sobre {kind === "serie" ? "a série" : `o ${kind}`}</h2>
          {w.synopsis && <p className="prose">{w.synopsis}</p>}
          <dl className="sheet-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {editions.length > 0 && <p className="note">Outras edições na sua biblioteca: {editions.map((e, i) => <span key={e.work_id}>{i > 0 && ", "}<Link to={`/obra/${e.work_id}`}>{[e.work.publisher, e.work.year].filter(Boolean).join(", ") || e.title}</Link></span>)}</p>}
          <p className="muted small">Fonte: {SOURCE[w.source]}{w.synced_at && `, atualizado em ${shortDate(w.synced_at)}`}</p>
          <div className="actions"><button type="button" className="link" onClick={() => setSheet("personalizar")}>Personalizar</button>
            {w.source === "manual" ? <button type="button" className="link" onClick={() => setSheet("editar")}>Editar cadastro</button> : <button type="button" className="link" disabled={refresh.busy} onClick={() => refresh.run()}>{refresh.busy ? "Atualizando…" : "Atualizar do catálogo"}</button>}
            {entry.experiences.length ? <span className="muted small">Para tirar da biblioteca, apague antes os registros.</span> : <Confirm ask="Tirar da biblioteca?" busy={remove.busy} onConfirm={async () => { if (await remove.run()) nav("/biblioteca"); }}>Tirar da biblioteca</Confirm>}</div>
        </section>
      </div>

      {reg && <RegisterSheet target={targetOf(entry)} {...reg} onClose={() => setReg(undefined)} />}
      {sheet === "personalizar" && <Customize entry={entry} onClose={() => setSheet(undefined)} />}
      {sheet === "editar" && <WorkForm work={w} onClose={() => setSheet(undefined)} onSaved={() => setSheet(undefined)} />}
      {sheet === "listas" && <PickLists entry={entry} onClose={() => setSheet(undefined)} />}
    </article>
  );
}

const outcomeText = (e: Experience, i: number, kind: Entry["work"]["kind"]) => {
  const part = e.season_number != null ? `Temporada ${e.season_number}: ` : "";
  if (isFinished(e) && i > 0) return kind === "livro" ? "releitura" : "de novo";
  return part + (e.outcome === "concluida" ? "terminou" : e.outcome === "em_andamento" ? "em andamento" : "largou");
};

function HistoryItem({ exp: e, entry, onEdit }: { exp: Experience; entry: Entry; onEdit: () => void }) {
  const date = experienceDate(e), nth = entry.experiences.filter(isFinished).indexOf(e);
  const older = e.ratings.slice(0, -1);
  return (
    <li><div className="history-head"><b>{date ? longDate(date) : "Sem data"}</b><span className="muted">{outcomeText(e, nth, entry.work.kind)}</span><Score value={experienceScore(e)} /><button type="button" className="link small" onClick={onEdit}>Editar</button></div>
      <ExperienceBody exp={e} />
      {older.length > 0 && <p className="muted small">Notas anteriores deste registro: {older.map((r) => `${score(ratingValue(r))} (${shortDate(r.created_at)})`).join(", ")}</p>}</li>
  );
}

export function ExperienceBody({ exp: e }: { exp: Experience }) {
  const urls = usePhotoUrls(e.photos).data ?? [];
  const meta = [e.started_on && e.finished_on && e.started_on !== e.finished_on && `começou em ${shortDate(e.started_on)}`, e.at_time?.slice(0, 5), e.company && `com ${e.company}`, e.place, e.platform, e.mood && `humor: ${e.mood.toLowerCase()}`].filter(Boolean);
  return <>
    {meta.length > 0 && <p className="muted small">{meta.join(" · ")}</p>}
    {e.impressions && <p className="prose"><em>{e.impressions}</em></p>}
    {e.comments && <p className="prose">{e.comments}</p>}
    {e.quotes.map((q, i) => <blockquote key={i}>{q}</blockquote>)}
    {urls.length > 0 && <div className="photos">{urls.map((u, i) => <a key={u} className="photo" href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Foto ${i + 1} do registro`} loading="lazy" /></a>)}</div>}
  </>;
}

function Customize({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { run, busy } = useAction(async (d: FormData) => {
    const t = (k: string) => String(d.get(k) ?? "").trim() || null, g = t("genres");
    await save.userWork(entry.work_id, { custom_title: t("title"), custom_cover_url: t("cover"), custom_genres: g ? g.split(",").map((x) => x.trim()).filter(Boolean) : null, note: t("note") });
    return true;
  }, "Personalização salva.");
  return (
    <Sheet title="Personalizar" onClose={onClose}><form onSubmit={async (e) => { e.preventDefault(); if (await run(new FormData(e.currentTarget))) onClose(); }}>
      <p className="muted">Vale só para você e não muda quando o catálogo é atualizado. Deixe em branco para usar a informação original.</p>
      <div className="fields">
        <label className="field full">Título<input name="title" defaultValue={entry.custom_title ?? ""} placeholder={entry.work.title} /></label>
        <label className="field full">Gêneros<input name="genres" defaultValue={entry.custom_genres?.join(", ") ?? ""} placeholder={entry.work.genres.join(", ") || "separe por vírgula"} /></label>
        <label className="field full">Endereço de outra capa<input name="cover" type="url" pattern="https://.*" title="O endereço precisa começar com https://" defaultValue={entry.custom_cover_url ?? ""} placeholder="https://…" /></label>
        <label className="field full">Anotação sobre a obra<textarea name="note" rows={4} defaultValue={entry.note ?? ""} /></label>
      </div><footer className="sheet-foot"><button className="btn" disabled={busy}>Salvar</button></footer></form></Sheet>
  );
}

function PickLists({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const lib = useLibrary(), [name, setName] = useState("");
  const toggle = useAction((id: string, on: boolean) => (on ? save.addItem(id, entry.work_id) : save.removeItem(id, entry.work_id)));
  const create = useAction(async (type: "lista" | "colecao") => { await save.addItem(await save.curation({ type, name: name.trim() }), entry.work_id); setName(""); });
  return (
    <Sheet title="Listas e coleções" onClose={onClose}>
      <ul className="checks">{lib.curations.map((c) => <li key={c.id}><label><input type="checkbox" checked={c.curation_items.some((i) => i.work_id === entry.work_id)} onChange={(e) => toggle.run(c.id, e.target.checked)} /> {c.name} <span className="muted small">{c.type === "lista" ? "lista" : "coleção"}</span></label></li>)}</ul>
      <label className="field full">Criar outra<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Nome" /></label>
      <footer className="sheet-foot"><button type="button" className="btn ghost" disabled={!name.trim() || create.busy} onClick={() => create.run("colecao")}>Criar coleção</button><button type="button" className="btn" disabled={!name.trim() || create.busy} onClick={() => create.run("lista")}>Criar lista</button></footer>
    </Sheet>
  );
}

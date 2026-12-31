import { useState } from "react";
import { Link } from "react-router-dom";
import { RegisterSheet } from "../components/RegisterSheet";
import { Cover, Empty, KindMark, Score, Tabs } from "../components/ui";
import { byDate, experienceDate, experienceScore, isFinished, KINDS } from "../domain/rules";
import type { Entry, Experience, Kind } from "../domain/types";
import { useLibrary } from "../lib/data";
import { cap, KIND, monthYear, outcomeLabel, weekday } from "../lib/format";
import { targetOf } from "./Inicio";
import { ExperienceBody } from "./Obra";

export function Diario() {
  const { entries } = useLibrary();
  const [year, setYear] = useState(""), [kind, setKind] = useState<Kind | "tudo">("tudo"), [limit, setLimit] = useState(60);
  const [edit, setEdit] = useState<{ entry: Entry; exp: Experience }>();
  const all = entries.flatMap((entry) => entry.experiences.map((exp) => ({ entry, exp }))).sort((a, b) => byDate(b.exp, a.exp));
  const years = [...new Set(all.flatMap((x) => experienceDate(x.exp)?.slice(0, 4) ?? []))];
  const rows = all.filter((x) => (kind === "tudo" || x.entry.work.kind === kind) && (!year || (year === "sem" ? !experienceDate(x.exp) : experienceDate(x.exp)?.startsWith(year))));
  const months = Map.groupBy(rows.slice(0, limit), (x) => { const d = experienceDate(x.exp); return d ? monthYear(d) : "Sem data"; });
  return (
    <div className="page narrow">
      <h1 className="page-title">Diário</h1>
      {!all.length ? <Empty title="Seu diário está em branco"><p>Cada vez que você vê ou lê algo vira uma página aqui, com data, companhia, humor e o que ficou.</p><Link className="btn" to="/buscar">Escrever a primeira</Link></Empty> : <>
        <div className="toolbar"><Tabs label="Categoria" value={kind} onChange={setKind} options={[["tudo", "Tudo"], ...KINDS.map((k): [Kind, string] => [k, cap(KIND[k].many)])]} />
          <select aria-label="Período" value={year} onChange={(e) => setYear(e.target.value)}><option value="">Todos os anos</option>{years.map((y) => <option key={y}>{y}</option>)}{all.some((x) => !experienceDate(x.exp)) && <option value="sem">Sem data</option>}</select></div>
        {!rows.length && <Empty title="Nada neste período" />}
        {[...months].map(([month, xs]) => <section key={month} className="diary-month"><h2>{month}</h2><ol>{xs.map(({ entry, exp }) => {
          const d = experienceDate(exp), again = isFinished(exp) && entry.experiences.filter(isFinished)[0] !== exp;
          return <li key={exp.id} className="diary"><time dateTime={d ?? undefined}>{d ? <><b>{Number(d.slice(8, 10))}</b><small>{weekday(d)}</small></> : <small>sem data</small>}</time>
            <Link to={`/obra/${entry.work_id}`} className="mini"><Cover src={entry.cover} title={entry.title} kind={entry.work.kind} /></Link>
            <div><p className="diary-title"><Link to={`/obra/${entry.work_id}`} className="strong">{entry.title}</Link><Score value={experienceScore(exp)} /></p>
              <p className="muted small"><KindMark kind={entry.work.kind} label={false} /> {[exp.season_number != null && `Temporada ${exp.season_number}`, again ? (entry.work.kind === "livro" ? "Releitura" : "De novo") : outcomeLabel[exp.outcome]].filter(Boolean).join(" · ")} · <button type="button" className="link small" onClick={() => setEdit({ entry, exp })}>Editar</button></p>
              <ExperienceBody exp={exp} /></div></li>;
        })}</ol></section>)}
        {rows.length > limit && <button type="button" className="btn ghost" onClick={() => setLimit(limit + 60)}>Mostrar mais</button>}</>}
      {edit && <RegisterSheet target={targetOf(edit.entry)} exp={edit.exp} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

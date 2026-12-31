import { useState } from "react";
import { Link } from "react-router-dom";
import { Columns, Legend } from "../components/charts";
import { RegisterSheet, type Target } from "../components/RegisterSheet";
import { Shelf } from "../components/Shelf";
import { Cover, Empty, WorkCard, YearStepper } from "../components/ui";
import { KINDS } from "../domain/rules";
import { countByKind, goalProgress, inYear, monthly } from "../domain/stats";
import type { Activity, Entry, Experience } from "../domain/types";
import { useLibrary } from "../lib/data";
import { KIND, kindCount, MONTHS, score, shortDate, statusLabel, today, upTo1 } from "../lib/format";

export const BLOCKS = { andamento: "Em andamento", metas: "Metas do ano", ritmo: "Mês a mês", favoritos: "Favoritos", melhores: "Melhores notas", atividade: "Últimas atividades" };
export type Block = keyof typeof BLOCKS;
export const blocksOf = (s: { inicio?: string[] }) => (s.inicio?.filter((b) => b in BLOCKS) as Block[] | undefined) ?? (Object.keys(BLOCKS) as Block[]);

export const targetOf = (e: Entry): Target => ({ work_id: e.work_id, title: e.title, kind: e.work.kind, seasons: e.work.seasons, entry: e });

function activityText(a: Activity, e: Entry | undefined) {
  const p = a.payload as { para?: Entry["status"]; status?: Entry["status"]; resultado?: Experience["outcome"]; temporada?: number; nota?: number };
  if (a.verb === "avaliou") return `Nota ${score(p.nota)}`;
  if (a.verb === "registrou") return `${p.resultado === "em_andamento" ? "Começou" : p.resultado === "abandonada" ? "Largou" : "Terminou"}${p.temporada ? ` a temporada ${p.temporada}` : ""}`;
  if (a.verb === "adicionou") return "Entrou na biblioteca";
  return p.para && e ? `Agora: ${statusLabel(p.para, e.work.kind).toLowerCase()}` : "Mudou de status";
}

/** Um registro gera várias atividades (entrou, mudou de status, avaliou) na mesma transação: aqui viram uma linha só. */
function moments(list: Activity[]) {
  return [...Map.groupBy(list, (a) => `${a.work_id} ${a.created_at}`).values()].map((g) => {
    const main = g.find((a) => a.verb === "registrou") ?? g.find((a) => a.verb !== "avaliou"), note = g.find((a) => a.verb === "avaliou");
    return { ...g[0], texts: (e: Entry) => [main, note].flatMap((a) => (a ? activityText(a, e) : [])).join(", ").replace(", Nota", ", nota") };
  });
}

export function Inicio() {
  const lib = useLibrary();
  const now = Number(today().slice(0, 4));
  const [year, setYear] = useState(now);
  const [reg, setReg] = useState<{ target: Target; exp?: Experience }>();
  const items = inYear(lib.done, year), counts = countByKind(items);
  const goals = lib.goals.filter((g) => g.year === year).map((g) => ({ g, p: goalProgress(g, lib.done, today()) }));
  const ongoing = lib.entries.filter((e) => e.status === "consumindo");
  const best = [...new Set(items.map((c) => c.entry))].filter((e) => e.score != null).sort((a, b) => b.score! - a.score!).slice(0, 6);
  const favorites = lib.entries.filter((e) => e.is_favorite).slice(-12).reverse();
  const ghosts = goals.reduce((a, x) => a + x.p.remaining, 0);

  const sections: Record<Block, React.ReactNode> = {
    andamento: ongoing.length > 0 && (
      <ul className="ongoing">{ongoing.map((e) => {
        const exp = e.experiences.findLast((x) => x.outcome === "em_andamento");
        return <li key={e.work_id}><Link to={`/obra/${e.work_id}`} className="mini"><Cover src={e.cover} title={e.title} kind={e.work.kind} /></Link>
          <div><Link to={`/obra/${e.work_id}`} className="strong">{e.title}</Link><p className="muted small">{exp?.started_on ? `Desde ${shortDate(exp.started_on)}` : statusLabel(e.status, e.work.kind)}{exp?.season_number ? `, temporada ${exp.season_number}` : ""}</p>
            <button type="button" className="btn small ghost" onClick={() => setReg({ target: targetOf(e), exp })}>{exp ? "Terminei" : "Registrar"}</button></div></li>;
      })}</ul>
    ),
    metas: (
      <div className="goals">
        {goals.map(({ g, p }) => (
          <Link to="/metas" key={g.kind} className="goal"><span><b>{p.done}</b> de {kindCount(g.target, g.kind)}</span>
            <span className={`meter k-${g.kind}`} role="img" aria-label={`${p.pct}%`}><i style={{ width: `${Math.min(100, p.pct)}%` }} /></span>
            <small className="muted">{p.remaining === 0 ? "Meta cumprida" : p.perMonth == null ? `Fechou em ${p.pct}%` : `Faltam ${p.remaining}, cerca de ${upTo1(p.perMonth)} por mês`}</small></Link>
        ))}
        {!goals.length && <p className="muted">Nenhuma meta para {year}. <Link to="/metas">Definir uma</Link>, se quiser.</p>}
      </div>
    ),
    ritmo: items.length > 0 && <Columns labels={MONTHS.map((m) => m[0].toUpperCase())} names={MONTHS} data={monthly(items)} />,
    favoritos: favorites.length > 0 && <div className="row-scroll">{favorites.map((e) => <WorkCard key={e.work_id} entry={e} />)}</div>,
    melhores: best.length > 0 && <div className="row-scroll">{best.map((e) => <WorkCard key={e.work_id} entry={e} />)}</div>,
    atividade: lib.activities.length > 0 && (
      <ul className="activity">{moments(lib.activities).slice(0, 6).map((a) => { const e = lib.byId.get(a.work_id ?? ""); return e && <li key={a.id}><time className="muted small">{shortDate(new Date(a.created_at).toLocaleDateString("sv"))}</time><Link to={`/obra/${e.work_id}`}>{e.title}</Link><span className="muted">{a.texts(e)}</span></li>; })}</ul>
    ),
  };

  return (
    <>
      <section className="hero">
        <div className="hero-head">
          <YearStepper year={year} onChange={setYear} />
          <h1>{KINDS.map((k) => <span key={k}><b>{counts[k]}</b> {counts[k] === 1 ? KIND[k].one : KIND[k].many}</span>)}</h1>
        </div>
        {items.length || ghosts ? <Shelf items={items} ghosts={ghosts} /> : <div className="shelf-empty"><p>{lib.entries.length ? `Nada terminado em ${year} ainda.` : "Sua estante começa vazia. Cada filme, série ou livro que você terminar vira uma lombada aqui."}</p><Link className="btn light" to="/buscar">Procurar uma obra</Link></div>}
        {items.length > 0 && <div className="hero-foot"><Legend /><p>Quanto mais alta a lombada, maior a nota. Quanto mais larga, mais tempo.{ghosts > 0 && " Os contornos são o que falta para as metas."}</p></div>}
      </section>
      <div className="page blocks">
        {blocksOf(lib.profile.settings).map((b) => sections[b] && <section key={b} className={`block b-${b}`}><h2>{BLOCKS[b]}{b === "ritmo" || b === "melhores" ? <small> em {year}</small> : null}</h2>{sections[b]}</section>)}
        {!lib.entries.length && <Empty title="Três jeitos de começar"><p>Registre a última coisa que você terminou, guarde algo que quer ver ou ler, ou só dê uma olhada nas buscas.</p></Empty>}
      </div>
      {reg && <RegisterSheet target={reg.target} exp={reg.exp} finish={!!reg.exp} onClose={() => setReg(undefined)} />}
    </>
  );
}

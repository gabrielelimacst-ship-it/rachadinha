import { useState } from "react";
import { Bars } from "../components/charts";
import { KindMark, YearStepper } from "../components/ui";
import { KINDS } from "../domain/rules";
import { goalProgress } from "../domain/stats";
import type { CountMode, Kind } from "../domain/types";
import { save, useAction, useLibrary } from "../lib/data";
import { cap, KIND, kindCount, MONTHS, plural, today, upTo1 } from "../lib/format";

const MODES: Record<CountMode, string> = { unicas: "Cada obra conta uma vez no ano", todas: "Repetidas também contam", so_primeira_vez: "Só obras inéditas para mim" };

export function Metas() {
  const lib = useLibrary(), [year, setYear] = useState(Number(today().slice(0, 4)));
  const past = [...new Set(lib.goals.map((g) => g.year))].filter((y) => y !== year).sort((a, b) => b - a);
  return (
    <div className="page narrow">
      <div className="toolbar"><h1 className="page-title">Metas</h1><YearStepper year={year} onChange={setYear} /></div>
      {KINDS.map((k) => <GoalCard key={k + year} kind={k} year={year} />)}
      {past.length > 0 && <section className="block"><h2>Outros anos</h2><div className="scroll"><table><thead><tr><th>Ano</th>{KINDS.map((k) => <th key={k}>{cap(KIND[k].many)}</th>)}</tr></thead>
        <tbody>{past.map((y) => <tr key={y}><td><button type="button" className="link" onClick={() => setYear(y)}>{y}</button></td>{KINDS.map((k) => { const g = lib.goals.find((x) => x.year === y && x.kind === k); return <td key={k}>{g ? `${goalProgress(g, lib.done, today()).done} de ${g.target}` : "–"}</td>; })}</tr>)}</tbody></table></div></section>}
    </div>
  );
}

function GoalCard({ kind, year }: { kind: Kind; year: number }) {
  const lib = useLibrary(), goal = lib.goals.find((g) => g.year === year && g.kind === kind);
  const [target, setTarget] = useState(goal ? String(goal.target) : "");
  const store = useAction(save.goal), drop = useAction(save.removeGoal);
  const p = goal && goalProgress(goal, lib.done, today()), n = Number(target);
  const mode = goal?.count_mode ?? "unicas";
  return (
    <section className="block goal-card">
      <h2><KindMark kind={kind} label={false} /> {cap(KIND[kind].many)}</h2>
      <form className="goal-form" onSubmit={(e) => { e.preventDefault(); if (n > 0) store.run({ year, kind, target: n, count_mode: mode }); }}>
        <label>Meta de <input type="number" min={1} max={9999} value={target} onChange={(e) => setTarget(e.target.value)} aria-label={`Meta de ${KIND[kind].many} em ${year}`} /> {KIND[kind].many}</label>
        {n > 0 && n !== goal?.target && <button className="btn small" disabled={store.busy}>Salvar</button>}
        {goal && <button type="button" className="link small" onClick={async () => { await drop.run(goal); setTarget(""); }}>Tirar meta</button>}
      </form>
      {goal && p && <>
        <span className={`meter k-${kind}`} role="img" aria-label={`${p.pct}% concluído`}><i style={{ width: `${Math.min(100, p.pct)}%` }} /></span>
        <p><b>{p.done}</b> de {goal.target}, {p.pct}%. {p.remaining === 0 ? "Meta cumprida." : p.perMonth == null ? "O ano terminou por aqui." : `Faltam ${p.remaining}: cerca de ${upTo1(p.perMonth)} por mês até dezembro.`}{p.repeats > 0 && ` ${plural(p.repeats, "repetição", "repetições")} no ano.`}</p>
        <label className="field">Como contar<select value={mode} onChange={(e) => store.run({ ...pick(goal), count_mode: e.target.value as CountMode })}>{Object.entries(MODES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {p.done > 0 && <details className="more"><summary>Mês a mês</summary><Bars rows={p.months.map((v, i) => ({ name: MONTHS[i], value: v }))} /></details>}
      </>}
      {!goal && <p className="muted small">Já {kindCount(lib.done.filter((c) => c.entry.work.kind === kind && c.date?.startsWith(String(year))).length, kind)} em {year}, sem meta definida.</p>}
    </section>
  );
}
const pick = ({ year, kind, target, count_mode }: { year: number; kind: Kind; target: number; count_mode: CountMode }) => ({ year, kind, target, count_mode });

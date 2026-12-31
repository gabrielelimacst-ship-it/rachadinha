import { useState, type ReactNode } from "react";
import { KINDS } from "../domain/rules";
import type { Kind } from "../domain/types";
import { cap, KIND, kindCount, num, score } from "../lib/format";

const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <details className="as-table"><summary>Ver como tabela</summary>
    <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
  </details>
);

export const Legend = ({ kinds = KINDS }: { kinds?: Kind[] }) => (
  <ul className="legend">{kinds.map((k) => <li key={k}><i className={`dot k-${k}`} />{cap(KIND[k].many)}</li>)}</ul>
);

/** Colunas empilhadas por categoria. Serve para meses e para anos. */
export function Columns({ labels, names, data, kinds = KINDS }: { labels: string[]; names?: string[]; data: Record<Kind, number>[]; kinds?: Kind[] }) {
  const [at, setAt] = useState<number | null>(null);
  const total = (d: Record<Kind, number>) => kinds.reduce((a, k) => a + d[k], 0);
  const max = Math.max(4, ...data.map(total)), top = Math.max(...data.map(total));
  const name = (i: number) => names?.[i] ?? labels[i];
  return (
    <figure className="chart">
      {kinds.length > 1 && <Legend kinds={kinds} />}
      <div className="columns" onPointerLeave={() => setAt(null)}>
        {data.map((d, i) => {
          const t = total(d);
          return (
            <button type="button" key={i} className="col" onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}
              aria-label={`${name(i)}: ${kinds.map((k) => kindCount(d[k], k)).join(", ")}`}>
              <span className="plot">
                {t > 0 && t === top && <b className="tip-label">{t}</b>}
                <span className="stack" style={{ height: `${(t / max) * 100}%` }}>{[...kinds].reverse().map((k) => d[k] > 0 && <i key={k} className={`k-${k}`} style={{ flexGrow: d[k] }} />)}</span>
              </span>
              <span className="tick">{labels[i]}</span>
              {at === i && (
                <span className={`tooltip${i > data.length / 2 ? " end" : ""}`}><small>{name(i)}</small>
                  {kinds.map((k) => <span key={k}><i className={`key k-${k}`} /><b>{d[k]}</b> {d[k] === 1 ? KIND[k].one : KIND[k].many}</span>)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Table head={["", ...kinds.map((k) => cap(KIND[k].many))]} rows={data.map((d, i) => [name(i), ...kinds.map((k) => d[k])])} />
    </figure>
  );
}

/** Barras horizontais de uma série só; o valor fica na ponta. */
export function Bars({ rows, max, format = num }: { rows: { name: string; value: number; note?: string }[]; max?: number; format?: (n: number) => string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">{rows.map((r) => (
      <li key={r.name} title={r.note}><span className="bar-name">{r.name}{r.note && <small>{r.note}</small>}</span>
        <span className="bar-track"><i style={{ width: `${(r.value / m) * 86}%` }} /><b>{format(r.value)}</b></span></li>
    ))}</ul>
  );
}

export function Histogram({ data }: { data: number[] }) {
  const max = Math.max(1, ...data);
  return (
    <figure className="chart"><div className="columns hist">{data.map((n, i) => (
      <span key={i} className="col" tabIndex={0} aria-label={`Nota ${i}: ${n}`}><span className="plot">{n > 0 && <b className="tip-label">{n}</b>}<span className="stack" style={{ height: `${(n / max) * 100}%` }}>{n > 0 && <i className="k-neutral" />}</span></span><span className="tick">{i}</span></span>
    ))}</div></figure>
  );
}

/** Evolução da nota de uma mesma obra entre as experiências. */
export function ScoreLine({ points }: { points: { label: string; value: number }[] }) {
  const W = 100 / points.length;
  const y = (v: number) => 100 - v * 10;
  return (
    <figure className="chart score-line" aria-label={points.map((p) => `${p.label}: ${score(p.value)}`).join("; ")}>
      <div className="line-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={points.map((p, i) => `${W * (i + 0.5)},${y(p.value)}`).join(" ")} /></svg>
        {points.map((p, i) => <span key={i} className="pt" style={{ left: `${W * (i + 0.5)}%`, top: `${y(p.value)}%` }}><b>{score(p.value)}</b></span>)}
      </div>
      <div className="line-x">{points.map((p, i) => <span key={i}>{p.label}</span>)}</div>
    </figure>
  );
}

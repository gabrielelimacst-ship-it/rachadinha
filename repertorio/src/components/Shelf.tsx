import { Link } from "react-router-dom";
import { experienceScore } from "../domain/rules";
import type { Completion } from "../domain/stats";
import type { Work } from "../domain/types";
import { KIND, score, shortDate } from "../lib/format";

/** Espessura da lombada = tempo dedicado: páginas do livro, minutos do filme, total de episódios da série. */
function thickness(w: Work) {
  const hours = w.kind === "livro" ? (w.pages ?? 250) / 40 : w.kind === "filme" ? (w.runtime_min ?? 110) / 60 : ((w.runtime_min ?? 45) * (w.episodes_count ?? 10)) / 60;
  return Math.round(Math.min(58, 24 + Math.sqrt(hours) * 6));
}

/** A estante do ano: cada obra terminada vira uma lombada. Altura = nota. Contornos vazios = o que falta para a meta. */
export function Shelf({ items, ghosts }: { items: Completion[]; ghosts: number }) {
  return (
    <ul className="shelf">
      {items.map(({ entry, exp, date, repeat }) => {
        const s = experienceScore(exp), k = entry.work.kind;
        return (
          <li key={exp.id}>
            <Link to={`/obra/${entry.work_id}`} className={`spine k-${k}${repeat ? " repeat" : ""}`} style={{ width: thickness(entry.work), height: s == null ? 118 : 96 + s * 7 }}
              title={`${entry.title} · ${date ? shortDate(date) : ""}${s == null ? "" : ` · nota ${score(s)}`}`} aria-label={`${entry.title}, ${KIND[k].one}${s == null ? "" : `, nota ${score(s)}`}`}>
              <span>{entry.title}</span>
            </Link>
          </li>
        );
      })}
      {Array.from({ length: Math.min(ghosts, 60) }, (_, i) => <li key={`g${i}`} aria-hidden="true"><span className="slot" style={{ height: 104 + ((i * 37) % 50) }} /></li>)}
    </ul>
  );
}

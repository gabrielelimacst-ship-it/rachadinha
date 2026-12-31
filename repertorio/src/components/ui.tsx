import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Entry, Kind } from "../domain/types";
import { byline, cap, KIND, score } from "../lib/format";

const PATHS = {
  inicio: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", biblioteca: "M5 4h4v16H5zM11 4h3v16h-3zM16 5l3-1 3.500 15-3 1z", mais: "M12 5v14M5 12h14",
  busca: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5", diario: "M6 3h12v18H6zM9 3v18M12 8h3M12 12h3", listas: "M4 6h2M9 6h11M4 12h2M9 12h11M4 18h2M9 18h11",
  numeros: "M5 20V10M12 20V4M19 20v-7", metas: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z", perfil: "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-5 4-7 8-7s7 2 8 7",
  x: "M6 6l12 12M18 6L6 18", coracao: "M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0112 7a4.500 4.500 0 019 1.500C21 12 19 15 12 20z", esq: "M15 5l-7 7 7 7", dir: "M9 5l7 7-7 7",
  cima: "M5 15l7-7 7 7", baixo: "M5 9l7 7 7-7", foto: "M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z", grade: "M4 4h6v7H4zM14 4h6v7h-6zM4 14h6v6H4zM14 14h6v6h-6z",
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ n, fill }: { n: IconName; fill?: boolean }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[n]} /></svg>
);

/** Capa; quando não há imagem (ou ela falha), uma capa tipográfica na cor da categoria. */
export function Cover({ src, title, kind }: { src?: string | null; title: string; kind: Kind }) {
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src) return <img className="cover" src={src} alt="" loading="lazy" onError={() => setFailed(src)} />;
  return <span className={`cover blank k-${kind}`} aria-hidden="true"><b>{title}</b></span>;
}

export const KindMark = ({ kind, label = true }: { kind: Kind; label?: boolean }) => (
  <span className="kind"><i className={`dot k-${kind}`} />{label && cap(KIND[kind].one)}</span>
);
export const Score = ({ value }: { value: number | null }) => (value == null ? null : <span className="score" aria-label={`Nota ${score(value)}`}>{score(value)}</span>);

export const WorkCard = ({ entry, sub }: { entry: Entry; sub?: ReactNode }) => (
  <Link className="work" to={`/obra/${entry.work_id}`}>
    <span className="work-cover"><Cover src={entry.cover} title={entry.title} kind={entry.work.kind} /><Score value={entry.score} /></span>
    <span className="work-title">{entry.title}</span>
    <span className="muted small"><KindMark kind={entry.work.kind} label={false} /> {sub ?? (byline(entry.work) || cap(KIND[entry.work.kind].one))}</span>
  </Link>
);

export function Tabs<T extends string>({ options, value, onChange, label }: { options: [T, ReactNode][]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

/** Painel que sobe no celular e abre no centro no computador. Esc, fundo e X fecham. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={wide ? "sheet wide" : "sheet"} aria-label={title} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-in">
        <header className="sheet-head"><h2>{title}</h2><button type="button" className="round" onClick={onClose} aria-label="Fechar"><Icon n="x" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

/** Ação destrutiva em dois toques, sem janela do navegador. */
export function Confirm({ children, ask, onConfirm, busy }: { children: ReactNode; ask: string; onConfirm: () => void; busy?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="link danger" onClick={() => setOpen(true)}>{children}</button>;
  return (
    <span className="confirm" role="alertdialog" aria-label={ask}>{ask}
      <button type="button" className="btn small danger" disabled={busy} onClick={onConfirm}>Sim, apagar</button>
      <button type="button" className="btn small ghost" autoFocus onClick={() => setOpen(false)}>Manter</button>
    </span>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h3>{title}</h3>{children}</div>;

export function YearStepper({ year, onChange, min }: { year: number; onChange: (y: number) => void; min?: number }) {
  const max = new Date().getFullYear() + 1;
  return (
    <div className="stepper">
      <button type="button" className="round" aria-label="Ano anterior" disabled={min != null && year <= min} onClick={() => onChange(year - 1)}><Icon n="esq" /></button>
      <output>{year}</output>
      <button type="button" className="round" aria-label="Próximo ano" disabled={year >= max} onClick={() => onChange(year + 1)}><Icon n="dir" /></button>
    </div>
  );
}

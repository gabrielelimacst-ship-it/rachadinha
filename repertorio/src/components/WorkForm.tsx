import { useState } from "react";
import type { Kind, Work } from "../domain/types";
import { save, useAction } from "../lib/data";
import { cap, KIND } from "../lib/format";
import { Sheet, Tabs } from "./ui";

const split = (s: FormDataEntryValue | null) => String(s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Cadastro manual: para o que os catálogos não conhecem. Só o título é obrigatório. */
export function WorkForm({ work, initial, onClose, onSaved }: { work?: Work; initial?: { kind: Kind; title: string }; onClose: () => void; onSaved: (id: string, kind: Kind, title: string) => void }) {
  const [kind, setKind] = useState<Kind>(work?.kind ?? initial?.kind ?? "filme");
  const { run, busy } = useAction(async (w: Partial<Work>) => {
    const id = await save.manualWork(w, work?.id);
    if (!work) await save.ensure(id); // já entra na biblioteca, mesmo que a pessoa desista de registrar agora
    return id;
  });
  const who = kind === "livro" ? "authors" : kind === "filme" ? "directors" : "creators";
  const input = (name: string, label: string, value: unknown, props: object = {}) => <label className="field">{label}<input name={name} defaultValue={value == null ? "" : String(value)} {...props} /></label>;
  return (
    <Sheet title={work ? "Editar cadastro" : "Cadastrar à mão"} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const int = (k: string) => Number(d.get(k)) || null, text = (k: string) => String(d.get(k) ?? "").trim() || null;
        const title = text("title")!, isbn = (text("isbn13") ?? "").replace(/\D/g, "");
        const id = await run({
          kind, title, original_title: text("original_title"), year: int("year"), [who]: split(d.get("who")), genres: split(d.get("genres")), synopsis: text("synopsis"), cover_url: text("cover_url"),
          ...(kind === "livro" ? { pages: int("pages"), publisher: text("publisher"), isbn13: isbn.length === 13 ? isbn : null } : { runtime_min: int("runtime_min"), cast_members: split(d.get("cast")) }),
          ...(kind === "serie" && { seasons_count: int("seasons_count"), episodes_count: int("episodes_count") }),
        });
        if (id) onSaved(id, kind, title);
      }}>
        {!work && <Tabs label="Categoria" value={kind} onChange={setKind} options={(["filme", "serie", "livro"] as const).map((k) => [k, cap(KIND[k].one)])} />}
        <div className="fields">
          <label className="field full">Título<input name="title" required maxLength={500} defaultValue={work?.title ?? initial?.title} autoFocus /></label>
          {input("who", kind === "livro" ? "Autoria" : kind === "filme" ? "Direção" : "Criação", work?.[who].join(", "), { placeholder: "separe por vírgula" })}
          {input("year", "Ano", work?.year, { type: "number", min: -3000, max: 2200 })}
          {input("genres", "Gêneros", work?.genres.join(", "), { placeholder: "separe por vírgula" })}
          {input("original_title", "Título original", work?.original_title)}
          {kind === "livro" ? <>{input("pages", "Páginas", work?.pages, { type: "number", min: 1 })}{input("publisher", "Editora", work?.publisher)}{input("isbn13", "ISBN-13", work?.isbn13)}</>
            : <>{input("runtime_min", kind === "filme" ? "Duração em minutos" : "Minutos por episódio", work?.runtime_min, { type: "number", min: 1 })}{input("cast", "Elenco", work?.cast_members.join(", "))}</>}
          {kind === "serie" && <>{input("seasons_count", "Temporadas", work?.seasons_count, { type: "number", min: 0 })}{input("episodes_count", "Episódios", work?.episodes_count, { type: "number", min: 0 })}</>}
          {input("cover_url", "Endereço da capa", work?.cover_url, { type: "url", pattern: "https://.*", placeholder: "https://…", title: "O endereço precisa começar com https://" })}
          <label className="field full">Sinopse<textarea name="synopsis" rows={3} defaultValue={work?.synopsis ?? ""} /></label>
        </div>
        <footer className="sheet-foot"><button className="btn" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button></footer>
      </form>
    </Sheet>
  );
}

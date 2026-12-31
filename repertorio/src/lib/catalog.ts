import { FunctionsHttpError } from "@supabase/supabase-js";
import type { Kind, Season, Work } from "../domain/types";
import { AppError, supabase } from "./supabase";

export interface Hit {
  provider: string; id: string; kind: Kind; title: string; original_title?: string; year?: number; cover_url?: string; synopsis?: string;
  authors?: string[]; publisher?: string; pages?: number; language?: string; isbn13?: string;
}
export interface Detail { work: Partial<Work> & { title: string; kind: Kind }; ids: Record<string, string>; seasons: Season[] }

async function call<T>(body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke("catalogo", { body });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const j = await (error.context as Response).json().catch(() => null);
    // só os nossos códigos são minúsculos; o resto é erro da plataforma (ex.: função não publicada)
    if (/^[a-z_]+$/.test(j?.code ?? "")) throw new AppError(j.message, j.code);
  }
  throw new AppError("Não consegui falar com a função “catalogo”. Se ela ainda não foi publicada no Supabase, siga o passo 3 do guia; se já foi, confira a conexão.", "sem_funcao");
}

export const searchCatalog = (kind: Kind, query: string) => call<{ results: Hit[]; notice?: string }>({ action: "search", kind, query });
export const catalogDetail = (h: Hit) => call<Detail>({ action: "detail", provider: h.provider, id: h.id });
export const importWork = async (h: Hit) => (await call<{ work_id: string }>({ action: "import", provider: h.provider, id: h.id })).work_id;
export const refreshWork = (work_id: string) => call<{ work_id: string }>({ action: "refresh", work_id });

import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

export const configured = Boolean(url && key);
export const supabase = createClient(url || "https://nao-configurado.invalid", key || "nao-configurado", { auth: { flowType: "pkce" } });

export class AppError extends Error { constructor(message: string, public code?: string) { super(message); } }

/** Erros do banco em português; o que não é conhecido aparece como veio, para poder ser investigado. */
export function check<T>(r: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (!r.error) return r.data as NonNullable<T>;
  const { code, message } = r.error;
  if (code === "23503") throw new AppError("Esta obra tem histórico no diário ou está em uso. Apague os registros dela antes.", code);
  if (code === "23505") throw new AppError("Isso já existe.", code);
  if (code === "PGRST205" || code === "42P01") throw new AppError("O banco ainda não foi preparado: falta rodar o arquivo SQL do guia (passo 2).", code);
  if (/fetch/i.test(message)) throw new AppError("Sem conexão com o banco. Confira a internet e tente de novo.", code);
  throw new AppError(message, code);
}

import { useState } from "react";
import { supabase } from "../lib/supabase";

type Mode = "entrar" | "criar" | "esqueci" | "nova";
const ERRORS: [RegExp, string][] = [
  [/invalid login/i, "E-mail ou senha não conferem."], [/already registered/i, "Já existe uma conta com este e-mail."], [/not confirmed/i, "Confirme seu e-mail pelo link que enviamos."],
  [/password should|weak/i, "Use uma senha com pelo menos 8 caracteres, misturando letras e números."], [/signups? not allowed|disabled/i, "A criação de contas está fechada neste Repertório."],
  [/rate limit|security purposes/i, "Muitas tentativas seguidas. Espere um minuto."], [/fetch/i, "Sem conexão com o servidor. Confira a internet."], [/different from the old/i, "A nova senha precisa ser diferente da atual."],
];
const translate = (m: string) => ERRORS.find(([r]) => r.test(m))?.[1] ?? m;

export function Entrar({ recovery, onDone }: { recovery?: boolean; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(recovery ? "nova" : "entrar");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState(false);
  const title = { entrar: "Entre no seu repertório", criar: "Comece seu repertório", esqueci: "Recuperar acesso", nova: "Escolha uma nova senha" }[mode];
  const back = location.origin + location.pathname;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget), email = String(d.get("email") ?? "").trim(), password = String(d.get("password") ?? "");
    setBusy(true); setMsg(undefined);
    const r = mode === "entrar" ? await supabase.auth.signInWithPassword({ email, password })
      : mode === "criar" ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: back, data: { display_name: String(d.get("name") ?? "").trim() } } })
      : mode === "esqueci" ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: back })
      : await supabase.auth.updateUser({ password });
    setBusy(false);
    if (r.error) return setMsg({ text: translate(r.error.message), bad: true });
    if (mode === "nova") return onDone?.();
    if (mode === "esqueci") setMsg({ text: "Se existir uma conta com este e-mail, o link chega em instantes. Abra neste mesmo navegador." });
    if (mode === "criar" && "session" in r.data && !r.data.session) setMsg({ text: "Enviamos um link de confirmação. Abra neste mesmo navegador." });
  }

  return (
    <main className="gate">
      <div className="gate-art" aria-hidden="true">
        <p className="brand">Repertório</p>
        <div className="gate-shelf">{[["filme", 46, 70], ["livro", 58, 88], ["filme", 34, 60], ["serie", 64, 96], ["livro", 40, 76], ["filme", 52, 84], ["livro", 30, 66], ["serie", 48, 80]].map(([k, w, h], i) => <i key={i} className={`k-${k}`} style={{ width: Number(w), height: `${h}%` }} />)}</div>
      </div>
      <form className="gate-form" onSubmit={submit}>
        <h1>{title}</h1>
        {mode === "criar" && <label className="field">Seu nome<input name="name" autoComplete="given-name" maxLength={80} /></label>}
        {mode !== "nova" && <label className="field">E-mail<input name="email" type="email" required autoComplete="email" /></label>}
        {mode !== "esqueci" && <label className="field">{mode === "nova" ? "Nova senha" : "Senha"}<input name="password" type="password" required minLength={mode === "entrar" ? undefined : 8} autoComplete={mode === "entrar" ? "current-password" : "new-password"} /></label>}
        {msg && <p role="status" className={msg.bad ? "note bad" : "note"}>{msg.text}</p>}
        <button className="btn" disabled={busy}>{busy ? "Um instante…" : { entrar: "Entrar", criar: "Criar conta", esqueci: "Enviar link", nova: "Salvar senha" }[mode]}</button>
        {mode !== "nova" && <p className="gate-links">
          {mode !== "entrar" && <button type="button" className="link" onClick={() => setMode("entrar")}>Já tenho conta</button>}
          {mode === "entrar" && <><button type="button" className="link" onClick={() => setMode("criar")}>Criar conta</button><button type="button" className="link" onClick={() => setMode("esqueci")}>Esqueci a senha</button></>}
        </p>}
      </form>
    </main>
  );
}

export const FaltaConfigurar = () => (
  <main className="gate"><div className="gate-art" aria-hidden="true"><p className="brand">Repertório</p></div>
    <div className="gate-form"><h1>Falta ligar o banco</h1>
      <p>O app foi publicado sem os dois endereços do Supabase, então não há onde guardar nada. Preencha estas variáveis de ambiente e publique de novo:</p>
      <ul><li><code>VITE_SUPABASE_URL</code></li><li><code>VITE_SUPABASE_KEY</code></li></ul>
      <p>O passo a passo está no arquivo <code>repertorio/GUIA.md</code>.</p></div>
  </main>
);

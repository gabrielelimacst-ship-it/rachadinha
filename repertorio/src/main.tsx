import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, NavLink, Route, Routes, useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import "@fontsource-variable/sofia-sans";
import "@fontsource-variable/sofia-sans-extra-condensed";
import "./app.css";
import { Icon, type IconName } from "./components/ui";
import { LibraryContext, ToastContext, useLoadLibrary } from "./lib/data";
import { configured, supabase } from "./lib/supabase";
import { Biblioteca } from "./pages/Biblioteca";
import { Buscar } from "./pages/Buscar";
import { Diario } from "./pages/Diario";
import { Entrar, FaltaConfigurar } from "./pages/Entrar";
import { Inicio } from "./pages/Inicio";
import { Lista, Listas } from "./pages/Listas";
import { Metas } from "./pages/Metas";
import { Numeros } from "./pages/Numeros";
import { Obra } from "./pages/Obra";
import { Perfil } from "./pages/Perfil";

// "m" = aparece na barra do celular; os demais ficam no topo
const NAV: [string, string, IconName, string][] = [
  ["/", "Início", "inicio", "m"], ["/biblioteca", "Biblioteca", "biblioteca", "m"], ["/buscar", "Buscar", "busca", "m"], ["/diario", "Diário", "diario", "m"], ["/listas", "Listas", "listas", "m"],
  ["/numeros", "Números", "numeros", ""], ["/metas", "Metas", "metas", ""], ["/perfil", "Perfil", "perfil", ""],
];

function Shell() {
  const { data, error, refetch, isFetching } = useLoadLibrary(), { pathname } = useLocation();
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  if (error && !data) return <main className="page"><h1 className="page-title">Não consegui abrir sua biblioteca</h1><p className="note bad">{error.message}</p><p><button className="btn" disabled={isFetching} onClick={() => refetch()}>Tentar de novo</button> <button className="link" onClick={() => supabase.auth.signOut()}>Sair</button></p></main>;
  return (
    <>
      <nav className="nav" aria-label="Principal"><NavLink to="/" className="brand">Repertório</NavLink>
        {NAV.map(([to, label, icon, m]) => <NavLink key={to} to={to} end={to === "/"} className={m ? "nav-m" : "nav-top"}><Icon n={icon} /><span>{label}</span></NavLink>)}</nav>
      <main>{data ? <LibraryContext value={data}><Routes>
        <Route path="/" element={<Inicio />} /><Route path="/biblioteca" element={<Biblioteca />} /><Route path="/buscar" element={<Buscar />} /><Route path="/obra/:id" element={<Obra />} />
        <Route path="/diario" element={<Diario />} /><Route path="/listas" element={<Listas />} /><Route path="/listas/:id" element={<Lista />} /><Route path="/numeros" element={<Numeros />} />
        <Route path="/metas" element={<Metas />} /><Route path="/perfil" element={<Perfil />} /><Route path="*" element={<Inicio />} />
      </Routes></LibraryContext> : <p className="page muted" role="status">Abrindo sua biblioteca…</p>}</main>
    </>
  );
}

function App() {
  const [session, setSession] = useState<Session | null>(), [recovery, setRecovery] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad?: boolean }>(), timer = useRef<number>(undefined), client = useQueryClient();
  const show = useCallback((text: string, bad?: boolean) => { clearTimeout(timer.current); setToast({ text, bad }); timer.current = window.setTimeout(() => setToast(undefined), bad ? 8000 : 3500); }, []);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") client.clear(); // outra pessoa pode entrar neste aparelho
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);
  return (
    <ToastContext value={show}>
      {session === undefined ? null : recovery ? <Entrar recovery onDone={() => setRecovery(false)} /> : session ? <HashRouter key={session.user.id}><Shell /></HashRouter> : <Entrar />}
      <div className="toasts" popover="manual" ref={(el) => { if (el) { if (el.matches(":popover-open")) el.hidePopover(); if (toast) el.showPopover(); } }} role={toast?.bad ? "alert" : "status"}>{toast && <p className={toast.bad ? "toast bad" : "toast"}>{toast.text}</p>}</div>
    </ToastContext>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{configured ? <QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider> : <FaltaConfigurar />}</StrictMode>,
);

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base relativa: o app funciona em qualquer endereço (Vercel, GitHub Pages, subpasta)
export default defineConfig({ base: "./", plugins: [react()] });

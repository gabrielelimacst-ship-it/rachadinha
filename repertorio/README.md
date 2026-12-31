# Repertório

Diário, biblioteca e memória de filmes, séries e livros. "Repertório" é um nome provisório.

- **[GUIA.md](GUIA.md)**: colocar no ar, passo a passo.
- **[ARQUITETURA.md](ARQUITETURA.md)**: decisões, banco de dados, telas e fases.

## Desenvolver

```bash
npm install
cp .env.example .env.local   # preencha com os dados do Supabase
npm run dev                  # http://localhost:5173
npm test                     # regras de nota, metas, status e catálogo
npm run build                # confere os tipos e gera dist/
```

Para testar o banco sem tocar no de verdade (precisa de Docker): `npx supabase start` e depois
`psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/regras.sql`.

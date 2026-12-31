# Colocar o Repertório no ar

São cinco passos, e dá para parar entre um e outro: nada se perde.

> **Analogia:** o app é a sala de leitura, o Supabase é o acervo trancado nos fundos, e a função `catalogo` é a
> bibliotecária: só ela tem as chaves para consultar o TMDB e o Google Books, e só ela escreve nas fichas do catálogo.

## 1. Criar o projeto no Supabase

1. Em **supabase.com**, clique em **New project**. Nome: `repertorio`. Região: **South America (São Paulo)**.
2. Use um projeto **separado** do Rachadinha. São dados de naturezas diferentes, e um erro em um não alcança o outro.

## 2. Montar o banco

1. Menu **SQL Editor** → **New query**.
2. Abra [este arquivo no GitHub](https://github.com/gabrielelimacst-ship-it/rachadinha/blob/claude/nifty-fermi-iy47it/repertorio/supabase/migrations/20270101000000_base.sql) e clique no ícone de copiar (dois quadradinhos, no alto à direita do código).
3. Volte ao Supabase, cole e clique em **Run**. O que você colou deve ter centenas de linhas e começar com `-- Repertório · base do banco`.
   Se aparecer só o nome do arquivo, foi copiado o endereço e não o conteúdo.
4. Deve aparecer "Success". Rode uma vez só: na segunda, ele avisa que as tabelas já existem.

## 3. Publicar a função `catalogo`

1. Menu **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nome: `catalogo`, exatamente assim.
3. Apague o exemplo, abra [este outro arquivo](https://github.com/gabrielelimacst-ship-it/rachadinha/blob/claude/nifty-fermi-iy47it/repertorio/supabase/functions/catalogo/index.ts), copie do mesmo jeito, cole e publique.
4. Nos detalhes da função, **desligue** a opção **Verify JWT**. A própria função confere o login, de um jeito que funciona com as chaves antigas e as novas do Supabase.

### As chaves

Em **Edge Functions** → **Secrets**, adicione:

| Nome | Para quê | Onde conseguir |
|---|---|---|
| `TMDB_TOKEN` | Filmes e séries. **Sem ela, essa busca não funciona.** | Conta em themoviedb.org → **Settings** → **API**. Serve o "token de leitura" ou a "chave da API". |
| `GOOGLE_BOOKS_KEY` | Livros. Sem ela, a cota gratuita é dividida com outras pessoas e vive acabando; o app recorre à Open Library e avisa. | console.cloud.google.com → crie um projeto → ative **Books API** → **Credenciais** → **Chave de API**. |

A Open Library não pede chave. Nunca coloque essas chaves no app, no GitHub ou em uma conversa.

## 4. Publicar o app (Vercel, gratuito para uso pessoal)

1. Em **vercel.com**, entre com o GitHub e importe o repositório `rachadinha`.
2. Em **Root Directory**, escolha `repertorio`. O resto a Vercel reconhece sozinha.
3. Em **Environment Variables**, adicione (os valores estão em **Project Settings → API Keys** no Supabase):
   - `VITE_SUPABASE_URL`: o endereço do projeto
   - `VITE_SUPABASE_KEY`: a chave **publishable** (ou a antiga *anon*). **Nunca** a *secret* nem a *service_role*.
4. **Deploy**. Mudou uma variável depois? É preciso publicar de novo para ela valer.

## 5. Ligar as pontas

1. No Supabase, **Authentication → URL Configuration**: ponha o endereço da Vercel, com a barra no final, em *Site URL* e em *Redirect URLs*.
2. Abra o app, crie a sua conta e confirme o e-mail **no mesmo navegador**.
3. Volte em **Authentication → Sign In / Providers** e desligue **Allow new users to sign up**. Assim só você entra, até a fase social.
4. No celular, abra o endereço e use **Adicionar à tela de início**.

## Se algo não funcionar

| O app diz | O que falta |
|---|---|
| "Falta ligar o banco" | As variáveis do passo 4, ou publicar de novo depois de criá-las. |
| "O banco ainda não foi preparado" | O passo 2. |
| "Não consegui falar com a função" | O passo 3: o nome precisa ser `catalogo`. |
| "falta o segredo TMDB_TOKEN" | A chave do TMDB no passo 3. |

## Cópias de segurança

**Perfil → Baixar cópia** gera um arquivo com tudo, menos as fotos. O plano gratuito do Supabase não faz backup
automático e pausa projetos sem uso por alguns dias (é só reativar no painel), então vale baixar uma cópia de vez em quando.

## Antes de virar produto

O uso gratuito da API do TMDB é para fins não comerciais. Se o Repertório passar a ter receita, é preciso contratar a
licença comercial deles e adicionar o logotipo do TMDB aos créditos. O plano gratuito da Vercel também é só para uso não comercial.

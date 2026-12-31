# Arquitetura do Repertório

## A ideia que organiza tudo

**Obra ≠ experiência ≠ avaliação.** O filme é um. Cada vez que você o vê é outra. O que você achou em cada vez é uma terceira coisa.

```
works ──< user_works ──< experiences ──< ratings ──< rating_scores
obra      sua relação    cada vez que    cada nota    cada critério
(catálogo) (status, tag)  viu ou leu      que deu      e o peso da época
```

## Decisões

| Decisão | Motivo |
|---|---|
| React + Vite, sem servidor próprio | O Supabase já é o backend. Menos peças para manter e hospedagem gratuita. |
| Catálogo compartilhado, vida privada | Aftersun é uma linha só para todo mundo; status, notas e diário pertencem a cada pessoa. É o que permite comparar gostos depois. |
| Só a função `catalogo` escreve em obras importadas | Esconde as chaves e impede que alguém altere a ficha de um filme para todos. |
| Personalizações em colunas próprias (`custom_*`) | Atualizar do catálogo não tem como apagá-las. |
| Notas só podem ser inseridas | Reavaliar cria outra linha. A média é calculada no banco, e o peso é copiado: mudar um critério hoje não reescreve a nota de ontem. |
| ISBN diferente = outra obra | Edições não se misturam. O app avisa quando você já tem outra. |
| Listas e coleções na mesma tabela, separadas por `type` | Os campos são idênticos; muda a apresentação. É o único ponto em que o modelo difere do pedido de entidades separadas. |
| Estatísticas calculadas no aparelho | Instantâneo para uma biblioteca pessoal. Com muitos milhares de registros, migra para consultas no banco. |
| Temporada é um campo da experiência | Terminar uma temporada nunca conclui a série. |

### Regras de contagem

- Conta como terminada a experiência **concluída** da obra **inteira**, no ano da data de término. Sem data, entra só em "desde sempre".
- Meta, à escolha: cada obra uma vez no ano (padrão), repetidas também, ou só inéditas.
- A nota da obra é a da experiência avaliada mais recente. A nota geral manual, se existir, vale mais que a média.
- Um gênero só aparece em "De que você mais gosta" com três ou mais obras avaliadas.

## Segurança

Todas as tabelas têm RLS: cada conta lê e grava apenas o que é dela. `supabase/tests/regras.sql` testa isso com duas contas
e um visitante. Fotos ficam em um espaço privado, com links que expiram em uma hora.

## Dependências externas

| Fonte | Uso | Observação |
|---|---|---|
| TMDB | Filmes e séries | Exige chave, atribuição (já está no Perfil) e licença para uso comercial |
| Google Books | Livros | Chave recomendada por causa da cota |
| Open Library | Reserva quando o Google falha ou traz pouco | Sem chave |

## Telas

Início (a estante do ano) · Biblioteca · Buscar · Diário · Listas e coleções · Números · Metas · Perfil · página da obra.
O registro abre por cima de qualquer tela e só exige a obra.

## Fases

**1. MVP pessoal: construída.** Tudo da lista da fase 1, e mais registro e nota por temporada, filtros da biblioteca, exportação e fotos.

**2. Experiência avançada: planejada.** Episódios um a um (tabela `episodes` ligada a `seasons`), retrospectiva anual, análise de gostos
aprofundada, comparação entre períodos, horas de tela das temporadas avulsas, importação do Letterboxd e do Goodreads.

**3. Plataforma social: preparada, não construída.** Já existem contas isoladas, perfil com `handle`, `visibility` em perfis,
listas e experiências, e o histórico de atividades que alimentará o feed. Faltam seguidores, curtidas, comentários e as
regras de leitura pública. Hoje **nada é público**, mesmo que o campo diga o contrário.

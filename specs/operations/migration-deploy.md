# Migration no deploy

Hoje nada roda `db:migrate` no deploy. Se o código novo sobe antes da migration, consultas que citam a
coluna nova falham com 500 até alguém migrar. Opções, cada uma com custo:

- **Passo manual com `db:status`** (o que existe): sem automação, depende de lembrar.
- **`buildCommand` da Vercel rodando `db:migrate`**: migra produção a cada build, inclusive de
  preview se a variável `DATABASE_URL` for a de produção; exige separar o banco de preview.
- **Job de CI com `workflow_dispatch` e secret da produção**: migra sob demanda, com aprovação, e o
  secret passa a viver no GitHub.

Nenhuma foi ligada: migrar produção sozinho é decisão do dono.

O passo manual de hoje está no checklist de `specs/operations/release-order.md`.

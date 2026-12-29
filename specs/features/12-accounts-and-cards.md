---
tipo: feature
status: concluida
lado: back
---

# F12 — Contas e cartões (multi-carteira)

**Status:** Done (back + front). **Esforço:** alto. **Schema novo:** `accounts` +
`transactions.account_id`.

## Objetivo

O usuário cadastra de onde o dinheiro sai: conta corrente e cartões de crédito. Cada
transação pertence a uma conta, e a categoria continua sendo o "o quê" dentro dela. Exemplo:
"Cartão Inter" com Transporte, Alimentação e Lazer dentro.

Compra no cartão pesa no Saldo Livre **no período da fatura**, não no dia da compra.

## Decisões de produto (2026-10-16)

- Multi-carteira entra antes da validação de dois períodos, por decisão do produto.
- Compra no cartão conta no período em que a fatura **vence** (modelo Mobills/Organizze).
- Transações existentes migram para uma "Conta principal" criada por usuário. Toda transação
  passa a ter conta.
- O pagamento da fatura **não é despesa**: no cartão, o crédito "PAGAMENTO ON LINE" e, na conta
  corrente, o débito "PAGAMENTO FATURA" são marcados `bill_payment` e não são importados por
  padrão. As compras do cartão já representam esse dinheiro.

## Entidade `accounts`

| Campo      | Tipo      | Notas                                                    |
| ---------- | --------- | -------------------------------------------------------- |
| id         | uuid PK   |                                                          |
| userId     | uuid FK   | cascade delete                                           |
| name       | text      | não nulo; único por usuário entre ativas                 |
| type       | text enum | `checking` \| `credit_card`                              |
| closingDay | integer   | 1–31; obrigatório se `credit_card`, nulo se `checking`   |
| dueDay     | integer   | 1–31; obrigatório se `credit_card`, nulo se `checking`   |
| isDefault  | boolean   | exatamente uma por usuário; recebe lançamentos sem conta |
| isActive   | boolean   | soft-delete; conta com transações não é apagada          |
| createdAt  | timestamp |                                                          |
| updatedAt  | timestamp |                                                          |

`transactions.account_id uuid NOT NULL` → FK `accounts.id` (restrict).

## Regra da fatura (compra no cartão)

Dia da compra em São Paulo `d`, fechamento `c`, vencimento `v`:

1. Mês da fatura `M` = mês da compra se `d < c`; senão, mês seguinte.
2. Vencimento = dia `v` de `M` se `v > c`; senão, dia `v` de `M + 1`. Dia além do fim do mês
   usa o último dia (`spMidnightOf` já faz isso).
3. `transactions.periodId` = período financeiro que contém o **vencimento**. `transactions.date`
   continua sendo a data da compra (exibição e detecção de duplicatas).

Exemplo: fechamento 25, vencimento 5. Compra em 10/09 → fatura fecha 25/09 → vence 05/10 → entra
no período de outubro.

Mudar `closingDay`/`dueDay` de um cartão recalcula `periodId` das transações dele.

Para conta corrente nada muda: `periodId` = período da `date`.

## Efeitos no restante do sistema

- **Forecast/Saldo Livre:** sem mudança de fórmula. Como o `periodId` do cartão já aponta para o
  período da fatura, `findByPeriodId` traz as compras no período certo.
- **Orçamentos e insights:** seguem o `periodId`, então também passam a contar compras do cartão
  no período da fatura.
- **Recorrências, horas extras e lançamentos sem conta informada:** vão para a conta padrão.
- **Importação:** o usuário escolhe a conta antes de enviar o arquivo; as linhas entram nela.

## API

- `GET/POST /accounts`, `PUT/DELETE /accounts/:id` (delete = soft; recusa a conta padrão).
- `POST /transactions/create` e `PUT /transactions/:id`: `accountId` opcional (default: conta
  padrão).
- `GET /transactions/` e `/export`: filtro `accountId`.
- `POST /transactions/import`: `accountId` obrigatório.
- `Transaction` no contrato ganha `account: { id, name, type }`.

## Front

- Tela de contas e cartões (CRUD; cartão pede fechamento e vencimento).
- Formulário de transação: seletor de conta (default: conta padrão).
- `/transactions`: filtro por conta e coluna de conta. Filtrar por um cartão mostra as
  categorias "dentro" dele.
- Importar extrato: seletor de conta obrigatório.

## Migração (`0010`)

1. Cria `accounts`.
2. Para cada usuário: insere "Conta principal" (`checking`, `isDefault = true`).
3. Adiciona `transactions.account_id` nulo, preenche com a conta principal do dono, torna
   `NOT NULL` e cria a FK.
4. Novos usuários: a conta principal é criada sob demanda (`ensureDefault`) na primeira listagem de contas ou na primeira transação; o índice único parcial evita duplicar em requisições concorrentes.

Rollback: remover a FK e a coluna, depois a tabela. Nenhum dado de transação é alterado além
da coluna nova.

## Saldo inicial (conta corrente)

- `openingBalance` + `openingBalanceDate` (migration `0011`): saldo real da conta numa data, não
  futura. Cartão recusa (400). Valor sem data na primeira vez → 400 "Informe a data do saldo".
- `openingBalanceDate: null` no `PUT` remove o saldo (valor volta a 0).
- Entra no Saldo Livre como `components.carryOverBalance` (ver `01-cash-flow-forecast.md`).

## Recorrência no cartão

- `recurring_transactions.account_id` (migration `0013`), null = conta padrão. Create/update aceitam
  `accountId` (null volta para a padrão); vale para as próximas cobranças.
- Cada cobrança vira transação na conta da recorrência: no cartão, período da fatura.
- Forecast projeta a ocorrência no período de `billingDateFor(conta, data da cobrança)`; a parcela
  conta como consumida mesmo quando a fatura cai em outro período.
- Remover a conta move as recorrências dela para a conta padrão.

## Fatura paga ou pendente

- `card_bill_payments` (migration `0014`): uma linha por cartão e vencimento; ausente = pendente.
  `source` `manual` | `import`.
- `POST /accounts/:id/bill-payment {dueDate}` marca; `DELETE /accounts/:id/bill-payment/:dueDate`
  volta para pendente. A data vira o vencimento real mais próximo do cartão.
- `GET /overview/card-bills` traz `dueDate` (vencimento dentro do período), `closingDate` (fechamento
  dessa fatura; `null` sem vencimento) e `payment`.
- `GET /overview/card-bills/history` vai da fatura mais antiga com lançamento ou valor informado até
  a última com parcela prevista ou valor informado (12 para trás, 12 para frente). Com a fatura que
  recebe compras já paga, chega pelo menos à primeira sem pagamento.
- `installmentItems[].installments[]` traz o `amount` de cada parcela, em centavos: a série tolera
  alguns centavos de diferença entre elas.
- `installmentItems[].remaining` soma as parcelas em fatura sem pagamento, a partir da anterior ao
  primeiro vencimento do período atual, a mesma de onde `GET /overview/card-bills` procura a devida.
  A já vencida só conta enquanto o extrato da conta corrente não alcança o vencimento, a mesma regra
  de `GET /overview/card-bills` e do Saldo Livre.
- O histórico traz, por fatura, `categories` (compras menos estornos mais as
  parcelas previstas, na mesma regra de `GET /overview/card-bills`) e `projected` (parcelas
  previstas, já dentro de `total` e das categorias). Com valor informado maior que o conhecido,
  `categories` soma menos que `total`.
- Import: o front manda as linhas `bill_payment` do preview em `billPayments` (importadas ou não).
  Extrato do cartão (crédito) quita a fatura do próprio cartão; extrato da conta (débito) só marca
  com um cartão ativo ou com valor igual ao total de uma fatura. Sem certeza, não marca.
- Lembrete diário (`processCardBillReminders`): fatura com valor, não paga, vencendo em até 3 dias.
  Recorrência no cartão não gera lembrete próprio: o que vence é a fatura.

## Limite do cartão

- `accounts.credit_limit` (migration `0015`), centavos, só cartão (conta corrente recusa); `null` remove.
- `GET /overview/card-bills` traz `limit: { total, used, available }` por cartão com limite.
- `used` = faturas com vencimento hoje ou depois e não pagas, inclusive parcelas futuras. Fatura já
  vencida não conta: sem marcação, todo o histórico ocuparia o limite. Só despesas (estorno não abate).

## Saldo por conta e transferências

- `GET /accounts` traz `currentBalance` na conta corrente com saldo inicial: saldo + transações
  da conta desde a data dele + pontas de transferência. Sem saldo inicial = `null`.
- `transfers` (migration `0016`, módulo `transfer`): `from`/`to` só conta corrente, valor em centavos,
  data não futura. Não é transação: não entra em receita, despesa, orçamento, insights nem alerta.
  `GET/POST /transfers`, `DELETE /transfers/:id`.
- Forecast: pontas entram no `carryOverBalance` (antes do período) e no `realizedBalance` só quando
  uma ponta caiu antes do saldo inicial da conta (normalmente somam zero).
- Import: preview recebe `accountId`; linha de conta corrente com tipo oposto, mesmo valor e até
  1 dia de diferença de uma transação noutra conta corrente vira `status: transfer`
  com `transferOf`. Entrada ligada a uma recorrência não é candidata; saída ligada é. Confirmar com `transferOf` cria a transferência, apaga a transação da outra
  conta e guarda os dois `external_id` (reimportar qualquer extrato marca `imported`).
- Pagamento de fatura não é transferência: as compras do cartão já contaram.

## Caminho do dinheiro

- `GET /overview/money-flow?periodId=` (ausente = período atual) devolve o período somado, em
  centavos: `accounts`, `income`, `expenses`, `transfers` e `billPayments`. Período inexistente ou de
  outro usuário: 404.
- `income` e `expenses`: por conta e categoria, das contas que não são cartão, pelo `period_id` da
  transação. O gasto do cartão aparece como fatura paga.
- `transfers`: somadas por sentido, pela data em `[startDate, endDate)`.
- `billPayments`: uma linha por registro de `bill_payment_outflows`, no mesmo intervalo. Fatura marcada
  à mão não entra, porque não diz de qual conta saiu.
- O cartão é deduzido na leitura, entre ativos e removidos: aquele cuja fatura fechada mais próxima da
  data tem total igual ao valor (compras importadas ou valor informado; só parcelas previstas não
  contam). Dois candidatos, nenhum ou pagamento parcial: `cardId`, `cardName` e `dueDate` `null`. Quem
  só teve um cartão recebe o cartão sempre, e `dueDate` só com valor igual. Importar a fatura depois
  pode identificar o pagamento.
- `accounts`: só correntes e caixinhas com movimento no período, inclusive removidas (`isActive`).

## Fora do escopo (v1)

- Juros.
- Detectar a conta automaticamente pelo arquivo importado.

## Testes

- Unit: regra da fatura (antes/depois do fechamento, vencimento no mesmo mês ou no seguinte,
  fim de mês curto).
- Integração: CRUD de contas, conta padrão no sign-up, transação no cartão cai no período da
  fatura, forecast conta a compra no período da fatura, importação exige conta, pagamento de
  fatura na conta corrente vem marcado `bill_payment`.

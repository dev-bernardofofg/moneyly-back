---
tipo: feature
status: concluida
lado: back
---

# F10 — Converter Assinatura Detectada em Recorrente

**Tipo:** feature (write, 1 endpoint). **Status:** Done. **Esforço:** baixo. **Schema novo:** nenhum.
**Por quê:** F3 (`GET /transactions/subscriptions`) detecta candidatos mas não tem ação — o usuário vê "Netflix R$ 55/mês" e precisa recriar a recorrente na mão. Este endpoint fecha o loop: 1 clique no front converte o candidato.

## Endpoint

`POST /recurring-transactions/from-subscription` — router `recurring-transaction.router.ts` (auth bearer).

### Body (`fromSubscriptionSchema`, recurring-transaction.schema.ts)

```
{
  title: string (1..100),
  amount: string|number → positive,        // averageAmount do candidato
  categoryId: uuid,
  cadence: "weekly" | "monthly" | "yearly",  // nomes do F3, mapeiam 1:1 p/ frequency
  nextEstimatedDate: string ISO datetime,    // do candidato
  description?: string (≤500)
}
```

### Response

`201` envelope `wrapSuccess(RecurringTransactionSchema)` — a recorrente criada.
`409` se já existe recorrente **ativa** do usuário com mesmo título normalizado.

## Regras (service `convertSubscriptionToRecurringService`, subscription.service.ts)

1. **Anti-duplicata:** `normalizeTitle(input.title)` (helper do F3) vs títulos das recorrentes ativas do usuário → match → `HttpError 409 "Já existe uma transação recorrente ativa com este título."`
2. **Sem dupla contagem:** `createRecurringTransactionService` cria transação imediata quando `startDate ≤ hoje`. A última cobrança real JÁ está em `transactions` (foi ela que gerou a detecção). Logo: avançar `nextEstimatedDate` com `addCadence` (exportar do helper F3) até ficar **estritamente futura** → usar como `startDate`.
3. **Derivação:** `frequency = cadence`; `dayOfMonth = startDate.getDate()` (monthly); `dayOfWeek = startDate.getDay()` (weekly); yearly sem dia fixo.
4. `type` fixo `"expense"` (assinatura é despesa por definição do F3).
5. Delega criação a `createRecurringTransactionService` (reuso total — períodos futuros, nextExecution etc. já resolvidos lá). Categoria inexistente → FK 23503 → 400 pelo errorHandler global (mesmo comportamento do POST normal).

> Neste endpoint (`from-subscription`), transações antigas do grupo NÃO ganham `recurringTransactionId` retroativo — efeito colateral desejado: o candidato some da lista do F3 (a heurística exclui grupos já modelados só pelas futuras? não — exclui por transação; as antigas continuam sem vínculo, mas as novas executadas terão, e o front pode esconder candidatos cujo título bate com recorrente ativa). v2 se incomodar.

## Camadas

- Schema Zod: `fromSubscriptionSchema` em `recurring-transaction.schema.ts`.
- Service: `convertSubscriptionToRecurringService` em `subscription.service.ts`.
- Controller: `createRecurringFromSubscription` em `recurring-transaction.controller.ts` (asyncHandler).
- Router: `POST /from-subscription` ANTES das rotas `/:id`.
- OpenAPI: registrar em `src/openapi/paths.ts` (teste de regressão router↔openapi obriga) + `pnpm openapi:gen`.

## Testes

- Unit (mock repos/service): título duplicado ativo → 409; `nextEstimatedDate` passada → startDate avançada p/ futuro; monthly deriva `dayOfMonth`; weekly deriva `dayOfWeek`.
- Integração (`insights-features.test.ts` ou novo): cria candidato via transactions → POST from-subscription → 201 + recorrente listada; segundo POST → 409.

## Sugestões e cadastro em lote

`GET /recurring-transactions/suggestions` e `POST /recurring-transactions/from-suggestions`, no módulo `subscription`. `POST /recurring-transactions/from-subscription`, acima, continua igual.

### O que se repete

Os lançamentos são agrupados por tipo e chave de título (`statement_key` em `03-domain-model.md`). Constantes em `subscription/subscription.constants.ts`, regras em `subscription/helpers/`.

|                        | Repetições                                                    | Intervalo                                     | Valor                           | Valor sugerido        |
| ---------------------- | ------------------------------------------------------------- | --------------------------------------------- | ------------------------------- | --------------------- |
| Saída mensal           | 2 seguidas; com só 2, a chave não pode ter outros lançamentos | 25 a 35 dias                                  | até 15% acima do menor da faixa | o último              |
| Entrada mensal         | 3 seguidas, com a maior entrada de cada mês                   | 25 a 35 dias                                  | qualquer                        | o menor dos 3 últimos |
| Saída semanal ou anual | 3                                                             | a do detector F3 (`subscription-detector.ts`) | a do detector F3                | a média               |

- Entrada semanal ou anual não é sugerida.
- Na saída mensal, "outros lançamentos" conta todos os da chave e do tipo, inclusive os que não viram sugestão (parcela, valor baixo).
- Na entrada mensal, a última entrada é ignorada quando é do mês corrente, não passa da anterior e está fora do intervalo de um mês: o mês ainda não fechou.
- Sai uma sugestão por chave e tipo. A que veio vence a que não veio; no mesmo estado, a de maior valor.
- Conta, categoria, dia e `lastDate` são os do último lançamento usado. Conta desativada é trocada pela padrão.
- **Confiança:** a sugestão vem marcada (`isSuggested`), menos a que não veio.
- **Não veio:** a cobrança esperada (última + 1 período) está 7 dias ou mais atrás da cobertura da conta (`data_through`; sem ela, ou com a conta desativada, hoje). A sugestão vem com `isMissing` e desmarcada. Com duas faltas, some. Vale para todas as frequências.

### O que fica de fora

- Parcela de compra, IOF, movimento de caixinha ("Dinheiro guardado" e "Dinheiro resgatado") e rendimento da conta Nubank (`isYieldExternalId`).
- Lançamento abaixo de R$ 10,00.
- Título sem palavra só de letras: a chave fica vazia.
- Chave que já tem recorrência, ativa ou pausada, e chave de um lançamento já ligado a uma recorrência.

### Ordem do cadastro em lote

`subscription/use-cases/create-from-suggestions.use-case.ts`. O corpo está em `fromSuggestionsSchema`: de 1 a 50 itens, cada um com a própria `idempotencyKey`.

1. **Reenvio:** se todas as chaves de idempotência já existem, devolve as recorrências gravadas, na ordem dos itens.
2. **Conflito:** chave de título que já tem recorrência, ativa ou pausada, ou repetida no lote com o mesmo tipo, dá `409`.
3. **Validação:** contas do usuário e categorias dele ou globais. Global oculta vale: os lançamentos dele já a usam.
4. Cria os períodos futuros, antes da transação.
5. **Transação única:** grava as recorrências, com início em `lastDate` e `statementKey` igual à chave do item.
6. Na mesma transação, liga as saídas sem vínculo dos últimos 45 dias às recorrências criadas, pela regra de ligação de `05-feature-catalog.md`.

Resposta: `201` com as recorrências.

### Erros

- `400`: corpo inválido (inclusive `idempotencyKey` repetida no lote) ou conta que é caixinha.
- `404`: categoria que não é do usuário nem global, conta que não é do usuário, ou conta desativada.
- `409`: chave já cadastrada. Nada é gravado.
- Limite conhecido: o mesmo lote enviado ao mesmo tempo com chaves de idempotência diferentes pode gravar em dobro.

### Limites conhecidos

- **Nome diferente do extrato:** recorrente cadastrada à mão com outro nome ("Salario" x "Transferência Recebida - ACME LTDA") e sem lançamento ligado não entra nas chaves cadastradas. A mesma conta é sugerida de novo, marcada; a pessoa vê nome e valor antes de confirmar.
- **Título editado:** a chave sai do título atual do lançamento, e o original não é guardado. Linhas renomeadas e cruas do mesmo pagamento caem em grupos diferentes, e a `statement_key` de um título renomeado não casa com o extrato: o pagamento adiantado conta em dobro até o próximo extrato.
- **Marca ampla:** a chave é o nome do lugar, então assinatura e compra avulsa da mesma marca se confundem ("Uber One" e corrida viram `uber`; "iFood Clube" e pedido viram `ifood`). Uma compra a até 30% do valor e 7 dias da ocorrência é ligada como se fosse a assinatura.

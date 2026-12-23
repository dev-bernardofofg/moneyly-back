## Mudança

## Banco e release

- [ ] Sem migration
- [ ] Com migration. Tipo (ver `specs/operations/release-order.md`): aditiva / constraint nova / remoção / mudança de semântica
- [ ] Reexecutável, `.down.sql` se apaga ou converte dado
- [ ] `pnpm db:status` rodado no alvo; backup feito se destrutiva (`specs/operations/backup-restore.md`)
- [ ] Ordem de deploy (back, front, migration) descrita abaixo

## Verificação

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`

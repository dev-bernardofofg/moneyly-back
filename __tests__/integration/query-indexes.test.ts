import { sql } from 'drizzle-orm';
import { db } from '@infra/db';

const USER_ID = '00000000-0000-0000-0000-000000000001';
const PERIOD_ID = '00000000-0000-0000-0000-000000000002';

interface IPlanCase {
  title: string;
  query: string;
  index: string;
}

const CASES: IPlanCase[] = [
  {
    title: 'lists a user transactions newest first',
    query: `SELECT * FROM transactions WHERE user_id = '${USER_ID}' ORDER BY date DESC LIMIT 20`,
    index: 'transactions_user_date_idx',
  },
  {
    title: 'reads the transactions of a period',
    query: `SELECT * FROM transactions WHERE period_id = '${PERIOD_ID}'`,
    index: 'transactions_period_id_idx',
  },
  {
    title: 'lists the notifications of a user newest first',
    query: `SELECT * FROM notifications WHERE user_id = '${USER_ID}' ORDER BY created_at DESC LIMIT 20`,
    index: 'notifications_user_created_idx',
  },
  {
    title: 'counts the unread notifications of a user',
    query: `SELECT count(*) FROM notifications WHERE user_id = '${USER_ID}' AND NOT is_read`,
    index: 'notifications_user_unread_idx',
  },
  {
    title: 'finds the refresh tokens of a user',
    query: `SELECT * FROM refresh_tokens WHERE user_id = '${USER_ID}'`,
    index: 'refresh_tokens_user_id_idx',
  },
  {
    title: 'finds the recurring transactions the cron has to run',
    query: `SELECT * FROM recurring_transactions WHERE is_active AND next_execution <= now()`,
    index: 'recurring_transactions_active_next_execution_idx',
  },
  {
    title: 'scans notifications by period when a period is deleted',
    query: `SELECT 1 FROM notifications WHERE period_id = '${PERIOD_ID}'`,
    index: 'notifications_period_id_idx',
  },
];

describe('query indexes (OPS-07)', () => {
  it.each(CASES)('$title', async ({ query, index }) => {
    // Com a tabela quase vazia o planner prefere Seq Scan; desligá-lo mostra se o índice serve à consulta.
    // Sem enable_sort, outro índice de user_id empata no custo e ganha da ordenação por índice.
    const plan = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL enable_seqscan = off`);
      await tx.execute(sql`SET LOCAL enable_sort = off`);
      const rows = await tx.execute(sql.raw(`EXPLAIN ${query}`));
      return JSON.stringify(rows);
    });

    expect(plan).toContain(index);
  });
});

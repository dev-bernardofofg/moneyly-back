import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { generateOpenApiDocument } from '@core/openapi/generate';

const doc = generateOpenApiDocument();

// Routers de módulos migrados (src/modules/<x>/<x>.router.ts — ver specs/06)
const MODULE_ROUTER_PREFIX: Record<string, string> = {
  'notification/notification.router.ts': '/notifications',
  'overtime/company.router.ts': '/companies',
  'overtime/overtime.router.ts': '/overtime',
  'budget/budget.router.ts': '/budgets',
  'goal/goal.router.ts': '/goals',
  'category/category.router.ts': '/categories',
  'auth/auth.router.ts': '/auth',
  'user/user.router.ts': '/user',
  'recurring-transaction/recurring-transaction.router.ts': '/recurring-transactions',
  'transaction/transaction.router.ts': '/transactions',
  'overview/overview.router.ts': '/overview',
  'account-management/account-management.router.ts': '/accounts',
  'transfer/transfer.router.ts': '/transfers',
  // Montado na raiz: os paths já vêm completos.
  'subscription/subscription.router.ts': '',
};

// Declarados fora de src/modules (routes.ts e o cron autenticado por CRON_SECRET).
const ROUTES_OUTSIDE_MODULES: Record<string, true> = {
  'get /health': true,
};

const MODULES_DIR = join(__dirname, '../../../src/modules');

function toOpenApiPath(prefix: string, sub: string): string {
  const joined = sub === '/' ? `${prefix}/` : `${prefix}${sub}`;
  return joined.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

// Varre os routers e extrai (method, path) reais declarados no Express
function scanRouters(): Array<{ method: string; path: string; file: string }> {
  const out: Array<{ method: string; path: string; file: string }> = [];
  const re = /\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g;

  const scanFile = (filePath: string, prefix: string, label: string) => {
    const src = readFileSync(filePath, 'utf-8');
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      const method = m[1];
      const sub = m[2];
      if (!method || !sub) continue;
      out.push({
        method: method.toLowerCase(),
        path: toOpenApiPath(prefix, sub),
        file: label,
      });
    }
  };

  for (const [rel, prefix] of Object.entries(MODULE_ROUTER_PREFIX)) {
    scanFile(join(MODULES_DIR, rel), prefix, `modules/${rel}`);
  }
  return out;
}

describe('openapi generator', () => {
  it('generates a valid OpenAPI 3.0 document', () => {
    expect(doc.openapi).toBe('3.0.0');
    expect(Object.keys(doc.paths ?? {}).length).toBeGreaterThan(30);
  });

  it('exposes endpoints that were missing in the stale openapi.json (R2/R4/R5)', () => {
    expect(doc.paths?.['/transactions/export']?.get).toBeDefined();
    expect(doc.paths?.['/overview/insights']?.get).toBeDefined();
    expect(doc.paths?.['/transactions/summary-by-month']?.get).toBeDefined();
  });

  it('public routes require no auth; private routes require bearer', () => {
    expect(doc.paths?.['/auth/sign-up']?.post?.security).toEqual([]);
    expect(doc.paths?.['/overview/insights']?.get?.security).toEqual([{ bearerAuth: [] }]);
    expect(doc.components?.securitySchemes?.bearerAuth).toBeDefined();
  });

  it('components.schemas populated with named entities (I1 part-2)', () => {
    const schemas = doc.components?.schemas ?? {};
    expect(Object.keys(schemas).length).toBeGreaterThanOrEqual(15);
    for (const name of [
      'Transaction',
      'User',
      'Goal',
      'Budget',
      'RecurringTransaction',
      'FinancialInsights',
      'DashboardOverview',
    ]) {
      expect(schemas[name]).toBeDefined();
    }
  });

  it('data references $ref (no longer generic {})', () => {
    const d = doc as unknown as Record<string, any>;
    const dataSchema =
      d.paths['/overview/insights'].get.responses['200'].content['application/json'].schema
        .properties.data;
    expect(dataSchema.$ref).toBe('#/components/schemas/FinancialInsights');
  });

  it('query page/limit typed as integer in the contract', () => {
    const d = doc as unknown as Record<string, any>;
    const params = d.paths['/transactions/'].get.parameters ?? [];
    const page = params.find((p: { name: string }) => p.name === 'page');
    expect(page?.schema?.type).toBe('integer');
  });

  it.each([
    ['RecentTransactionItem', 'amount'],
    ['DashboardStats', 'balance'],
    ['DashboardStats', 'remainingBudget'],
    ['MonthlySummaryItem', 'expense'],
    ['OvertimeSummary', 'totalAmount'],
    ['SubscriptionCandidate', 'averageAmount'],
  ])('declares %s.%s as an integer amount in cents', (schema, field) => {
    const d = doc as unknown as Record<string, any>;

    expect(d.components.schemas[schema].properties[field].type).toBe('integer');
  });

  it('does not emit allOf:[{$ref},{nullable}] (canonical nullable+allOf)', () => {
    const d = doc as unknown as Record<string, unknown>;
    let bad = 0;
    const walk = (o: unknown): void => {
      if (Array.isArray(o)) return o.forEach(walk);
      if (o && typeof o === 'object') {
        const obj = o as Record<string, unknown>;
        const allOf = obj.allOf as Array<Record<string, unknown>> | undefined;
        if (
          Array.isArray(allOf) &&
          allOf.some((m) => m && m.nullable === true && Object.keys(m).length === 1) &&
          allOf.some((m) => m && typeof m.$ref === 'string')
        ) {
          bad++;
        }
        Object.values(obj).forEach(walk);
      }
    };
    walk(d);
    expect(bad).toBe(0);
  });

  it('router↔openapi regression: every router-declared endpoint is in the doc', () => {
    const missing = scanRouters().filter(
      (r) => !(doc.paths as Record<string, Record<string, unknown>>)?.[r.path]?.[r.method]
    );
    expect(missing).toEqual([]);
  });

  it('router↔openapi regression: every router file under modules is scanned', () => {
    const routers = readdirSync(MODULES_DIR, { recursive: true, encoding: 'utf-8' })
      .map((file) => file.replace(/\\/g, '/'))
      .filter((file) => file.endsWith('.router.ts'));

    expect(routers.filter((file) => !(file in MODULE_ROUTER_PREFIX))).toEqual([]);
  });

  it('router↔openapi regression: every documented endpoint has a router', () => {
    const declared = new Set(scanRouters().map((r) => `${r.method} ${r.path}`));
    const orphans: string[] = [];
    for (const [path, item] of Object.entries(doc.paths ?? {})) {
      for (const method of Object.keys(item)) {
        const key = `${method} ${path}`;
        if (!declared.has(key) && !(key in ROUTES_OUTSIDE_MODULES)) orphans.push(key);
      }
    }
    expect(orphans).toEqual([]);
  });
});

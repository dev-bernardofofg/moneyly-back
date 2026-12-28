import { generateOpenApiDocument } from '@core/openapi/generate';

type Operation = { responses: Record<string, { content?: Record<string, { schema: unknown }> }> };

const doc = generateOpenApiDocument();
const paths = doc.paths as unknown as Record<string, Record<string, Operation>>;

const operations = Object.entries(paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, operation]) => ({
    label: `${method.toUpperCase()} ${path}`,
    operation,
  }))
);

const statusesOf = (path: string, method: string) =>
  Object.keys(paths[path]?.[method]?.responses || {});

describe('OpenAPI error responses', () => {
  it.each([['429'], ['500']])('declares %s on every operation', (status) => {
    const missing = operations
      .filter(({ operation }) => !operation.responses[status])
      .map(({ label }) => label);

    expect(missing).toEqual([]);
  });

  it('describes 429 and 500 with the error envelope', () => {
    const errorSchema =
      paths['/auth/sign-in']?.post?.responses['400']?.content?.['application/json']?.schema;

    expect(
      paths['/auth/sign-in']?.post?.responses['429']?.content?.['application/json']?.schema
    ).toEqual(errorSchema);
    expect(
      paths['/auth/sign-in']?.post?.responses['500']?.content?.['application/json']?.schema
    ).toEqual(errorSchema);
  });

  it.each([
    ['/auth/sign-up', 'post', ['403', '409']],
    ['/auth/sign-in', 'post', ['401']],
    ['/auth/refresh', 'post', ['401']],
    ['/auth/google', 'post', ['401', '403']],
    ['/user/financial-periods/start', 'post', ['409']],
    ['/accounts/', 'post', ['409']],
    ['/accounts/{id}', 'put', ['409']],
    ['/budgets/', 'post', ['409']],
    ['/recurring-transactions/{id}', 'put', ['409']],
    ['/recurring-transactions/from-subscription', 'post', ['409']],
    ['/user/financial-periods/close', 'post', ['409']],
    ['/user/financial-periods/open', 'patch', ['409']],
    ['/user/financial-periods/reopen', 'post', ['409']],
    ['/overview/insights/places', 'get', ['404']],
  ])('declares the business errors of %s %s', (path, method, expected) => {
    expect(statusesOf(path, method)).toEqual(expect.arrayContaining(expected));
  });
});

import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { z } from './registry';

export interface RouteOpts {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
  tag: string;
  summary: string;
  auth?: boolean; // default true
  body?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  params?: z.AnyZodObject;
  ok?: RouteOkResponse;
  csv?: boolean;
}

export interface RouteOkResponse {
  status: 200 | 201;
  schema: z.ZodTypeAny;
}

export type RouteRequest = NonNullable<RouteConfig['request']>;

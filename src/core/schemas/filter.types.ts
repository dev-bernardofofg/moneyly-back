import { z } from 'zod';
import { baseFilterSchema } from './filter.schema';

export type BaseFilters = z.infer<typeof baseFilterSchema>;

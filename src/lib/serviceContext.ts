import { format } from 'date-fns';

import type { ISODate } from '@/types/domain';
import type { SqlDb } from '@/lib/db/sql';

/** Everything a service needs from the outside world, injectable for tests. */
export interface ServiceContext {
  db: SqlDb;
  now: () => Date;
  newId: () => string;
}

/** Local calendar date (the user's "today"), not UTC. */
export function today(ctx: Pick<ServiceContext, 'now'>): ISODate {
  return format(ctx.now(), 'yyyy-MM-dd') as ISODate;
}

export function timestamp(ctx: Pick<ServiceContext, 'now'>): string {
  return ctx.now().toISOString();
}

export type ServiceErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'LOAN_NOT_ACTIVE'
  | 'UNKNOWN_INSTALLMENT'
  | 'OVERPAYMENT'
  | 'DUPLICATE_REFERENCE'
  | 'POSSIBLE_DUPLICATE'
  | 'FUTURE_DATE'
  | 'HAS_HISTORY'
  | 'CYCLE_NOT_OPEN'
  | 'CYCLE_NOT_LATEST'
  | 'CYCLE_NOT_EMPTY'
  | 'NOT_ENOUGH'
  | 'PLACE_IN_USE'
  | 'DUE_SETTLED'
  | 'TARGET_ARCHIVED'
  | 'NOT_LINKED';

export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    message: string,
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

/** Turn a zod error into a ServiceError with per-field messages. */
export function validationError(issues: readonly { path: readonly PropertyKey[]; message: string }[]): ServiceError {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || '_';
    fields[key] ??= issue.message;
  }
  return new ServiceError('VALIDATION', Object.values(fields)[0] ?? 'Invalid input', fields);
}

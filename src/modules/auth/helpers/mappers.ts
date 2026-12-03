import {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
} from '@modules/financial-period/financial-period.constants';
import type { AuthenticatedUser, UserResponse } from '../auth.types';

export const mapUserResponse = (user: AuthenticatedUser, includeGoogle = false): UserResponse => {
  let financialDayStart = DEFAULT_FINANCIAL_DAY_START;
  if (user.financialDayStart != null) financialDayStart = user.financialDayStart;
  let financialDayEnd = DEFAULT_FINANCIAL_DAY_END;
  if (user.financialDayEnd != null) financialDayEnd = user.financialDayEnd;

  const response: UserResponse = {
    id: user.id,
    name: user.name,
    email: user.email,
    financialDayStart,
    financialDayEnd,
    firstAccess: user.firstAccess,
    createdAt: user.createdAt,
  };
  if (includeGoogle) {
    response.googleId = user.googleId;
    response.avatar = user.avatar;
  }
  return response;
};

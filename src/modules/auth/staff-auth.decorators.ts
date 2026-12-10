import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { StaffRole } from '../../generated/prisma/enums';
import { ROLES_KEY, type StaffPrincipal, type StaffRequest } from './auth.types';
import { StaffAuthGuard } from './staff-auth.guard';

/**
 * Requires a signed-in staff member; with roles, only those roles.
 * Writes also need the X-CSRF-Token header.
 */
export function StaffOnly(...roles: StaffRole[]) {
  return applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    UseGuards(StaffAuthGuard),
    ApiCookieAuth('staff-session'),
    ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' }),
    ApiForbiddenResponse({ description: 'FORBIDDEN or CSRF_FAILED' }),
  );
}

/** The staff member attached by StaffAuthGuard. */
export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): StaffPrincipal => {
    const staff = ctx.switchToHttp().getRequest<StaffRequest>().staff;
    if (!staff) throw new Error('CurrentStaff used on a route without StaffOnly()');
    return staff;
  },
);

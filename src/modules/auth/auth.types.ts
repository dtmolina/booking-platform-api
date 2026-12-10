import type { Request } from 'express';
import type { StaffRole } from '../../generated/prisma/enums';

/** The signed-in staff member, attached to the request by StaffAuthGuard. */
export interface StaffPrincipal {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
}

export interface AccessClaims {
  sub: string;
  role: StaffRole;
}

export type StaffRequest = Request & { staff?: StaffPrincipal };

export const ROLES_KEY = 'staffRoles';

import { Prisma } from '../generated/prisma/client';

/** Name of the PostgreSQL constraint a write violated, if the error came from one. */
export function violatedConstraint(error: unknown): string | undefined {
  // Exclusion and check violations arrive as raw driver errors wrapped by Prisma.
  const text =
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError
      ? error.message
      : error instanceof Error
        ? error.message
        : '';
  const match = /constraint "?([a-z0-9_]+)"?/i.exec(text);
  return match?.[1];
}

/** True when the error is a unique violation involving the given column or field. */
export function isUniqueViolation(error: unknown, field: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const details = `${error.message} ${JSON.stringify(error.meta ?? {})}`;
  return details.includes(field);
}

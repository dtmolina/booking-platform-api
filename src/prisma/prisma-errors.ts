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

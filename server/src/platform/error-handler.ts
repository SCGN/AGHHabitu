import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from './errors';

interface ZodLikeIssue {
  path: (string | number)[];
  message: string;
}

/**
 * Detección estructural, no `instanceof`: cada app puede resolver su propia copia de `zod`
 * (p. ej. con `file:` o versiones distintas) y `instanceof ZodError` fallaría convirtiendo un 400 en un 500.
 */
function zodIssues(error: unknown): ZodLikeIssue[] | null {
  if (typeof error !== 'object' || error === null) return null;
  const candidate = error as { name?: unknown; issues?: unknown };
  return candidate.name === 'ZodError' && Array.isArray(candidate.issues) ? (candidate.issues as ZodLikeIssue[]) : null;
}

export const errorHandler = (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
  const issues = zodIssues(error);
  if (issues) {
    return reply.status(400).send({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Error de validación en la entrada de datos',
        statusCode: 400,
        details: issues.map((e) => ({ field: e.path.join('.'), message: e.message })),
      },
    });
  }

  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      success: false,
      error: { code: error.code, message: error.message, statusCode: error.statusCode },
    });
  }

  if (error.validation || (error.statusCode && error.statusCode < 500)) {
    return reply.status(error.statusCode || 400).send({
      success: false,
      error: { code: error.code || 'BAD_REQUEST', message: error.message, statusCode: error.statusCode || 400 },
    });
  }

  request.log.error(error);
  return reply.status(500).send({
    success: false,
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'Ocurrió un error inesperado en el servidor', statusCode: 500 },
  });
};

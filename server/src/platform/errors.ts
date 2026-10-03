export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code: string, statusCode: number) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Solicitud incorrecta', code = 'BAD_REQUEST') {
    super(message, code, 400);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'No autorizado', code = 'UNAUTHORIZED') {
    super(message, code, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Acceso prohibido', code = 'FORBIDDEN') {
    super(message, code, 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Recurso no encontrado', code = 'NOT_FOUND') {
    super(message, code, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflicto en el recurso', code = 'CONFLICT') {
    super(message, code, 409);
  }
}

export class InternalServerError extends AppError {
  constructor(message = 'Error interno del servidor', code = 'INTERNAL_SERVER_ERROR') {
    super(message, code, 500);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Servicio no disponible', code = 'SERVICE_UNAVAILABLE') {
    super(message, code, 503);
  }
}

export class BadGatewayError extends AppError {
  constructor(message = 'El servicio externo no ha respondido correctamente', code = 'BAD_GATEWAY') {
    super(message, code, 502);
  }
}

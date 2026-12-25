import { ptBR } from '../i18n/pt-BR';
import type { ErrorCode, ServiceError } from './transport';

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  NOT_FOUND: ptBR.errors.NOT_FOUND,
  OUTSIDE_ROOT: ptBR.errors.OUTSIDE_ROOT,
  CONFLICT: ptBR.errors.CONFLICT,
  REMOVED: ptBR.errors.REMOVED,
  READ_ONLY: ptBR.errors.READ_ONLY,
  ENCODING: ptBR.errors.ENCODING,
  BINARY: ptBR.errors.BINARY,
  INVALID_NAME: ptBR.errors.INVALID_NAME,
  INVALID_ARGS: ptBR.errors.INVALID_ARGS,
  TOO_LARGE: ptBR.errors.TOO_LARGE,
  PERMISSION: ptBR.errors.PERMISSION,
  IO: ptBR.errors.IO,
  CANCELLED: ptBR.errors.CANCELLED,
  PARTIAL: ptBR.errors.PARTIAL,
};

export function formatServiceError(error?: Partial<ServiceError> | null): string {
  if (!error) {
    return ptBR.errors.UNKNOWN;
  }
  if (error.message === ptBR.errors.FORBIDDEN || error.message === ptBR.errors.NETWORK) {
    return error.message;
  }
  if (error.code && error.code in ERROR_MESSAGES) {
    return ERROR_MESSAGES[error.code];
  }
  if (typeof error.message === 'string' && error.message.trim().length > 0) {
    return error.message;
  }
  return ptBR.errors.UNKNOWN;
}

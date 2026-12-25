import { describe, expect, it } from 'vitest';
import { formatServiceError } from '../errors';
import type { ErrorCode } from '../transport';

const ALL_CODES: ErrorCode[] = [
  'NOT_FOUND',
  'OUTSIDE_ROOT',
  'CONFLICT',
  'REMOVED',
  'READ_ONLY',
  'ENCODING',
  'BINARY',
  'INVALID_NAME',
  'INVALID_ARGS',
  'TOO_LARGE',
  'PERMISSION',
  'IO',
  'CANCELLED',
  'PARTIAL',
];

describe('formatServiceError', () => {
  it('mapeia todos os códigos de erro para mensagens pt-BR não vazias', () => {
    for (const code of ALL_CODES) {
      const msg = formatServiceError({ code, message: 'raw' });
      expect(msg.trim().length).toBeGreaterThan(5);
      expect(msg).not.toBe('raw');
    }
  });

  it('usa fallback amigável quando erro está ausente e preserva mensagens específicas de transporte', () => {
    expect(formatServiceError(null).length).toBeGreaterThan(5);
    expect(formatServiceError({ message: 'Erro específico' })).toBe('Erro específico');
    expect(
      formatServiceError({
        code: 'PERMISSION',
        message:
          'Sessão não autenticada ou origem rejeitada. Abra o app pela URL com token exibida pelo tomo-server.',
      }),
    ).toContain('tomo-server');
    expect(
      formatServiceError({
        code: 'IO',
        message: 'Não foi possível conectar ao servidor local (127.0.0.1).',
      }),
    ).toContain('127.0.0.1');
  });
});

import { describe, expect, it } from 'vitest';
import { ApiException } from '../src/api/client';
import { isSessionRejected } from '../src/api/sessionPolicy';

describe('conservation de la session', () => {
  it('efface la session quand le serveur la refuse', () => {
    expect(isSessionRejected(new ApiException('unauthorized', 401, 'Session révoquée'))).toBe(true);
  });

  it('la garde quand le réseau ou le serveur est en panne', () => {
    expect(isSessionRejected(new TypeError('Network request failed'))).toBe(false);
    expect(isSessionRejected(new ApiException('internal_error', 500, 'HTTP 500'))).toBe(false);
    // Un 401 hors contrat vient d'un intermédiaire, pas de l'API.
    expect(isSessionRejected(new ApiException('internal_error', 401, 'HTTP 401'))).toBe(false);
  });
});

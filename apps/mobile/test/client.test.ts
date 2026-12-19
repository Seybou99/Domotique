import { afterEach, describe, expect, it, vi } from 'vitest';
import { auth } from '@domotique/contract';
import { ApiException, createApiClient } from '../src/api/client';

const config = { baseUrl: 'http://api.test', getAccessToken: () => 'tok' };

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

afterEach(() => vi.unstubAllGlobals());

describe('client HTTP', () => {
  it('transforme une erreur du contrat en ApiException', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        respond(403, { error: { code: 'forbidden', message: 'non' } }),
      ),
    );
    const api = createApiClient(config);
    const error = await api.call(auth.me).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).code).toBe('forbidden');
    expect((error as ApiException).status).toBe(403);
  });

  it('refuse une réponse qui ne respecte pas le contrat', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respond(200, { n_importe: 'quoi' })));
    const api = createApiClient(config);
    const error = await api.call(auth.me).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).code).toBe('internal_error');
  });

  it('renouvelle le jeton sur 401 et rejoue une seule fois', async () => {
    const fetchMock = vi.fn(async () =>
      respond(401, { error: { code: 'unauthorized', message: 'expiré' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const onUnauthorized = vi.fn(async () => 'nouveau');
    const api = createApiClient({ ...config, onUnauthorized });
    await api.call(auth.me).catch(() => {});
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2); // jamais de boucle
  });

  it('abandonne une requête qui ne répond pas, au lieu de pendre', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      ),
    );
    const api = createApiClient({ ...config, timeoutMs: 20 });
    await expect(api.call(auth.me)).rejects.toThrow('aborted');
  });

  it('laisse remonter une panne réseau sans la déguiser', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Network request failed'))));
    const api = createApiClient(config);
    const error = await api.call(auth.me).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(ApiException);
  });
});

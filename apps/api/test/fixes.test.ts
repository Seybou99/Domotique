import { describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';
import { AutomationEngine, deriveCommandId } from '../src/automations/engine.js';
import { TuyaProvider } from '../src/integrations/tuya.provider.js';
import { createAccess } from '../src/access.js';
import { AppError } from '../src/http/errors.js';
import { registerHomeRoutes } from '../src/modules/homes.routes.js';
import { registerIntegrationRoutes } from '../src/modules/integrations.routes.js';
import type { Ctx } from '../src/context.js';

const HOME = '9b1d1f2a-1c3e-4a5b-8c7d-2e3f4a5b6c7d';
const OTHER_HOME = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const RUN = '44444444-4444-4444-8444-444444444444';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('scénarios', () => {
  it('donne une commande distincte à chaque action d’une exécution', async () => {
    const sendCommand = vi.fn().mockResolvedValue({});
    const engine = new AutomationEngine({} as never, { sendCommand } as never, {} as never, {} as never);
    const on = { type: 'on_off', value: true };
    const actions = [
      { kind: 'set', device_id: A, target: on },
      { kind: 'set', device_id: B, target: on },
      { kind: 'set', device_id: A, target: { type: 'on_off', value: false } },
    ];

    await engine.run({ id: 'auto', homeId: HOME, actions }, RUN);

    const ids = sendCommand.mock.calls.map((call) => call[1].command_id);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it('retrouve le même identifiant au rejeu', () => {
    expect(deriveCommandId(RUN, 0, A)).toBe(deriveCommandId(RUN, 0, A));
  });
});

describe('cloisonnement Tuya', () => {
  function provider(consoleHomeId: string) {
    const request = vi.fn(async (_method: string, path: string) => {
      if (path.includes('associated-users')) {
        return { devices: [{ id: 'console-1', name: 'Console', category: 'cz', status: [] }] };
      }
      if (path.startsWith('/v1.0/users/')) return [{ id: 'app-1', name: 'App', category: 'cz', status: [] }];
      return {};
    });
    return new TuyaProvider({ request } as never, consoleHomeId);
  }
  const ids = async (consoleHomeId: string, homeId: string, uids: string[]) =>
    (await provider(consoleHomeId).listDevices(null, { homeId, uids })).map((d) => d.externalId);

  it('ne montre rien à un foyer sans appareil ni désignation', async () => {
    expect(await ids('', HOME, [])).toEqual([]);
    expect(await ids(OTHER_HOME, HOME, [])).toEqual([]);
  });

  it('réserve les appareils de la console au foyer désigné', async () => {
    expect(await ids(HOME, HOME, [])).toEqual(['console-1']);
  });

  it('montre les appareils appairés par les membres', async () => {
    expect(await ids('', HOME, ['uid'])).toEqual(['app-1']);
  });
});

async function call(
  register: typeof registerHomeRoutes,
  prisma: object,
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  payload?: object,
) {
  const app = Fastify();
  register(app, {
    prisma,
    auth: { requireUser: () => A },
    access: createAccess(prisma as never),
  } as unknown as Ctx);
  const response = await app.inject({ method, url, payload });
  await app.close();
  return response;
}

describe('identifiant de compte Tuya', () => {
  const report = async (own: object | null, taken: object | null) => {
    const update = vi.fn().mockResolvedValue({});
    const prisma = {
      nativeSdkAccount: {
        findUnique: vi.fn().mockResolvedValue(own),
        findFirst: vi.fn().mockResolvedValue(taken),
        update,
      },
    };
    const response = await call(registerIntegrationRoutes, prisma, 'POST', '/v1/integrations/tuya/app-account', {
      remote_uid: 'nouveau',
    });
    return { status: response.statusCode, update };
  };

  it('enregistre un premier identifiant libre', async () => {
    const { status, update } = await report({ remoteUid: null }, null);
    expect(status).toBe(200);
    expect(update).toHaveBeenCalledOnce();
  });

  it.each([
    ['remplacer un identifiant enregistré', { remoteUid: 'ancien' }, null, 409],
    ['prendre celui d’un autre', { remoteUid: null }, { userId: B }, 409],
    ['déclarer sans compte technique', null, null, 404],
  ])('refuse de %s', async (_label, own, taken, expected) => {
    const { status, update } = await report(own, taken);
    expect(status).toBe(expected);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('invitations', () => {
  const url = `/v1/invitations/${HOME}/accept`;

  it('fait rejoindre le foyer à la personne invitée', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const home = { id: HOME, name: 'Maison', address: 'x', timezone: 'Europe/Paris', createdAt: new Date() };
    const prisma = {
      homeMember: { updateMany, findUnique: vi.fn().mockResolvedValue({ role: 'member', home }) },
    };

    const response = await call(registerHomeRoutes, prisma, 'POST', url);

    expect(response.statusCode).toBe(200);
    expect(response.json().home).toMatchObject({ id: HOME, my_role: 'member', address: null });
    expect(updateMany.mock.calls[0]![0].where).toEqual({ homeId: HOME, userId: A, joinedAt: null });
  });

  it('répond introuvable sans invitation en attente', async () => {
    const prisma = { homeMember: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) } };
    expect((await call(registerHomeRoutes, prisma, 'POST', url)).statusCode).toBe(404);
  });
});

describe('motif d’échec d’un scénario', () => {
  it('crée une alerte qui nomme l’appareil et la raison', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const create = vi.fn(async ({ data }) => ({ id: RUN, createdAt: new Date(), ...data }));
    const engine = new AutomationEngine(
      { device: { findMany: async () => [{ id: A, name: 'Plafonnier' }] }, alert: { create } } as never,
      { sendCommand: vi.fn().mockRejectedValue(new AppError('unit_offline', 'Appareil hors ligne')) } as never,
      {} as never,
      { publish: vi.fn() } as never,
    );

    const outcome = await engine.run(
      {
        id: 'auto',
        homeId: HOME,
        name: 'Bonne nuit',
        actions: [{ kind: 'set', device_id: A, target: { type: 'on_off', value: false } }],
      },
      RUN,
    );

    expect(outcome.status).toBe('failed');
    expect(create.mock.calls[0]![0].data).toMatchObject({
      title: 'Échec du scénario « Bonne nuit »',
      body: 'Plafonnier : Appareil hors ligne',
      severity: 'warning',
    });
  });
});

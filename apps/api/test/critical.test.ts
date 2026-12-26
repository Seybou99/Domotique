import { describe, expect, it, vi } from 'vitest';
import { AutomationScheduler } from '../src/automations/scheduler.js';
import { PairingService } from '../src/devices/pairing.js';
import { SimulatedConnector } from '../src/devices/simulated.js';
import { createAccess } from '../src/access.js';
import { createAuth } from '../src/http/auth.js';
import { loadEnv } from '../src/env.js';
import { buildServer } from '../src/server.js';
import { MemoryEventBus } from '../src/state/events.js';
import { MemoryStateStore } from '../src/state/store.js';
import { MemoryPairingStore, MemoryRateLimiter } from '../src/state/pairing.js';
import type { Ctx } from '../src/context.js';

const HOME = '9b1d1f2a-1c3e-4a5b-8c7d-2e3f4a5b6c7d';
const OWNER = '11111111-1111-4111-8111-111111111111';
const GUEST = '22222222-2222-4222-8222-222222222222';
const UNIT = '33333333-3333-4333-8333-333333333333';
const FOREIGN_DEVICE = '44444444-4444-4444-8444-444444444444';
const OWN_DEVICE = '55555555-5555-4555-8555-555555555555';

const env = loadEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://x/y',
  JWT_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
  TOKEN_ENCRYPTION_KEY: 'Cq5tqhCPTiA8CbTQFkK4TcMkNbXXKrLKp9y0FWGkYVE=',
} as unknown as NodeJS.ProcessEnv);
const auth = createAuth(env);

/** Serveur complet, base simulée : seules les tables utiles au test existent. */
async function server(prisma: object, events = new MemoryEventBus()) {
  return buildServer({
    env,
    auth,
    access: createAccess(prisma as never),
    events,
    state: new MemoryStateStore(),
    limiter: new MemoryRateLimiter(),
    prisma,
  } as unknown as Ctx);
}

const as = (userId: string) => ({ authorization: `Bearer ${auth.signAccess(userId)}` });
const membership = (role: string) => ({ role, joinedAt: new Date() });

describe('1. fuseau horaire invalide', () => {
  it('est refusé à la création et à la modification du foyer', async () => {
    const app = await server({ homeMember: { findUnique: async () => membership('owner') } });
    const created = await app.inject({
      method: 'POST',
      url: '/v1/homes',
      headers: as(OWNER),
      payload: { name: 'Maison', timezone: 'Mars/Olympus' },
    });
    const updated = await app.inject({
      method: 'PATCH',
      url: `/v1/homes/${HOME}`,
      headers: as(OWNER),
      payload: { timezone: 'Mars/Olympus' },
    });
    await app.close();
    expect(created.statusCode).toBe(422);
    expect(updated.statusCode).toBe(422);
  });

  it('n’empêche pas les scénarios des autres foyers de partir', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const scheduled = (id: string, timezone: string) => ({
      id,
      homeId: id,
      trigger: { kind: 'schedule', at: '12:00', weekdays: [] },
      actions: [],
      conditions: [],
      home: { timezone },
    });
    const create = vi.fn(async ({ data }) => ({ ...data }));
    const scheduler = new AutomationScheduler(
      {
        automation: { findMany: async () => [scheduled('casse', 'Mars/Olympus'), scheduled('sain', 'UTC')] },
        automationRun: {
          create,
          update: async () => ({
            id: 'run',
            automationId: 'sain',
            scheduledFor: new Date(),
            startedAt: new Date(),
            finishedAt: new Date(),
            status: 'success',
            failedDeviceIds: [],
          }),
        },
      } as never,
      { conditionsMet: async () => true, run: async () => ({ status: 'success', failedDeviceIds: [] }) } as never,
      new MemoryEventBus(),
    );

    const executed = await scheduler.tick(
      new Date('2026-07-01T12:00:10Z'),
      new Date('2026-07-01T11:59:50Z'),
    );

    expect(executed).toBe(1);
    expect(create.mock.calls[0]![0].data.automationId).toBe('sain');
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});

describe('2. ajout d’un appareil Zigbee', () => {
  it('enregistre l’appareil découvert et l’annonce à l’application', async () => {
    const create = vi.fn(async ({ data }) => ({ id: OWN_DEVICE, ...data }));
    const events = new MemoryEventBus();
    const received: any[] = [];
    events.subscribe(HOME, (event) => received.push(event.data));
    const store = new MemoryPairingStore();
    await store.open({ unitId: UNIT, homeId: HOME, expiresAt: '', discovered: [] }, 60);
    const connector = new SimulatedConnector();
    const service = new PairingService(
      { device: { findFirst: async () => null, create } } as never,
      { all: () => [connector] } as never,
      store,
      events,
    );
    const stop = service.start();

    await connector.startPairing(UNIT, 60);
    await vi.waitFor(() => expect(received.map((e) => e.type)).toContain('device_added'), {
      timeout: 4000,
    });
    stop();
    await connector.stopPairing(UNIT);

    const { data } = create.mock.calls[0]![0];
    expect(data).toMatchObject({ homeId: HOME, unitId: UNIT, protocol: 'zigbee', kind: 'plug' });
    expect(data.capabilities.create).toEqual([expect.objectContaining({ type: 'on_off', writable: true })]);
    expect(received.map((e) => e.type)).toEqual(['pairing_device_found', 'device_added']);
  });
});

describe('3. essais de mot de passe', () => {
  it('bloque la connexion après dix échecs sur un compte', async () => {
    const app = await server({ user: { findUnique: async () => null } });
    const login = (email: string) =>
      app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email, password: 'mauvais-mot-de-passe' } });

    const statuses: number[] = [];
    for (let i = 0; i < 10; i += 1) statuses.push((await login('cible@example.com')).statusCode);
    // La casse de l'adresse ne doit pas ouvrir un nouveau compteur.
    const blocked = await login('Cible@Example.com');
    const other = await login('autre@example.com');
    await app.close();

    expect(statuses).toEqual(Array(10).fill(401));
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.retry_after_s).toBeGreaterThan(0);
    expect(other.statusCode).toBe(401);
  }, 20_000);
});

describe('4. membre retiré', () => {
  it('coupe son canal temps réel', async () => {
    const { WebSocket } = await import('ws');
    const members = new Map([[OWNER, 'owner'], [GUEST, 'member']]);
    const find = async ({ where }: any) => {
      const role = members.get(where.homeId_userId.userId);
      return role ? membership(role) : null;
    };
    const events = new MemoryEventBus();
    const app = await server(
      {
        homeMember: {
          findUnique: find,
          delete: async ({ where }: any) => members.delete(where.homeId_userId.userId),
        },
      },
      events,
    );
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as { port: number };

    const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/realtime?access_token=${auth.signAccess(GUEST)}`);
    const messages: any[] = [];
    const closed = new Promise<number>((resolve) => ws.on('close', resolve));
    await new Promise<void>((resolve) => {
      ws.on('message', (raw: Buffer) => {
        const message = JSON.parse(raw.toString());
        messages.push(message);
        if (message.type === 'subscribed') resolve();
      });
      ws.on('open', () => ws.send(JSON.stringify({ type: 'subscribe', home_id: HOME, last_event_id: null })));
    });

    const removal = await app.inject({
      method: 'DELETE',
      url: `/v1/homes/${HOME}/members/${GUEST}`,
      headers: as(OWNER),
    });
    const code = await closed;
    await events.publish(HOME, { type: 'device_removed', device_id: OWN_DEVICE });
    await app.close();

    expect(removal.statusCode).toBe(200);
    expect(code).toBe(4003);
    expect(messages.filter((m) => m.kind === 'event').map((m) => m.data.type)).toEqual(['member_removed']);
  });
});

describe('5. condition de scénario', () => {
  it('refuse un appareil d’un autre foyer', async () => {
    const create = vi.fn();
    const app = await server({
      homeMember: { findUnique: async () => membership('owner') },
      device: {
        // Seul l'appareil du foyer est compté : l'autre appartient à un voisin.
        count: async ({ where }: any) => where.id.in.filter((id: string) => id === OWN_DEVICE).length,
      },
      automation: { create },
    });
    const on = { type: 'on_off', value: true };
    const response = await app.inject({
      method: 'POST',
      url: `/v1/homes/${HOME}/automations`,
      headers: as(OWNER),
      payload: {
        name: 'Test',
        icon: 'nuit',
        trigger: { kind: 'manual' },
        conditions: [{ kind: 'device_state', device_id: FOREIGN_DEVICE, equals: on }],
        actions: [{ kind: 'set', device_id: OWN_DEVICE, target: on }],
      },
    });
    await app.close();

    expect(response.statusCode).toBe(422);
    expect(create).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { Metrics } from '../src/ops/metrics.js';
import {
  Maintenance,
  expiredPartitions,
  monthStart,
  partitionName,
} from '../src/ops/maintenance.js';
import { SnapshottingStateStore } from '../src/state/snapshot.js';
import { MemoryStateStore } from '../src/state/store.js';
import { CallBudget } from '../src/integrations/budget.js';
import { MemoryEventBus } from '../src/state/events.js';
import { MemoryRateLimiter } from '../src/state/pairing.js';
import { tokenMatches } from '../src/server.js';

describe('métriques', () => {
  it('expose compteurs, histogrammes et jauges au format Prometheus', async () => {
    const m = new Metrics();
    m.inc('http_requests_total', { route: '/x', status: '2xx' });
    m.inc('http_requests_total', { route: '/x', status: '2xx' });
    m.observe('http_request_duration_seconds', { route: '/x' }, 0.03);
    m.addCollector(async () => [{ name: 'units', help: 'boîtiers', labels: { state: 'online' }, value: 4 }]);

    const out = await m.render();
    expect(out).toContain('http_requests_total{route="/x",status="2xx"} 2');
    expect(out).toContain('http_request_duration_seconds_bucket{route="/x",le="0.05"} 1');
    expect(out).toContain('http_request_duration_seconds_bucket{route="/x",le="0.01"} 0');
    expect(out).toContain('http_request_duration_seconds_count{route="/x"} 1');
    expect(out).toContain('units{state="online"} 4');
  });

  it('une collecte en échec ne casse pas les autres', async () => {
    const m = new Metrics();
    m.addCollector(async () => {
      throw new Error('base injoignable');
    });
    m.addCollector(async () => [{ name: 'ok', help: '', value: 1 }]);
    const out = await m.render();
    expect(out).toContain('base injoignable');
    expect(out).toContain('ok 1');
  });

  it('échappe les valeurs d’étiquette', async () => {
    const m = new Metrics();
    m.inc('c', { route: 'a"b\\c' });
    expect(await m.render()).toContain('route="a\\"b\\\\c"');
  });
});

describe('jeton des métriques', () => {
  it('accepte le bon jeton, refuse les autres', () => {
    expect(tokenMatches('Bearer secret', 'secret')).toBe(true);
    expect(tokenMatches('Bearer autre!', 'secret')).toBe(false);
    expect(tokenMatches(undefined, 'secret')).toBe(false);
  });
});

describe('budget d’appels', () => {
  it('rapporte consommé et restant, et notifie les refus', async () => {
    const denied = vi.fn();
    const budget = new CallBudget(
      new MemoryRateLimiter(),
      'tuya',
      { perAccount: 2, global: 3, windowS: 60 },
      denied,
    );
    await budget.reserve('a');
    await budget.reserve('a');
    expect(await budget.reserve('a')).not.toBeNull(); // 3e appel du compte : refusé
    expect(denied).toHaveBeenCalledWith('account');

    const usage = await budget.usage();
    expect(usage).toMatchObject({ used: 3, limit: 3, remaining: 0 });
  });
});

describe('partitions de l’historique', () => {
  it('nomme les partitions par mois', () => {
    expect(partitionName(new Date('2026-12-19T10:00:00Z'))).toBe('state_changes_2026_12');
    expect(monthStart(new Date('2026-12-19T10:00:00Z'), 2).toISOString()).toBe('2027-02-01T00:00:00.000Z');
  });

  it('ne supprime que les mois entièrement périmés', () => {
    const now = new Date('2026-12-19T00:00:00Z');
    // Limite à 90 jours : 20 septembre 2026.
    const names = [
      'state_changes_2026_07',
      'state_changes_2026_08', // fin le 1er sept : périmée
      'state_changes_2026_09', // finit le 1er oct, après la limite : conservée
      'state_changes_2026_12',
      'state_changes_default',
    ];
    expect(expiredPartitions(names, now, 90)).toEqual([
      'state_changes_2026_07',
      'state_changes_2026_08',
    ]);
  });

  it('ne touche jamais la partition par défaut', () => {
    expect(expiredPartitions(['state_changes_default'], new Date(), 1)).toEqual([]);
  });
});

describe('surveillance des boîtiers', () => {
  const NOW = new Date('2026-12-19T12:00:00Z');
  const unit = {
    id: 'u1',
    homeId: 'h1',
    name: 'Salon',
    lastHeartbeat: new Date('2026-12-19T11:30:00Z'), // 30 min de silence
    offlineAlertedAt: null as Date | null,
  };

  function setup(overrides: { won?: number; units?: object[]; alerted?: object[] } = {}) {
    const findMany = vi
      .fn()
      .mockResolvedValueOnce(overrides.units ?? [unit])
      .mockResolvedValueOnce(overrides.alerted ?? []);
    const updateMany = vi.fn().mockResolvedValue({ count: overrides.won ?? 1 });
    const create = vi.fn().mockResolvedValue({
      id: 'a1',
      homeId: 'h1',
      title: 't',
      body: null,
      createdAt: NOW,
    });
    const prisma = { deviceUnit: { findMany, updateMany }, alert: { create } } as unknown as PrismaClient;
    const events = new MemoryEventBus();
    const publish = vi.spyOn(events, 'publish');
    const maintenance = new Maintenance(prisma, events, { offlineAfterS: 600, retentionDays: 90 });
    return { maintenance, updateMany, create, publish };
  }

  it('déclare un boîtier silencieux hors ligne et avertit une fois', async () => {
    const { maintenance, updateMany, create, publish } = setup();
    await maintenance.checkHeartbeats(NOW);

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', offlineAlertedAt: null },
      data: { online: false, offlineAlertedAt: NOW },
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0].data).toMatchObject({ category: 'connectivity', severity: 'warning' });
    expect(create.mock.calls[0]![0].data.body).toContain('30 min');
    expect(publish.mock.calls.map((c) => c[1].type)).toEqual(['unit_availability_changed', 'alert_created']);
  });

  it('n’alerte pas si une autre instance a déjà basculé le boîtier', async () => {
    const { maintenance, create, publish } = setup({ won: 0 });
    await maintenance.checkHeartbeats(NOW);
    expect(create).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('signale le retour du signal', async () => {
    const alertedAt = new Date('2026-12-19T11:45:00Z');
    const { maintenance, updateMany, create } = setup({
      units: [],
      alerted: [{ ...unit, offlineAlertedAt: alertedAt, lastHeartbeat: new Date('2026-12-19T11:59:00Z') }],
    });
    await maintenance.checkHeartbeats(NOW);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', offlineAlertedAt: { not: null } },
      data: { online: true, offlineAlertedAt: null },
    });
    expect(create.mock.calls[0]![0].data).toMatchObject({ severity: 'info' });
  });

  it('reste muet tant que le signal n’est pas revenu', async () => {
    const alertedAt = new Date('2026-12-19T11:45:00Z');
    const { maintenance, create } = setup({
      units: [],
      alerted: [{ ...unit, offlineAlertedAt: alertedAt, lastHeartbeat: new Date('2026-12-19T11:30:00Z') }],
    });
    await maintenance.checkHeartbeats(NOW);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('instantané de l’état chaud', () => {
  const on = { type: 'on_off', value: true } as const;

  function setup() {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      capability: { updateMany },
      $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
    } as unknown as PrismaClient;
    return { store: new SnapshottingStateStore(new MemoryStateStore(), prisma), updateMany, prisma };
  }

  it('regroupe les écritures : une par capacité, la dernière valeur', async () => {
    const { store, updateMany } = setup();
    await store.set('d1', { type: 'on_off', value: false });
    await store.set('d1', on);
    await store.set('d1', { type: 'brightness', value: 40 });
    expect(updateMany).not.toHaveBeenCalled(); // rien n'est écrit en base à chaque relevé

    expect(await store.flush()).toBe(2);
    expect(updateMany).toHaveBeenCalledTimes(2);
    const onOff = updateMany.mock.calls.find((c) => c[0].where.type === 'on_off')![0];
    expect(onOff.data.snapshotValue).toEqual(on);
  });

  it('ne réécrit pas ce qui l’a déjà été', async () => {
    const { store, updateMany } = setup();
    await store.set('d1', on);
    await store.flush();
    await store.flush();
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it('remet en file après un échec, sans écraser une valeur plus récente', async () => {
    const { store, prisma } = setup();
    (prisma.$transaction as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('base coupée'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await store.set('d1', { type: 'on_off', value: false });
    expect(await store.flush()).toBe(0);
    expect(store.pending).toBe(1);

    expect(await store.flush()).toBe(1);
    expect(store.pending).toBe(0);
  });
});

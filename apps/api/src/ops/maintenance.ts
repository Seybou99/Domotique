import type { PrismaClient } from '@prisma/client';
import type { EventBus } from '../state/events.js';

/**
 * Tâches de fond d'exploitation : surveillance des boîtiers (CDC §9) et gestion
 * de l'historique des états (CDC §6.4).
 *
 * Comme le planificateur d'automatisations, ces tâches tournent sur **chaque**
 * instance, et leur correction ne repose pas sur un verrou mais sur des
 * opérations idempotentes ou conditionnelles : une seule instance « gagne » la
 * bascule d'un boîtier, `CREATE TABLE IF NOT EXISTS` et `DROP TABLE IF EXISTS`
 * supportent d'être rejoués.
 */

const TICK_MS = 60_000;
/** Le partitionnement et la purge n'ont pas besoin de tourner chaque minute. */
const HOUSEKEEPING_EVERY_MS = 3_600_000;
/** Nombre de mois de partitions créés à l'avance. */
const MONTHS_AHEAD = 2;

export type MaintenanceOptions = {
  /** Silence d'un boîtier, en secondes, au-delà duquel on le déclare hors ligne. */
  offlineAfterS: number;
  /** Durée de conservation de l'historique des états, en jours. */
  retentionDays: number;
};

// ───────────────────────────────────────────────────────── partitions (pures)

const PARTITION_NAME = /^state_changes_(\d{4})_(\d{2})$/;

export function partitionName(month: Date): string {
  const y = month.getUTCFullYear();
  const m = String(month.getUTCMonth() + 1).padStart(2, '0');
  return `state_changes_${y}_${m}`;
}

/** Premier jour du mois (UTC) contenant `date`, décalé de `offset` mois. */
export function monthStart(date: Date, offset = 0): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
}

/** Partitions entièrement antérieures à la limite de conservation : supprimables d'un bloc. */
export function expiredPartitions(names: string[], now: Date, retentionDays: number): string[] {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  return names.filter((name) => {
    const match = PARTITION_NAME.exec(name);
    if (!match) return false; // la partition par défaut, ou un nom inattendu : jamais touchée
    const end = monthStart(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)), 1);
    return end.getTime() <= cutoff.getTime();
  });
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

// ───────────────────────────────────────────────────────────────── service

export class Maintenance {
  private timer: NodeJS.Timeout | null = null;
  private lastHousekeeping = 0;
  private running = false;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly events: EventBus,
    private readonly options: MaintenanceOptions,
  ) {}

  start(): () => void {
    const timer = setInterval(() => void this.tick(), TICK_MS);
    timer.unref?.();
    this.timer = timer;
    void this.tick();
    return () => this.stop();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Un passage complet. Ne lève jamais : tourne hors de toute requête. */
  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.checkHeartbeats(now).catch((e: unknown) => log('surveillance des boîtiers', e));
      if (now.getTime() - this.lastHousekeeping >= HOUSEKEEPING_EVERY_MS) {
        this.lastHousekeeping = now.getTime();
        await this.ensurePartitions(now).catch((e: unknown) => log('création des partitions', e));
        await this.purgeHistory(now).catch((e: unknown) => log('purge de l’historique', e));
      }
    } finally {
      this.running = false;
    }
  }

  // ───────────────────────────────────────────────────────────────── boîtiers

  /**
   * Un boîtier silencieux depuis trop longtemps est déclaré hors ligne, et le
   * foyer en est averti **une seule fois** (jusqu'au retour du signal).
   *
   * La bascule est une mise à jour conditionnelle (`offlineAlertedAt: null`) :
   * si deux instances détectent le même boîtier, une seule voit `count === 1`
   * et émet l'alerte.
   */
  async checkHeartbeats(now = new Date()): Promise<void> {
    const cutoff = new Date(now.getTime() - this.options.offlineAfterS * 1000);

    const silent = await this.prisma.deviceUnit.findMany({
      where: { homeId: { not: null }, offlineAlertedAt: null, lastHeartbeat: { lt: cutoff } },
      select: { id: true, homeId: true, name: true, lastHeartbeat: true },
    });

    for (const unit of silent) {
      const won = await this.prisma.deviceUnit.updateMany({
        where: { id: unit.id, offlineAlertedAt: null },
        data: { online: false, offlineAlertedAt: now },
      });
      if (won.count === 0 || !unit.homeId) continue;

      const minutes = Math.round((now.getTime() - unit.lastHeartbeat!.getTime()) / 60_000);
      await this.events.publish(unit.homeId, {
        type: 'unit_availability_changed',
        unit_id: unit.id,
        online: false,
      });
      await this.alert(unit.homeId, {
        severity: 'warning',
        title: `Boîtier « ${unit.name} » hors ligne`,
        body: `Aucun signal depuis ${minutes} min. Vérifiez son alimentation et sa connexion.`,
      });
    }

    // Retour du signal : un battement postérieur à l'alerte.
    const alerted = await this.prisma.deviceUnit.findMany({
      where: { homeId: { not: null }, offlineAlertedAt: { not: null } },
      select: { id: true, homeId: true, name: true, lastHeartbeat: true, offlineAlertedAt: true },
    });
    for (const unit of alerted) {
      if (!unit.lastHeartbeat || !unit.offlineAlertedAt || unit.lastHeartbeat <= unit.offlineAlertedAt) continue;
      const won = await this.prisma.deviceUnit.updateMany({
        where: { id: unit.id, offlineAlertedAt: { not: null } },
        data: { online: true, offlineAlertedAt: null },
      });
      if (won.count === 0 || !unit.homeId) continue;

      await this.events.publish(unit.homeId, {
        type: 'unit_availability_changed',
        unit_id: unit.id,
        online: true,
      });
      await this.alert(unit.homeId, {
        severity: 'info',
        title: `Boîtier « ${unit.name} » de nouveau en ligne`,
        body: null,
      });
    }
  }

  private async alert(
    homeId: string,
    content: { severity: 'info' | 'warning'; title: string; body: string | null },
  ): Promise<void> {
    const created = await this.prisma.alert.create({
      data: { homeId, category: 'connectivity', ...content },
    });
    await this.events.publish(homeId, {
      type: 'alert_created',
      alert: {
        id: created.id,
        home_id: created.homeId,
        device_id: null,
        category: 'connectivity',
        severity: content.severity,
        title: created.title,
        body: created.body,
        read: false,
        created_at: created.createdAt.toISOString(),
      },
    });
  }

  // ─────────────────────────────────────────────────────────────── historique

  /**
   * Crée les partitions du mois courant et des suivants. Sans cela, les écritures
   * retomberaient dans la partition par défaut, qu'on ne sait pas purger finement.
   */
  async ensurePartitions(now = new Date()): Promise<void> {
    for (let offset = 0; offset <= MONTHS_AHEAD; offset++) {
      const from = monthStart(now, offset);
      const to = monthStart(now, offset + 1);
      // Le nom vient d'une date, jamais d'une saisie : pas d'injection possible.
      await this.prisma.$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "${partitionName(from)}" PARTITION OF "state_changes" ` +
          `FOR VALUES FROM ('${iso(from)}') TO ('${iso(to)}')`,
      );
    }
  }

  /**
   * Supprime l'historique plus ancien que la durée de conservation (CDC §6.4).
   *
   * Les mois entièrement périmés partent d'un bloc (`DROP`, instantané, sans
   * fragmenter la table). Le mois à cheval sur la limite est purgé ligne à ligne.
   */
  async purgeHistory(now = new Date()): Promise<{ dropped: string[] }> {
    const rows = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT c.relname AS name
      FROM pg_inherits i
      JOIN pg_class c ON c.oid = i.inhrelid
      JOIN pg_class p ON p.oid = i.inhparent
      WHERE p.relname = 'state_changes'`;

    const dropped = expiredPartitions(
      rows.map((r) => r.name),
      now,
      this.options.retentionDays,
    );
    for (const name of dropped) {
      await this.prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "${name}"`);
    }

    const cutoff = new Date(now.getTime() - this.options.retentionDays * 86_400_000);
    await this.prisma.$executeRaw`DELETE FROM "state_changes" WHERE "at" < ${cutoff}`;
    return { dropped };
  }
}

function log(what: string, error: unknown): void {
  console.error(`[maintenance] échec — ${what} :`, error instanceof Error ? error.message : error);
}

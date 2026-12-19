import type { PrismaClient } from '@prisma/client';
import type { CapabilityValue } from '@domotique/contract';
import type { StateStore, StoredValue } from './store.js';

/**
 * Instantané périodique de l'état chaud vers PostgreSQL (CDC §6.4).
 *
 * Le CDC veut l'état courant en Redis, jamais écrit en base à chaque relevé, mais
 * « un instantané périodique » pour survivre à une perte de Redis. Ce décorateur
 * retient la dernière valeur écrite par capacité, puis les reporte en un seul
 * lot à intervalle fixe : la base reçoit au plus une écriture par capacité et
 * par intervalle, quelle que soit la fréquence du capteur.
 *
 * La lecture n'a rien à faire : `DeviceService` retombe déjà sur
 * `Capability.snapshotValue` quand Redis est vide. Cette valeur est
 * volontairement donnée avec sa date, pour que l'app voie qu'elle est périmée.
 */
export class SnapshottingStateStore implements StateStore {
  private readonly dirty = new Map<string, { deviceId: string; value: CapabilityValue; at: string }>();
  private timer: NodeJS.Timeout | null = null;
  private flushing = false;

  constructor(
    private readonly inner: StateStore,
    private readonly prisma: PrismaClient,
  ) {}

  get(deviceId: string) {
    return this.inner.get(deviceId);
  }

  getMany(deviceIds: string[]) {
    return this.inner.getMany(deviceIds);
  }

  async set(deviceId: string, value: CapabilityValue, at?: Date): Promise<StoredValue> {
    const stored = await this.inner.set(deviceId, value, at);
    this.dirty.set(`${deviceId}:${value.type}`, { deviceId, value, at: stored.updated_at });
    return stored;
  }

  /** Démarre l'écriture périodique. `intervalS <= 0` : désactivée. */
  start(intervalS: number): () => void {
    if (intervalS <= 0) return () => {};
    const timer = setInterval(() => void this.flush(), intervalS * 1000);
    timer.unref?.();
    this.timer = timer;
    return () => {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    };
  }

  /** Nombre de capacités en attente d'écriture. */
  get pending(): number {
    return this.dirty.size;
  }

  /** Écrit les valeurs modifiées depuis le dernier passage. Ne lève jamais. */
  async flush(): Promise<number> {
    if (this.flushing || this.dirty.size === 0) return 0;
    this.flushing = true;
    const batch = [...this.dirty.entries()];
    batch.forEach(([k]) => this.dirty.delete(k));
    try {
      await this.prisma.$transaction(
        batch.map(([, e]) =>
          this.prisma.capability.updateMany({
            where: { deviceId: e.deviceId, type: e.value.type },
            data: { snapshotValue: e.value as object, snapshotUpdatedAt: new Date(e.at) },
          }),
        ),
      );
      return batch.length;
    } catch (error) {
      // Remise en file, sans écraser une valeur plus récente arrivée entre-temps.
      for (const [k, e] of batch) if (!this.dirty.has(k)) this.dirty.set(k, e);
      console.error('[snapshot] écriture échouée, nouvelle tentative au prochain passage :',
        error instanceof Error ? error.message : error);
      return 0;
    } finally {
      this.flushing = false;
    }
  }

  async close() {
    await this.flush();
    await this.inner.close();
  }
}

import { describe, expect, it } from 'vitest';
import { PAIRING_CLOCK_SLACK_S, findAddedDevice } from '../src/api/pairing';

const startedAt = 1_000_000;

describe('findAddedDevice', () => {
  it('retient l’appareil activé après le lancement', () => {
    const devices = [
      { deviceId: 'ancien', activeTime: startedAt - 86_400 },
      { deviceId: 'nouveau', activeTime: startedAt + 12 },
    ];
    expect(findAddedDevice(devices, startedAt)?.deviceId).toBe('nouveau');
  });

  it('ignore les appareils déjà présents', () => {
    expect(findAddedDevice([{ deviceId: 'a', activeTime: startedAt - 3600 }], startedAt)).toBeUndefined();
  });

  it('tolère un décalage d’horloge dans la marge, pas au-delà', () => {
    const limite = startedAt - PAIRING_CLOCK_SLACK_S;
    expect(findAddedDevice([{ deviceId: 'a', activeTime: limite }], startedAt)).toBeDefined();
    expect(findAddedDevice([{ deviceId: 'a', activeTime: limite - 1 }], startedAt)).toBeUndefined();
  });

  it('traite une date d’activation absente comme très ancienne', () => {
    expect(findAddedDevice([{}], startedAt)).toBeUndefined();
  });
});

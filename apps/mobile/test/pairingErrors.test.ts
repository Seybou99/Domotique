import { describe, expect, it } from 'vitest';
import { describePairingError } from '../src/api/pairingErrors';

describe('describePairingError', () => {
  it('traduit BLE_OFF et propose les Réglages', () => {
    const raw = new Error('BLE_OFF: undefined reason (at ExpoModulesCore/Promise.swift:65)');
    const info = describePairingError(raw, 'x');
    expect(info.message).toContain('Bluetooth');
    expect(info.message).not.toContain('Promise.swift');
    expect(info.openSettings).toBe(true);
  });

  it('préfère le code porté par l’erreur au texte', () => {
    const error = Object.assign(new Error('texte quelconque'), { code: 'TUYA_SIGNIN_FAILED' });
    expect(describePairingError(error, 'x').message).toContain('fabricant');
  });

  it('nettoie un code inconnu au lieu de l’afficher brut', () => {
    const info = describePairingError(new Error('NOUVEAU_CODE: undefined reason (at A.swift:1)'), 'Échec.');
    expect(info.message).toBe('Échec.');
    expect(info.openSettings).toBe(false);
  });

  it('garde un message déjà lisible venu du SDK', () => {
    expect(describePairingError(new Error('L’appareil n’a pas pu rejoindre le réseau.'), 'x').message).toBe(
      'L’appareil n’a pas pu rejoindre le réseau.',
    );
  });

  it('retombe sur le texte de repli pour une valeur inattendue', () => {
    expect(describePairingError(undefined, 'Repli').message).toBe('Repli');
  });
});

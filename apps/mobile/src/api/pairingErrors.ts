/**
 * Traduit les erreurs de l'appairage en phrases lisibles.
 *
 * Le module natif rejette avec un code (`BLE_OFF`, `TUYA_*`) ; Expo en fait un
 * message du genre « BLE_OFF: undefined reason (at ExpoModulesCore/Promise.swift:65) »,
 * illisible pour quelqu'un qui installe une prise. On retrouve donc le code, qu'il
 * soit porté par l'erreur ou seulement présent en tête du texte.
 */
export type PairingErrorInfo = {
  message: string;
  /** Vrai quand l'utilisateur peut régler le problème dans les Réglages iOS. */
  openSettings: boolean;
};

const BY_CODE: Record<string, PairingErrorInfo> = {
  BLE_OFF: {
    message:
      'Le Bluetooth est désactivé. Activez-le dans le Centre de contrôle, ou autorisez-le pour l’application dans les Réglages.',
    openSettings: true,
  },
  TUYA_SIGNIN_FAILED: {
    message: 'Connexion au service du fabricant impossible. Vérifiez votre connexion, puis réessayez.',
    openSettings: false,
  },
  TUYA_HOME_FAILED: {
    message: 'Le foyer n’a pas pu être préparé côté fabricant. Réessayez dans un instant.',
    openSettings: false,
  },
  TUYA_WIFI_LIST_FAILED: {
    message: 'L’appareil n’a pas pu lister les réseaux qu’il capte. Vous pouvez saisir le nom du réseau à la main.',
    openSettings: false,
  },
  TUYA_HOME_DEVICES_FAILED: {
    message: 'Impossible de vérifier si l’appareil a bien été ajouté. Consultez la liste des appareils.',
    openSettings: false,
  },
};

const CODE_PREFIX = /^([A-Z][A-Z0-9_]+):/;

export function describePairingError(error: unknown, fallback: string): PairingErrorInfo {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const carried = (error as { code?: unknown } | null)?.code;
  const code = typeof carried === 'string' ? carried : CODE_PREFIX.exec(message)?.[1];

  const known = code ? BY_CODE[code] : undefined;
  if (known) return known;

  // Code inconnu : on n'affiche pas « CODE: undefined reason (at …) ».
  const cleaned = message.replace(CODE_PREFIX, '').replace(/\s*\(at [^)]*\)\s*$/, '').trim();
  const readable = cleaned && cleaned !== 'undefined reason' ? cleaned : fallback;
  return { message: readable, openSettings: false };
}

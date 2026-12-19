/**
 * Accès aux données.
 *
 * Une seule requête porte l'essentiel : `GET /homes/:id/state` renvoie foyer,
 * pièces, appareils et boîtiers en un appel. C'est aussi le point de reprise du
 * temps réel, ce qui évite d'avoir deux chemins de synchronisation à maintenir.
 */

export * from './keys';
export * from './queries';
export * from './commands';
export * from './crud';
export * from './integrations';
export * from './members';

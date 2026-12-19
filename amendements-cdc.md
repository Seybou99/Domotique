# Amendements aux cahiers des charges

Écarts décidés en cours de réalisation, à reporter dans les deux documents (v1.0 et v1.1 d'août 2026).
Chaque amendement dit **ce que le CDC prévoyait**, **ce qui est fait** et **pourquoi**.

## A1 — CDC backend §1 et §3 : un SDK natif Tuya dans l'application

**Prévu.** « L'application mobile est un client léger : elle n'appelle que l'API de ce backend […] ce choix évite toute dépendance à un SDK natif tiers dans l'app. »

**Réalisé.** L'application embarque le SDK Tuya (module natif `apps/mobile/modules/tuya-pairing`), **pour l'appairage uniquement** : découverte Bluetooth d'un appareil neuf, envoi du Wi-Fi, création du foyer côté fabricant. Le pilotage, lui, reste intégralement côté backend : une fois appairé, l'appareil est importé par le connecteur Tuya serveur et commandé par l'API, comme avant.

**Raison.** Un appareil Tuya neuf n'est pas rattaché à un compte et n'apparaît donc dans aucune API cloud : seul le Bluetooth permet de le découvrir et de lui transmettre le réseau. Sans SDK natif, l'utilisateur doit d'abord passer par l'application du fabricant.

**Conséquences à acter.**
- Deux routes de contrat supplémentaires : `POST /integrations/:provider/app-credentials` (identifiants du compte technique du SDK) et `POST /integrations/:provider/app-account` (identifiant attribué par le fournisseur), avec la table `NativeSdkAccount`.
- Les clés du SDK (`apps/mobile/secrets/tuya.json`) sont embarquées dans le binaire, ce qui est inhérent à ce SDK. Elles sont distinctes de l'Access ID / Access Secret du projet cloud, qui restent côté backend uniquement.
- Le principe « aucune logique d'intégration tierce côté client » devient : « aucune logique de **pilotage** tierce côté client ».
- L'app demande de nouvelles autorisations iOS : Bluetooth, réseau local, localisation (lecture du nom du Wi-Fi).

## A2 — CDC backend §3 : Fastify à la place de NestJS

Le §3 recommandait « NestJS ou Express ». Le backend est en **Fastify** avec composition explicite (`src/context.ts`). Le contrat partagé porte déjà schémas et descripteurs de route ; NestJS n'aurait apporté que son conteneur d'injection, au prix des décorateurs et d'une chaîne de test plus lourde. Le §3 autorisait l'alternative.

## A3 — CDC général §8.4 : OAuth dans une session système, pas une WebView

Le CDC prévoyait une WebView intégrée. L'app utilise la session d'authentification du système (`openAuthSessionAsync`) : l'utilisateur voit la vraie barre d'adresse du fournisseur et l'application n'a jamais accès à ce qu'il saisit.

## A4 — CDC backend §6.2 : état Tuya par scrutation, en attendant le Message Service

Le §6.2 demande l'abonnement au service de notification de statut. Il n'est pas souscrit : il est payant au-delà d'un essai plafonné à 0,20 USD par mois. Le connecteur **interroge** donc l'API, et cette scrutation est **désactivée par défaut** (`TUYA_POLL_INTERVAL_S=0`), chaque lecture consommant le quota. `onStateChange` est conçu pour que le remplacement par le flux d'événements ne change rien ailleurs. Le budget d'appels du §6.5 (plafond global et par compte) est en place.

## A5 — CDC backend §6.2 : client HTTP Tuya maison

La signature des requêtes (HMAC-SHA256) est implémentée dans `src/devices/tuya/signature.ts` plutôt que par `@tuya/tuya-connector-nodejs`, pour piloter finement le budget d'appels, les métriques et la traduction d'erreurs (dont `third_party_region_mismatch`).

## A6 — Boîtier et Zigbee : hors périmètre tant qu'aucun matériel n'est disponible

**Non réalisé, volontairement** : agent de relais, Zigbee2MQTT, Mosquitto, broker EMQX, authentification mTLS et ACL par topic, provisioning par portail captif (CDC général §2, §4, §5, §8.1 ; CDC backend §6.1, §7).

**État actuel.** Le connecteur Zigbee est un **simulateur** (`src/devices/simulated.ts`), actif hors production. Il valide la boucle commande → événement → interface, l'appairage avec fenêtre à expiration, et le claim par QR code. La surveillance de `last_heartbeat` est prête, mais rien n'écrit cette valeur tant que l'agent n'existe pas.

**À reprendre** dès qu'un boîtier est disponible : connecteur MQTT remplaçant le simulateur, certificats par boîtier, écrivain de `last_heartbeat`.

## A7 — Ajouts non prévus au CDC

- **Exploitation (CDC backend §9, §6.4, §6.5)** : endpoint `/metrics` (jeton obligatoire en production), alerte « boîtier hors ligne » (une par panne, une au retour), partitionnement mensuel de `state_changes` avec purge à 90 jours, instantané périodique de l'état chaud dans `capabilities.snapshotValue`.
- **Application** : mode clair et choix d'apparence, retours haptiques, suppression avec annulation (6 s) à la place des confirmations, écran des membres du foyer, radar de recherche d'appareils.

## Encore ouvert

| Sujet | CDC | Dépend de |
|---|---|---|
| Notifications push (envoi, enregistrement des jetons) | backend §4, §11 V2 | compte Apple Developer payant, projet EAS, Firebase pour Android |
| Message Service Tuya (remplace la scrutation) | backend §6.2 | activation payante sur iot.tuya.com |
| Suivi des crashs en production | backend §9 | compte Sentry (ou équivalent) |
| Distribution (TestFlight) | — | compte Apple Developer payant |
| Boîtier, Zigbee, MQTT/mTLS | voir A6 | matériel |

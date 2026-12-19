-- Partitionnement mensuel de l'historique des états (CDC §6.4).
--
-- Une table partitionnée se purge en supprimant une partition entière, au lieu de
-- DELETE ligne à ligne qui fragmente la table. PostgreSQL exige que la clé de
-- partition ("at") fasse partie de la clé primaire : elle devient ("id", "at").
-- Les partitions suivantes sont créées par la tâche de fond (src/ops/maintenance.ts).

ALTER TABLE "state_changes" RENAME TO "state_changes_old";
ALTER TABLE "state_changes_old" RENAME CONSTRAINT "state_changes_pkey" TO "state_changes_old_pkey";
ALTER INDEX "state_changes_deviceId_at_idx" RENAME TO "state_changes_old_deviceId_at_idx";
ALTER SEQUENCE "state_changes_id_seq" RENAME TO "state_changes_old_id_seq";

CREATE TABLE "state_changes" (
    "id" BIGSERIAL NOT NULL,
    "deviceId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "originKind" TEXT NOT NULL,
    "originId" UUID,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "state_changes_pkey" PRIMARY KEY ("id", "at")
) PARTITION BY RANGE ("at");

CREATE INDEX "state_changes_deviceId_at_idx" ON "state_changes"("deviceId", "at");

-- Filet : une écriture hors de toute partition atterrit ici au lieu d'échouer.
CREATE TABLE "state_changes_default" PARTITION OF "state_changes" DEFAULT;

-- Un mois par partition, du plus ancien relevé existant jusqu'à deux mois à venir.
DO $$
DECLARE
  m date;
  last_month date := date_trunc('month', now())::date + interval '2 month';
BEGIN
  SELECT date_trunc('month', COALESCE(MIN("at"), now()))::date INTO m FROM "state_changes_old";
  WHILE m <= last_month LOOP
    EXECUTE format(
      'CREATE TABLE %I PARTITION OF "state_changes" FOR VALUES FROM (%L) TO (%L)',
      'state_changes_' || to_char(m, 'YYYY_MM'),
      m,
      (m + interval '1 month')::date
    );
    m := (m + interval '1 month')::date;
  END LOOP;
END $$;

INSERT INTO "state_changes" ("id", "deviceId", "type", "value", "originKind", "originId", "at")
SELECT "id", "deviceId", "type", "value", "originKind", "originId", "at" FROM "state_changes_old";

-- La séquence repart après le dernier identifiant existant.
SELECT setval(
  pg_get_serial_sequence('"state_changes"', 'id'),
  COALESCE((SELECT MAX("id") FROM "state_changes_old"), 0) + 1,
  false
);

DROP TABLE "state_changes_old";

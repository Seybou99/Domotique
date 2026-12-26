-- Un identifiant distant désigne un seul compte technique : sans cela, un utilisateur
-- pourrait déclarer celui d'un autre et importer ses appareils.
CREATE UNIQUE INDEX "native_sdk_accounts_provider_remoteUid_key" ON "native_sdk_accounts"("provider", "remoteUid");

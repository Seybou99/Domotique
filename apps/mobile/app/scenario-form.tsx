import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type {
  AutomationAction,
  AutomationTrigger,
  SceneIcon,
} from '@domotique/contract';
import { Button, Card, ScreenHeader, Txt } from '../src/components';
import { inputStyle, preview, ActionsCard, SummaryCard, TriggerCard, type TriggerKind } from '../src/screens/ScenarioFormParts';
import { Screen, messageFor } from '../src/screens/shared';
import { renderIcon, sceneIcons } from '../src/lib/icons';
import { useTheme } from '../src/theme/ThemeProvider';
import { radius, space } from '../src/theme/tokens';
import { useHome } from '../src/api/HomeProvider';
import { useUndoableRemove } from '../src/api/undoableRemove';
import { useAutomationMutations, useAutomations, useHomeState } from '../src/api/hooks';

/**
 * Écrans 3.2 à 3.5 — Création et modification d'un scénario.
 *
 * Le parcours de la maquette est en quatre temps (déclencheur, conditions,
 * actions, résumé). Il est ici replié en un seul écran découpé en sections : sur
 * un scénario à deux actions, quatre écrans successifs coûtent plus qu'ils
 * n'aident. Le résumé reste en dernier, avant l'enregistrement.
 *
 * La relecture en langage naturel n'est pas reconstruite ici : elle vient du
 * serveur après enregistrement, seul à savoir ce qui sera réellement exécuté.
 */
const ICONS: SceneIcon[] = ['cinema', 'nuit', 'depart', 'reveil', 'alerte'];

export default function ScenarioForm() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { home } = useHome();
  const state = useHomeState(home?.id);
  const automations = useAutomations(home?.id);
  const mutations = useAutomationMutations(home?.id);
  const { removeAutomation } = useUndoableRemove(home?.id);

  const existing = automations.data?.find((a) => a.id === id);
  const isEdit = Boolean(existing);

  const [name, setName] = useState(existing?.name ?? '');
  const [icon, setIcon] = useState<SceneIcon>(existing?.icon ?? 'cinema');
  const [kind, setKind] = useState<TriggerKind>(
    existing?.trigger.kind === 'schedule' ? 'schedule' : 'manual',
  );
  const [time, setTime] = useState(
    existing?.trigger.kind === 'schedule' ? existing.trigger.at : '20:00',
  );
  const [weekdays, setWeekdays] = useState<number[]>(
    existing?.trigger.kind === 'schedule' ? existing.trigger.weekdays : [],
  );
  const [actions, setActions] = useState<AutomationAction[]>(existing?.actions ?? []);
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [error, setError] = useState<string | null>(null);

  const devices = useMemo(
    () =>
      (state.data?.devices ?? [])
        .filter((device) => device.capabilities.some((c) => c.schema.writable))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [state.data],
  );
  const deviceById = useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices]);

  const timeValid = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  const canSave =
    name.trim().length > 0 && actions.length > 0 && (kind === 'manual' || timeValid);

  async function submit() {
    setError(null);
    const trigger: AutomationTrigger =
      kind === 'manual' ? { kind: 'manual' } : { kind: 'schedule', at: time, weekdays };

    try {
      if (isEdit && existing) {
        await mutations.update.mutateAsync({
          id: existing.id,
          name: name.trim(),
          icon,
          trigger,
          conditions: [],
          actions,
          enabled,
        });
      } else {
        await mutations.create.mutateAsync({
          name: name.trim(),
          icon,
          trigger,
          conditions: [],
          actions,
          enabled,
        });
      }
      router.back();
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  function confirmDelete() {
    if (!existing) return;
    removeAutomation({ id: existing.id, name: existing.name });
    router.back();
  }

  return (
    <Screen isLoading={state.isLoading || automations.isLoading}>
      <ScreenHeader
        title={isEdit ? 'Modifier le scénario' : 'Nouveau scénario'}
        onBack={() => router.back()}
      />

      {/* — Identité */}
      <Card style={{ gap: space.md }}>
        <Txt variant="micro" tone="secondary">
          Nom
        </Txt>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Soirée cinéma, Bonne nuit…"
        accessibilityLabel="Soirée cinéma, Bonne nuit…"
          placeholderTextColor={t.textMuted}
          autoFocus={!isEdit}
          style={inputStyle(t)}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {ICONS.map((key) => {
            const active = icon === key;
            return (
              <Pressable
                key={key}
                onPress={() => setIcon(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: radius.control,
                  borderCurve: 'continuous',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? t.energySoft : t.surfaceRaised,
                  borderWidth: 1,
                  borderColor: active ? t.energyRing : t.line,
                }}
              >
                {renderIcon(sceneIcons[key], 22, active ? t.energy : t.textSecondary)}
              </Pressable>
            );
          })}
        </View>
      </Card>

      <TriggerCard
        kind={kind}
        setKind={setKind}
        time={time}
        setTime={setTime}
        timeValid={timeValid}
        weekdays={weekdays}
        setWeekdays={setWeekdays}
        timezone={home?.timezone ?? 'Europe/Paris'}
      />

      <ActionsCard
        actions={actions}
        setActions={setActions}
        devices={devices}
        deviceById={deviceById}
      />

      <SummaryCard
        text={preview({ name, kind, time, weekdays, actions, deviceById })}
        kind={kind}
        enabled={enabled}
        setEnabled={setEnabled}
      />

      {error && (
        <Txt variant="caption" tone="danger">
          {error}
        </Txt>
      )}

      <View style={{ gap: space.sm }}>
        <Button
          label={isEdit ? 'Enregistrer' : 'Créer le scénario'}
          onPress={submit}
          disabled={!canSave}
          loading={mutations.create.isPending || mutations.update.isPending}
          full
        />
        {isEdit && (
          <Button label="Supprimer le scénario" variant="danger" onPress={confirmDelete} full />
        )}
      </View>
    </Screen>
  );
}

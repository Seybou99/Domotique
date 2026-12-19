import type { Dispatch, SetStateAction } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import type { AutomationAction, Device } from '@domotique/contract';
import { Card, Divider, Toggle, Txt } from '../components';
import { useTheme } from '../theme/ThemeProvider';
import { font, fontSize, iconStroke, radius, space } from '../theme/tokens';

/**
 * Sections de l'écran de scénario (`app/scenario-form.tsx`).
 * Composants de module : leur état vit dans l'écran, qui les passe en propriétés.
 */

const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const JOURS_LONGS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export type TriggerKind = 'manual' | 'schedule';

export function TriggerCard({
  kind,
  setKind,
  time,
  setTime,
  timeValid,
  weekdays,
  setWeekdays,
  timezone,
}: {
  kind: TriggerKind;
  setKind: (kind: TriggerKind) => void;
  time: string;
  setTime: (time: string) => void;
  timeValid: boolean;
  weekdays: number[];
  setWeekdays: Dispatch<SetStateAction<number[]>>;
  timezone: string;
}) {
  const t = useTheme();
  return (
    <Card style={{ gap: space.md }}>
      <Txt variant="micro" tone="secondary">
        Déclencheur
      </Txt>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Choice label="À la demande" active={kind === 'manual'} onPress={() => setKind('manual')} />
        <Choice label="À une heure" active={kind === 'schedule'} onPress={() => setKind('schedule')} />
      </View>

      {kind === 'schedule' && (
        <>
          <TextInput
            value={time}
            onChangeText={setTime}
            placeholder="20:00"
        accessibilityLabel="20:00"
            placeholderTextColor={t.textMuted}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            style={[inputStyle(t), { ...font.mono.regular, width: 120 }]}
          />
          {!timeValid && (
            <Txt variant="dataMicro" tone="danger">
              Format attendu : HH:MM
            </Txt>
          )}
          <Txt variant="dataMicro" tone="muted">
            Heure locale du foyer ({timezone})
          </Txt>

          <View style={{ flexDirection: 'row', gap: space.sm - 2 }}>
            {JOURS.map((label, index) => {
              const day = index + 1;
              const active = weekdays.includes(day);
              return (
                <Pressable
                  key={day}
                  onPress={() =>
                    setWeekdays((previous) =>
                      previous.includes(day)
                        ? previous.filter((d) => d !== day)
                        : [...previous, day].sort((a, b) => a - b),
                    )
                  }
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={JOURS_LONGS[index]}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: radius.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? t.energy : t.surfaceRaised,
                    borderWidth: 1,
                    borderColor: active ? 'transparent' : t.lineStrong,
                  }}
                >
                  <Txt variant="micro" style={{ color: active ? t.onEnergy : t.textSecondary }}>
                    {label}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
          <Txt variant="dataMicro" tone="muted">
            {weekdays.length === 0 ? 'Tous les jours' : 'Uniquement les jours sélectionnés'}
          </Txt>
        </>
      )}
    </Card>
  );
}

export function ActionsCard({
  actions,
  setActions,
  devices,
  deviceById,
}: {
  actions: AutomationAction[];
  setActions: Dispatch<SetStateAction<AutomationAction[]>>;
  devices: Device[];
  deviceById: Map<string, Device>;
}) {
  const t = useTheme();
  return (
    <Card style={{ gap: space.md }}>
      <Txt variant="micro" tone="secondary">
        Actions ({actions.length})
      </Txt>

      {actions.length === 0 && (
        <Txt variant="caption" tone="muted">
          Ajoutez au moins une action. Elles seront exécutées dans l’ordre affiché.
        </Txt>
      )}

      {actions.map((action, index) => {
        if (action.kind !== 'set') return null;
        const device = deviceById.get(action.device_id);
        return (
          <View key={`${action.device_id}-${index}`} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Txt variant="dataMicro" tone="muted">
                {index + 1}
              </Txt>
              <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {device?.name ?? 'Appareil supprimé'}
              </Txt>
              <Toggle
                value={action.target.type === 'on_off' ? action.target.value : true}
                onValueChange={(value) =>
                  setActions((previous) =>
                    previous.map((item, position) =>
                      position === index
                        ? { ...item, target: { type: 'on_off', value } }
                        : item,
                    ),
                  )
                }
                accessibilityLabel={`État de ${device?.name ?? 'l’appareil'}`}
              />
              <Pressable
                onPress={() =>
                  setActions((previous) => previous.filter((_, position) => position !== index))
                }
                accessibilityRole="button"
                accessibilityLabel="Retirer cette action"
                hitSlop={8}
              >
                <Trash2 size={18} color={t.danger} strokeWidth={iconStroke} />
              </Pressable>
            </View>
            {index < actions.length - 1 && <Divider />}
          </View>
        );
      })}

      <Divider />
      <Txt variant="micro" tone="secondary">
        Ajouter un appareil
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {devices
          .filter((device) => !actions.some((a) => a.kind === 'set' && a.device_id === device.id))
          .map((device) => (
            <Pressable
              key={device.id}
              onPress={() =>
                setActions((previous) => [
                  ...previous,
                  { kind: 'set', device_id: device.id, target: { type: 'on_off', value: true } },
                ])
              }
              accessibilityRole="button"
              style={{
                height: 36,
                justifyContent: 'center',
                paddingHorizontal: space.md - 4,
                borderRadius: radius.pill,
                borderWidth: 1,
                borderColor: t.lineStrong,
              }}
            >
              <Txt variant="micro" tone="secondary">
                + {device.name}
              </Txt>
            </Pressable>
          ))}
        {devices.length === 0 && (
          <Txt variant="caption" tone="muted">
            Aucun appareil pilotable dans ce foyer.
          </Txt>
        )}
      </View>
    </Card>
  );
}

export function SummaryCard({
  text,
  kind,
  enabled,
  setEnabled,
}: {
  text: string;
  kind: TriggerKind;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}) {
  return (
    <Card style={{ gap: space.md }}>
      <Txt variant="micro" tone="secondary">
        Résumé
      </Txt>
      <Txt variant="body">{text}</Txt>
      <Divider />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Txt variant="body" style={{ flex: 1 }}>
          Activer le scénario
        </Txt>
        <Toggle value={enabled} onValueChange={setEnabled} accessibilityLabel="Activer" />
      </View>
      {kind === 'manual' && (
        <Txt variant="dataMicro" tone="muted">
          Un scénario à la demande ne se déclenche jamais tout seul — la bascule ne fait que le
          rendre lançable depuis la liste.
        </Txt>
      )}
    </Card>
  );
}

export function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={{
        flex: 1,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.control,
        borderCurve: 'continuous',
        backgroundColor: active ? t.energySoft : t.surfaceRaised,
        borderWidth: 1,
        borderColor: active ? t.energyRing : t.line,
      }}
    >
      <Txt variant="micro" tone={active ? 'energy' : 'secondary'}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function inputStyle(t: ReturnType<typeof useTheme>) {
  return {
    height: 52,
    borderRadius: radius.control,
    borderCurve: 'continuous',
    backgroundColor: t.surfaceSunken,
    borderWidth: 1,
    borderColor: t.lineStrong,
    paddingHorizontal: space.md,
    color: t.text,
    ...font.body.regular,
    fontSize: fontSize.body,
  } as const;
}

/**
 * Aperçu local, avant enregistrement.
 *
 * Volontairement approximatif et remplacé par le résumé du serveur dès que le
 * scénario existe : c'est le serveur qui exécute, donc lui seul fait foi.
 */
export function preview({
  name,
  kind,
  time,
  weekdays,
  actions,
  deviceById,
}: {
  name: string;
  kind: TriggerKind;
  time: string;
  weekdays: number[];
  actions: AutomationAction[];
  deviceById: Map<string, Device>;
}): string {
  if (actions.length === 0) return 'Ajoutez une action pour voir le résumé.';

  const quand =
    kind === 'manual'
      ? 'À la demande'
      : weekdays.length === 0
        ? `Chaque jour à ${time}`
        : weekdays.join(',') === '1,2,3,4,5'
          ? `En semaine à ${time}`
          : `Certains jours à ${time}`;

  const quoi = actions
    .filter((action): action is Extract<AutomationAction, { kind: 'set' }> => action.kind === 'set')
    .map((action) => {
      const device = deviceById.get(action.device_id)?.name ?? 'un appareil';
      const etat =
        action.target.type === 'on_off' ? (action.target.value ? 'allumé' : 'éteint') : 'réglé';
      return `${device} ${etat}`;
    })
    .join(', ');

  return `${quand}, ${quoi}.${name ? '' : ' (nom manquant)'}`;
}

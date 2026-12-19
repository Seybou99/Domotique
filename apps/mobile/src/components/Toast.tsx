import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import { iconStroke, motion, radius, space } from '../theme/tokens';
import { Txt } from './Txt';

/**
 * Message bref en haut de l'écran, pour une erreur que l'interface n'a pas d'autre
 * endroit où dire — typiquement une commande qui n'est pas partie : le contrôle
 * est revenu à sa valeur précédente, et sans mot d'explication l'utilisateur
 * croirait à un défaut d'affichage.
 *
 * Un seul message à la fois : le suivant remplace le précédent. Il entre et sort
 * par le haut (même trajet dans les deux sens), disparaît seul après 4 s.
 */
const DISMISS_MS = 4000;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export type ToastOptions = {
  /** `error` (par défaut) ou `neutral` pour une information qui n'est pas une panne. */
  tone?: 'error' | 'neutral';
  /** Bouton dans le message — « Annuler » pour une suppression différée. */
  action?: { label: string; onPress: () => void };
  /** Durée d'affichage, en ms. */
  duration?: number;
};

type ToastApi = { show: (message: string, options?: ToastOptions) => void };
const ToastContext = createContext<ToastApi>({ show: () => {} });

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [current, setCurrent] = useState<{ message: string; options: ToastOptions } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visible = useSharedValue(0);

  const show = useCallback(
    (next: string, options: ToastOptions = {}) => {
      if (timer.current) clearTimeout(timer.current);
      setCurrent({ message: next, options });
      visible.value = withTiming(1, { duration: motion.transition + 20, easing: EASE_OUT });
      timer.current = setTimeout(() => {
        visible.value = withTiming(0, { duration: motion.transition, easing: EASE_OUT });
      }, options.duration ?? DISMISS_MS);
    },
    [visible],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const style = useAnimatedStyle(() => ({
    opacity: visible.value,
    transform: reduce ? [] : [{ translateY: (1 - visible.value) * -16 }],
  }));

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    visible.value = withTiming(0, { duration: motion.transition, easing: EASE_OUT });
  }, [visible]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {current && (
        <Animated.View
          pointerEvents={current.options.action ? 'auto' : 'none'}
          accessibilityLiveRegion="polite"
          style={[
            {
              position: 'absolute',
              top: insets.top + space.sm,
              left: space.md,
              right: space.md,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              padding: space.md,
              borderRadius: radius.control,
              borderCurve: 'continuous',
              backgroundColor: t.surfaceRaised,
              borderWidth: 1,
              borderColor: current.options.tone === 'neutral' ? t.lineStrong : t.danger,
            },
            style,
          ]}
        >
          {current.options.tone !== 'neutral' && (
            <AlertCircle size={20} color={t.danger} strokeWidth={iconStroke} />
          )}
          <Txt variant="caption" style={{ flex: 1 }}>
            {current.message}
          </Txt>
          {current.options.action && (
            <Pressable
              onPress={() => {
                current.options.action?.onPress();
                dismiss();
              }}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={current.options.action.label}
            >
              <Txt variant="bodyStrong" tone="energy">
                {current.options.action.label}
              </Txt>
            </Pressable>
          )}
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

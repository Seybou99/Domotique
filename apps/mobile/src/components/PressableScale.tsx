import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { motion } from '../theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pression façon iOS : l'élément s'enfonce dès le toucher, pas au relâchement,
 * et revient en ressort. Le ressort part de la valeur courante : un second appui
 * en plein retour ne saute pas. Sans overshoot — c'est un retour de bouton, pas
 * un geste lancé.
 *
 * « Réduire les animations » : l'échelle est remplacée par une baisse d'opacité.
 */
export function PressableScale({
  children,
  style,
  scaleTo = motion.pressScale,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const reduce = useReducedMotion();
  const pressed = useSharedValue(0);

  const animated = useAnimatedStyle(() =>
    reduce
      ? { opacity: 1 - pressed.value * 0.15 }
      : { transform: [{ scale: 1 - pressed.value * (1 - scaleTo) }] },
  );

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        pressed.value = withSpring(1, motion.pressSpring);
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withSpring(0, motion.pressSpring);
        rest.onPressOut?.(e);
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

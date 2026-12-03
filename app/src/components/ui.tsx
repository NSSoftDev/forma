/** Base UI kit: text, cards, buttons, chips, progress bars, screen scaffold. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, type StyleProp, StyleSheet, Text, type TextProps, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import { C, F, R } from '../theme';
import { useInsets } from './insets';

type Weight = 'regular' | 'medium' | 'semibold' | 'bold' | 'black';

export function T({ w = 'regular', size = 14, color = C.text, style, ...rest }: TextProps & { w?: Weight; size?: number; color?: string }) {
  return <Text {...rest} style={[{ fontFamily: F[w], fontSize: size, color, letterSpacing: size >= 24 ? -0.6 : 0 }, style]} />;
}

export function Card({ children, style, onPress, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean }) {
  const body = <View style={[s.card, padded && { padding: 16 }, style]}>{children}</View>;
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] }]}>
      {body}
    </Pressable>
  );
}

export function tap() {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function GradientButton({ label, onPress, icon, colors = [C.magenta, C.violet], style, disabled, testID }: {
  label: string; onPress: () => void; icon?: ReactNode; colors?: [string, string]; style?: ViewStyle; disabled?: boolean; testID?: string;
}) {
  return (
    <Pressable testID={testID} disabled={disabled} onPress={() => { tap(); onPress(); }} style={({ pressed }) => [{ opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btn}>
        {icon}
        <T w="semibold" size={15}>{label}</T>
      </LinearGradient>
    </Pressable>
  );
}

export function GhostButton({ label, onPress, icon, style, testID }: { label: string; onPress: () => void; icon?: ReactNode; style?: ViewStyle; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s.ghost, { opacity: pressed ? 0.7 : 1 }, style]}>
      {icon}
      <T w="medium" size={14}>{label}</T>
    </Pressable>
  );
}

export function IconButton({ children, onPress, size = 44, color = C.card2, style, testID, label }: {
  children: ReactNode; onPress: () => void; size?: number; color?: string; style?: ViewStyle; testID?: string; label?: string;
}) {
  return (
    <Pressable accessibilityLabel={label} testID={testID} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 }, style]}>
      {children}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color = C.magenta }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: color + '33', borderColor: color + '66' }]}>
      <T w={active ? 'semibold' : 'medium'} size={12} color={active ? C.text : C.muted}>{label}</T>
    </Pressable>
  );
}

export function Badge({ label, color = C.magenta }: { label: string; color?: string }) {
  return (
    <View style={{ backgroundColor: color + '26', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
      <T w="semibold" size={11} color={color}>{label}</T>
    </View>
  );
}

export function Bar({ value, colors = [C.magenta, C.violet], height = 6, track = 'rgba(255,255,255,0.08)' }: { value: number; colors?: [string, string]; height?: number; track?: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${pct * 100}%`, height: '100%', borderRadius: height }} />
    </View>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.section}>
      <T w="semibold" size={16}>{title}</T>
      {action ? <Pressable onPress={onAction} hitSlop={8}><T w="medium" size={13} color={C.magenta}>{action}</T></Pressable> : null}
    </View>
  );
}

/** Scrollable screen with a large title, safe-area aware. */
export function Screen({ title, subtitle, right, children, scroll = true, padBottom = 32 }: {
  title?: string; subtitle?: string; right?: ReactNode; children: ReactNode; scroll?: boolean; padBottom?: number;
}) {
  const insets = useInsets();
  const head = title ? (
    <View style={s.head}>
      <View style={{ flex: 1 }}>
        {subtitle ? <T size={13} color={C.muted} style={{ marginBottom: 2 }}>{subtitle}</T> : null}
        <T w="bold" size={28}>{title}</T>
      </View>
      {right}
    </View>
  ) : null;
  const pad = { paddingTop: Math.max(insets.top, 12) + 6, paddingBottom: padBottom, paddingHorizontal: 18 };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: C.bg }, pad]}>{head}{children}</View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={pad} showsVerticalScrollIndicator={false}>
      {head}
      {children}
    </ScrollView>
  );
}

export function Loading() {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}><ActivityIndicator color={C.magenta} /></View>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ alignItems: 'center', gap: 10 }}>
      <T color={C.muted} style={{ textAlign: 'center' }}>{message}</T>
      {onRetry ? <GhostButton label="Повторить" onPress={onRetry} /> : null}
    </Card>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line },
  btn: { height: 52, borderRadius: R.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 22 },
  ghost: { height: 44, borderRadius: R.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18, backgroundColor: C.card2, borderWidth: 1, borderColor: C.line },
  chip: { paddingHorizontal: 14, height: 32, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
});

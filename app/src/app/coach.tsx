import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useApi } from '../api/client';
import type { Coach } from '../api/types';
import { BackHeader } from '../components/header';
import { Icon } from '../components/icons';
import { Card, Loading, Screen, T } from '../components/ui';
import { C } from '../theme';

const KIND: Record<string, { icon: string; color: string; label: string }> = {
  progression: { icon: 'up', color: C.green, label: 'Прогрессия' },
  week: { icon: 'calendar', color: C.violet, label: 'Неделя' },
  goal: { icon: 'target', color: C.magenta, label: 'Цель' },
  recovery: { icon: 'moon', color: C.cyan, label: 'Восстановление' },
  body: { icon: 'trend', color: C.orange, label: 'Тело' },
};

export default function CoachScreen() {
  const { data } = useApi<Coach>('/coach');
  if (!data) return <Loading />;
  return (
    <Screen>
      <BackHeader />
      <View style={st.head}>
        <LinearGradient colors={[C.violet, C.magenta]} style={st.avatar}><Icon name="coach" size={24} /></LinearGradient>
        <View>
          <T w="bold" size={20}>{data.coach.name}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={st.online} />
            <T size={12} color={C.green}>{data.coach.subtitle}</T>
          </View>
        </View>
      </View>
      <View style={{ gap: 10 }}>
        {data.messages.map((m, i) => {
          const k = KIND[m.kind] ?? KIND.week;
          return (
            <Card key={i} style={st.msg}>
              <View style={[st.kind, { backgroundColor: k.color + '1F' }]}><Icon name={k.icon} size={16} color={k.color} /></View>
              <View style={{ flex: 1, gap: 4 }}>
                <T w="semibold" size={11} color={k.color}>{k.label.toUpperCase()}</T>
                <T size={14} style={{ lineHeight: 21 }}>{m.text}</T>
              </View>
            </Card>
          );
        })}
      </View>
      <T size={12} color={C.faint} style={{ marginTop: 18, lineHeight: 18 }}>
        Рекомендации рассчитывает бэкенд по вашей истории: правило двойной прогрессии (две тренировки подряд с целевыми
        повторами — шаг веса вверх, два промаха — разгрузка 10 %), сон, план недели и цель месяца.
      </T>
    </Screen>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  avatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  online: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.green },
  msg: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderTopLeftRadius: 6 },
  kind: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

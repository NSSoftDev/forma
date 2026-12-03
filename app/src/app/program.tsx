import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { api, invalidate, useApi } from '../api/client';
import type { ProgramDetail } from '../api/types';
import { BackHeader } from '../components/header';
import { Icon } from '../components/icons';
import { Badge, Card, GradientButton, Loading, Screen, T } from '../components/ui';
import { ACCENT, C, KIND_LABEL, R } from '../theme';


export default function ProgramScreen() {
  const { slug = 'strength-tone' } = useLocalSearchParams<{ slug?: string }>();
  const { data, error } = useApi<ProgramDetail>(`/programs/${slug}`);
  const [busy, setBusy] = useState(false);
  if (error) return <Screen><BackHeader /><T color={C.muted}>Программа не найдена.</T></Screen>;
  if (!data) return <Loading />;
  const colors = ACCENT[data.color] ?? [C.magenta, C.violet];

  const enroll = async () => {
    setBusy(true);
    try {
      await api('POST', `/programs/${data.slug}/enroll`);
      invalidate();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <BackHeader />
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.hero}>
        <View style={st.heroIcon}><Icon name={data.icon} size={72} color="rgba(255,255,255,0.25)" stroke={1.4} /></View>
        <Badge label={data.level} color="#fff" />
        <T w="bold" size={26} style={{ marginTop: 10 }}>{data.title}</T>
        <T size={13} color="rgba(255,255,255,0.88)" style={{ marginTop: 6, lineHeight: 19 }}>{data.description}</T>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 14 }}>
          {[[`${data.weeks}`, 'недель'], [`${data.per_week}×`, 'в неделю'], [`${data.minutes}`, 'мин']].map(([v, l]) => (
            <View key={l}><T w="bold" size={18}>{v}</T><T size={11} color="rgba(255,255,255,0.8)">{l}</T></View>
          ))}
        </View>
      </LinearGradient>

      {data.enrolled ? (
        <View style={st.enrolled}><Icon name="check" size={16} color={C.green} /><T w="semibold" size={14} color={C.green}>Это ваша текущая программа</T></View>
      ) : (
        <GradientButton label={busy ? 'Подключаем…' : 'Начать программу с сегодня'} onPress={enroll} disabled={busy} colors={colors} style={{ marginTop: 14 }} />
      )}

      <View style={{ gap: 10, marginTop: 16 }}>
        {data.days.map((d, i) => (
          <Card key={d.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={st.dayNo}><T w="bold" size={12}>{i + 1}</T></View>
              <View style={{ flex: 1 }}>
                <T w="semibold" size={15}>{d.title}</T>
                <T size={12} color={C.muted}>{d.minutes} мин · {KIND_LABEL[d.kind]}</T>
              </View>
            </View>
            {d.exercises.length ? (
              <View style={{ marginTop: 10, gap: 6 }}>
                {d.exercises.map((e) => (
                  <View key={e.exercise_id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T size={13} color="#D5D5E2">{e.name}</T>
                    <T size={13} color={C.muted}>{e.sets} × {e.reps}</T>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  hero: { borderRadius: R.xl, padding: 20, paddingTop: 22, overflow: 'hidden' },
  heroIcon: { position: 'absolute', right: 14, top: 12 },
  enrolled: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', height: 48, marginTop: 14, borderRadius: R.pill, backgroundColor: C.green + '14' },
  dayNo: { width: 28, height: 28, borderRadius: 9, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
});


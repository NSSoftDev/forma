import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { api, invalidate, useApi } from '../../api/client';
import type { Progress } from '../../api/types';
import { AreaLine, Bars } from '../../components/charts';
import { Icon } from '../../components/icons';
import { useScreenWidth } from '../../components/insets';
import { Badge, Card, GradientButton, IconButton, Loading, Screen, SectionTitle, T, tap } from '../../components/ui';
import { monthName, num } from '../../format';
import { C, R } from '../../theme';

const RANGES = [['week', 'Неделя'], ['month', 'Месяц'], ['year', 'Год']] as const;
const VOLUME_LABEL = { week: 'Объём за неделю', month: 'Объём за месяц', year: 'Объём за год' };
const BADGE_COLORS: Record<string, [string, string]> = {
  flame: [C.magenta, C.orange], pulse: [C.cyan, '#3B82F6'], dumbbell: [C.violet, C.purple],
  bolt: [C.orange, C.magenta], trend: [C.green, C.cyan], heart: [C.pink, C.magenta],
};

export default function ProgressScreen() {
  const [range, setRange] = useState<'week' | 'month' | 'year'>('week');
  const { data } = useApi<Progress>(`/progress?range=${range}`);
  const width = useScreenWidth();
  const [logging, setLogging] = useState<number | null>(null);
  if (!data) return <Loading />;
  const inner = width - 36 - 34;
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const saveWeight = async () => {
    if (logging === null) return;
    await api('POST', '/body/weight', { weight: logging });
    setLogging(null);
    invalidate();
  };

  // month calendar grid
  const [y, m] = data.calendar.month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const counts = new Map(data.calendar.days.map((d) => [+d.date.slice(8, 10), d.count]));
  const cells: (number | null)[] = [...Array(data.calendar.first_weekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const cell = (inner + 2) / 7;

  return (
    <Screen title="Прогресс">
      <View style={st.seg}>
        {RANGES.map(([k, label]) => (
          <Pressable key={k} onPress={() => { tap(); setRange(k); }} style={[st.segItem, range === k && st.segActive]}>
            <T w={range === k ? 'semibold' : 'medium'} size={13} color={range === k ? C.text : C.muted}>{label}</T>
          </Pressable>
        ))}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
          <View>
            <T size={12} color={C.muted}>{VOLUME_LABEL[range]}</T>
            <T w="bold" size={28}>{num(data.volume.total)} <T w="medium" size={14} color={C.muted}>кг</T></T>
            <T size={12} color={C.muted}>{data.workouts} тренировок</T>
          </View>
          {data.strength_change_pct !== null ? (
            <View style={st.strength}>
              <Icon name="up" size={14} color={C.green} />
              <T w="semibold" size={12} color={C.green}>{data.strength_change_pct > 0 ? '+' : ''}{data.strength_change_pct}% силы</T>
            </View>
          ) : null}
        </View>
        <Bars width={inner} height={96} values={data.volume.series.map((s) => s.value)} labels={data.volume.series.map((s) => s.label)}
          colors={[C.violet, C.magenta]} highlight={data.volume.series.length - 1 - [...data.volume.series].reverse().findIndex((s) => s.value > 0)} />
      </Card>

      <Card style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <T size={12} color={C.muted}>Вес тела</T>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <T w="bold" size={28}>{data.weight.current !== null ? num(data.weight.current, 1) : '—'} <T w="medium" size={14} color={C.muted}>кг</T></T>
              {data.weight.change ? <T w="semibold" size={13} color={data.weight.change < 0 ? C.green : C.orange}>{data.weight.change < 0 ? '▼' : '▲'} {num(Math.abs(data.weight.change), 1)} кг</T> : null}
            </View>
          </View>
          <IconButton label="Записать вес" size={36} onPress={() => setLogging(data.weight.current ?? 75)}><Icon name="plus" size={16} /></IconButton>
        </View>
        {logging !== null ? (
          <View style={st.logRow}>
            <IconButton size={36} onPress={() => setLogging(Math.round((logging - 0.1) * 10) / 10)}><Icon name="minus" size={16} /></IconButton>
            <T w="bold" size={22} style={{ minWidth: 80, textAlign: 'center' }}>{num(logging, 1)}</T>
            <IconButton size={36} onPress={() => setLogging(Math.round((logging + 0.1) * 10) / 10)}><Icon name="plus" size={16} /></IconButton>
            <GradientButton label="Сохранить" onPress={saveWeight} style={{ flex: 1 }} />
          </View>
        ) : null}
        <View style={{ marginTop: 10 }}>
          <AreaLine width={inner} height={110} values={data.weight.series.map((p) => p.value)} />
        </View>
      </Card>

      <SectionTitle title="Личные рекорды" />
      <Card padded={false}>
        {data.records.map((r, i) => (
          <View key={r.name} style={[st.record, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <T size={14} style={{ flex: 1 }}>{r.name}</T>
            <T w="bold" size={15}>{r.value}</T>
            {r.delta ? <T w="semibold" size={12} color={C.green} style={{ width: 46, textAlign: 'right' }}>{r.delta}</T> : <View style={{ width: 46 }} />}
          </View>
        ))}
        {!data.records.length ? <T color={C.muted} style={{ padding: 16 }}>Рекорды появятся после первых тренировок.</T> : null}
      </Card>

      <SectionTitle title={monthName(data.calendar.month)} />
      <Card>
        <View style={{ flexDirection: 'row' }}>
          {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => <T key={d} size={11} color={C.muted} style={{ width: cell, textAlign: 'center', marginBottom: 6 }}>{d}</T>)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((d, i) => {
            const n = d ? counts.get(d) ?? 0 : 0;
            const isToday = d !== null && `${data.calendar.month}-${String(d).padStart(2, '0')}` === todayIso;
            return (
              <View key={i} style={{ width: cell, height: cell - 4, alignItems: 'center', justifyContent: 'center' }}>
                {d ? (
                  n ? (
                    <LinearGradient colors={n > 1 ? [C.magenta, C.violet] : [C.violet, C.purple]} style={[st.calDay, isToday && st.calToday]}>
                      <T w="semibold" size={12}>{d}</T>
                    </LinearGradient>
                  ) : (
                    <View style={[st.calDay, isToday && st.calToday]}><T size={12} color={C.muted}>{d}</T></View>
                  )
                ) : null}
              </View>
            );
          })}
        </View>
      </Card>

      <SectionTitle title="Достижения" />
      <View style={st.badges}>
        {data.achievements.map((a) => (
          <Card key={a.key} style={[st.badge, !a.earned && { opacity: 0.55 }]}>
            {a.earned ? (
              <LinearGradient colors={BADGE_COLORS[a.icon] ?? [C.magenta, C.violet]} style={st.badgeIcon}><Icon name={a.icon} size={22} /></LinearGradient>
            ) : (
              <View style={[st.badgeIcon, { backgroundColor: C.card2 }]}><Icon name={a.icon} size={22} color={C.faint} /></View>
            )}
            <T w="semibold" size={12} style={{ marginTop: 8, textAlign: 'center' }}>{a.title}</T>
            {!a.earned ? <T size={10} color={C.muted}>{num(a.progress, Number.isInteger(a.progress) ? 0 : 1)} / {num(a.target, Number.isInteger(a.target) ? 0 : 1)}</T> : <Badge label="получено" color={C.green} />}
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  seg: { flexDirection: 'row', padding: 4, borderRadius: R.pill, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, marginBottom: 14 },
  segItem: { flex: 1, height: 34, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' },
  segActive: { backgroundColor: C.magenta + '40' },
  strength: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 28, borderRadius: R.pill, backgroundColor: C.green + '1A' },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  record: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 50 },
  calDay: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  calToday: { borderWidth: 1.5, borderColor: '#fff' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { width: '31%', alignItems: 'center', padding: 12, gap: 4 } as any,
  badgeIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});

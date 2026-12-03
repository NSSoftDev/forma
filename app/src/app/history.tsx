import { useState } from 'react';
import { View } from 'react-native';

import { useApi } from '../api/client';
import type { SessionPage } from '../api/types';
import { BackHeader } from '../components/header';
import { Icon } from '../components/icons';
import { Card, GhostButton, Loading, Screen, T } from '../components/ui';
import { longDate, num } from '../format';
import { ACCENT, C } from '../theme';

const ICON: Record<string, string> = { strength: 'dumbbell', run: 'pulse', hiit: 'bolt', mobility: 'moon' };

export default function HistoryScreen() {
  const [limit, setLimit] = useState(20);
  const { data } = useApi<SessionPage>(`/sessions?limit=${limit}`);
  if (!data) return <Loading />;
  return (
    <Screen>
      <BackHeader title={`История · ${data.total}`} />
      <View style={{ gap: 8 }}>
        {data.items.map((s, i) => {
          const header = i === 0 || data.items[i - 1].date !== s.date ? longDate(s.date) : null;
          const color = ACCENT[s.kind]?.[0] ?? C.violet;
          return (
            <View key={s.id}>
              {header ? <T size={12} color={C.muted} style={{ marginTop: 10, marginBottom: 6 }}>{header}</T> : null}
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: color + '22' }}>
                  <Icon name={ICON[s.kind] ?? 'pulse'} size={17} color={color} />
                </View>
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={14}>{s.title}</T>
                  <T size={12} color={C.muted}>
                    {s.start_time} · {s.duration_min} мин{s.volume_kg ? ` · ${num(s.volume_kg)} кг объём` : ''}{s.distance_km ? ` · ${num(s.distance_km, 1)} км` : ''}
                  </T>
                </View>
                <T w="semibold" size={13} color="#D9D9E6">{num(s.kcal)} ккал</T>
              </Card>
            </View>
          );
        })}
      </View>
      {data.items.length < data.total ? <GhostButton label="Показать ещё" icon={<Icon name="plus" size={14} />} onPress={() => setLimit(limit + 20)} style={{ marginTop: 14 }} /> : null}
    </Screen>
  );
}

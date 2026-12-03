/**
 * Web presentation: on a wide browser window the app runs inside a phone frame next to a
 * short project description; on phones (and natively) it is simply full-screen.
 */
import { type ReactNode, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { IS_DEMO } from '../api/client';
import { C, R } from '../theme';
import { FrameCtx } from './insets';
import { Icon } from './icons';
import { T } from './ui';

function StatusBarMock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return (
    <View pointerEvents="none" style={st.status}>
      <T w="semibold" size={14}>{`${hh}:${mm}`}</T>
      <View style={st.island} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {[5, 7, 9, 11].map((h) => <View key={h} style={{ width: 3, height: h, borderRadius: 1, backgroundColor: C.text }} />)}
        <View style={st.battery}><View style={{ width: 15, height: 7, backgroundColor: C.text, borderRadius: 2 }} /></View>
      </View>
    </View>
  );
}

const STACK = ['React Native', 'Expo Router', 'Python', 'FastAPI', 'SQLAlchemy'];

export function PhoneFrame({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < 900) return <FrameCtx.Provider value={false}>{children}</FrameCtx.Provider>;
  const scale = Math.min(1, (height - 48) / 860);
  return (
    <View style={st.page}>
      <LinearGradient colors={['#2A0F2E', '#0B0B10', '#160B2B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[st.glow, { left: '8%', top: '10%', backgroundColor: C.magenta }]} />
      <View style={[st.glow, { right: '6%', bottom: '4%', backgroundColor: C.violet }]} />
      <View style={st.row}>
        <View style={st.info}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 22 }}>
            <LinearGradient colors={[C.magenta, C.violet]} style={st.logo}><Icon name="pulse" size={24} /></LinearGradient>
            <T w="bold" size={26}>Forma</T>
          </View>
          <T w="bold" size={40} style={{ lineHeight: 46, marginBottom: 16 }}>Фитнес-трекер{'\n'}с тренером в кармане</T>
          <T size={16} color={C.muted} style={{ lineHeight: 25, marginBottom: 22 }}>
            Кольца активности, программы тренировок, журнал подходов с таймером отдыха, прогресс и рекомендации,
            которые считает бэкенд по вашей истории: когда добавить вес, когда разгрузиться.
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 26 }}>
            {STACK.map((s) => <View key={s} style={st.tag}><T w="medium" size={12} color="#D9D9E6">{s}</T></View>)}
          </View>
          {IS_DEMO ? (
            <View style={st.note}>
              <Icon name="bolt" size={16} color={C.green} />
              <T size={13} color="#C9C9D6" style={{ flex: 1, lineHeight: 19 }}>
                Демо работает офлайн: тот же API, что у FastAPI-бэкенда, отвечает прямо в браузере. Данные сохраняются только у вас.
              </T>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
            <Pressable onPress={() => Linking.openURL('https://github.com/NSSoftDev/forma')} style={st.link}>
              <T w="semibold" size={13}>Код на GitHub</T>
            </Pressable>
            <Pressable onPress={() => Linking.openURL('https://nssoftdev.com/')} style={[st.link, { backgroundColor: 'transparent' }]}>
              <T w="medium" size={13} color={C.muted}>nssoftdev.com</T>
            </Pressable>
          </View>
        </View>
        <View style={{ width: 400 * scale, height: 860 * scale }}>
          <View style={[st.phone, { transform: [{ scale }], transformOrigin: 'top left' } as any]}>
            <View style={st.screen}>
              <FrameCtx.Provider value={true}>{children}</FrameCtx.Provider>
              <StatusBarMock />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: C.bg },
  glow: { position: 'absolute', width: 420, height: 420, borderRadius: 210, opacity: 0.16, filter: 'blur(90px)' } as any,
  row: { flexDirection: 'row', alignItems: 'center', gap: 72, paddingHorizontal: 40 },
  info: { width: 470 },
  logo: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tag: { paddingHorizontal: 12, height: 30, borderRadius: R.pill, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  note: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 14, borderRadius: R.md, backgroundColor: 'rgba(0,229,153,0.07)', borderWidth: 1, borderColor: 'rgba(0,229,153,0.22)' },
  link: { height: 40, paddingHorizontal: 18, borderRadius: R.pill, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  phone: { width: 400, height: 860, borderRadius: 58, padding: 10, backgroundColor: '#050507', borderWidth: 1.5, borderColor: '#2B2B36',
    boxShadow: '0 40px 120px rgba(138,43,226,0.35), 0 0 0 8px rgba(255,255,255,0.02)' } as any,
  screen: { flex: 1, borderRadius: 48, overflow: 'hidden', backgroundColor: C.bg },
  status: { position: 'absolute', top: 0, left: 0, right: 0, height: 46, backgroundColor: 'rgba(11,11,16,0.92)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 30, zIndex: 50 },
  island: { position: 'absolute', left: '50%', marginLeft: -55, top: 11, width: 110, height: 30, borderRadius: 16, backgroundColor: '#000' },
  battery: { width: 22, height: 11, borderRadius: 3, borderWidth: 1, borderColor: C.text, padding: 1, marginLeft: 3 },
});


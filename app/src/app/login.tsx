import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useAuth } from '../api/auth';
import { ApiError, API_URL } from '../api/client';
import { Icon } from '../components/icons';
import { Card, GradientButton, GhostButton, Screen, T } from '../components/ui';
import { C, F, R } from '../theme';

export default function LoginScreen() {
  const { signedIn, signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('demo@forma.app');
  const [password, setPassword] = useState('forma-demo');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (signedIn) return <Redirect href="/(tabs)" />;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'in') await signIn(email.trim(), password);
      else await signUp(name.trim(), email.trim(), password);
    } catch (e) {
      setError(e instanceof ApiError ? (e.status === 401 ? 'Неверный email или пароль' : e.status === 409 ? 'Этот email уже зарегистрирован' : e.message) : 'Сервер недоступен');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 40, marginBottom: 28, gap: 12 }}>
        <LinearGradient colors={[C.magenta, C.violet]} style={st.logo}><Icon name="pulse" size={32} /></LinearGradient>
        <T w="bold" size={30}>Forma</T>
        <T size={14} color={C.muted}>Тренировки, прогресс и тренер в кармане</T>
      </View>
      <Card style={{ gap: 12 }}>
        {mode === 'up' ? <TextInput style={st.input} placeholder="Имя" placeholderTextColor={C.faint} value={name} onChangeText={setName} /> : null}
        <TextInput style={st.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" placeholderTextColor={C.faint} value={email} onChangeText={setEmail} />
        <TextInput style={st.input} placeholder="Пароль" secureTextEntry placeholderTextColor={C.faint} value={password} onChangeText={setPassword} />
        {error ? <T size={13} color={C.red}>{error}</T> : null}
        <GradientButton label={mode === 'in' ? 'Войти' : 'Создать аккаунт'} onPress={submit} disabled={busy} />
        <GhostButton label={mode === 'in' ? 'Нет аккаунта? Регистрация' : 'Уже есть аккаунт? Войти'} onPress={() => setMode(mode === 'in' ? 'up' : 'in')} />
      </Card>
      <T size={12} color={C.faint} style={{ textAlign: 'center', marginTop: 16 }}>API: {API_URL} · демо-аккаунт demo@forma.app / forma-demo</T>
    </Screen>
  );
}

const st = StyleSheet.create({
  logo: { width: 70, height: 70, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  input: { height: 48, borderRadius: R.md, paddingHorizontal: 14, backgroundColor: C.card2, color: C.text, fontFamily: F.regular, fontSize: 15, borderWidth: 1, borderColor: C.line },
});

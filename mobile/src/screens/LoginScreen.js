import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../store';
import { colors, font } from '../theme';
import { Banner, Btn, Card, Field, Icon, Screen } from '../ui';

export default function LoginScreen() {
  const { signIn, salon, bootError, refresh, server } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!email.trim() || !password) return setError('Informe seu e-mail e senha.');
    setBusy(true); setError('');
    try { await signIn(email.trim().toLowerCase(), password); }
    catch (e) { setError(e.message || 'Não foi possível entrar.'); }
    finally { setBusy(false); }
  }

  return (
    <Screen style={{ paddingHorizontal: 22, justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', marginTop: 18, marginBottom: 30 }}>
        <LinearGradient colors={['#392A13', '#21190F']} style={{ width: 86, height: 86, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.goldLine }}>
          <Text style={{ fontSize: 34, fontWeight: '900', color: colors.goldBright, letterSpacing: -2 }}>B</Text>
          <View style={{ position: 'absolute', bottom: 14, width: 34, height: 2, backgroundColor: colors.gold, borderRadius: 2 }} />
        </LinearGradient>
        <Text style={{ ...font.h1, fontSize: 27, marginTop: 17, letterSpacing: 1.2 }}>BRUNO SOUZA</Text>
        <Text style={[font.small, { marginTop: 5, letterSpacing: 1.2 }]}>BARBEARIA · STUDIO DE QUÍMICA</Text>
      </View>
      <Card style={{ padding: 20 }}>
        <Text style={font.h2}>Acesso da equipe</Text>
        <Text style={[font.small, { marginTop: 4, marginBottom: 20 }]}>Entre para gerenciar agenda, clientes e valores.</Text>
        {bootError === 'offline' ? <Banner tone="warn" title="Servidor indisponível">Confira se o servidor está ligado e na mesma rede Wi-Fi.</Banner> : null}
        {error ? <Banner tone="danger" title="Não foi possível entrar">{error}</Banner> : null}
        <Field label="E-mail" value={email} onChangeText={setEmail} placeholder="equipe@brunosouza.com.br" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="next" />
        <Field label="Senha" value={password} onChangeText={setPassword} placeholder="Sua senha" secureTextEntry onSubmitEditing={submit} returnKeyType="go" />
        <Btn label="Entrar" onPress={submit} loading={busy} icon="user" style={{ marginTop: 5 }} />
        <Text style={{ color: colors.textMute, fontSize: 11.5, textAlign: 'center', marginTop: 15 }}>Conectando em {server}</Text>
        <Btn label="Testar conexão" variant="ghost" size="sm" onPress={() => refresh().then(() => Alert.alert('Conectado', 'Servidor da barbearia respondeu normalmente.')).catch((e) => Alert.alert('Sem conexão', e.message))} style={{ marginTop: 10 }} />
      </Card>
      <Text style={{ color: colors.textMute, fontSize: 11, textAlign: 'center', marginTop: 20 }}>{salon.address || 'Barbearia'}</Text>
    </Screen>
  );
}






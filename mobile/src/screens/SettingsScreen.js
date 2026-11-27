import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useApp } from '../store';
import api from '../api';
import { colors, font } from '../theme';
import { Banner, Btn, Card, Divider, Field, Header, KeyValue, SectionTitle, Sheet, Screen } from '../ui';

export default function SettingsScreen({navigation}) {
  const {user,salon,server,booking,changeServer,signOut,refresh}=useApp();
  const [url,setUrl]=useState(server);
  const [busy,setBusy]=useState(false);
  const [passwordOpen,setPasswordOpen]=useState(false);
  const [oldPass,setOldPass]=useState(''); const [newPass,setNewPass]=useState(''); const [confirm,setConfirm]=useState('');
  const [passBusy,setPassBusy]=useState(false);
  async function saveServer(){setBusy(true);try{const clean=await changeServer(url);Alert.alert('Conexão atualizada',`Servidor configurado em ${clean}`);}catch(e){Alert.alert('Não foi possível conectar',e.message);}finally{setBusy(false);}}
  async function savePassword(){if(!oldPass||newPass.length<8)return Alert.alert('Senha inválida','Informe a senha atual e uma nova senha com pelo menos 8 caracteres.');if(newPass!==confirm)return Alert.alert('Senhas diferentes','A confirmação não corresponde à nova senha.');setPassBusy(true);try{await api.changePassword(oldPass,newPass);setPasswordOpen(false);setOldPass('');setNewPass('');setConfirm('');Alert.alert('Senha alterada','Sua senha foi atualizada.');}catch(e){Alert.alert('Erro',e.message);}finally{setPassBusy(false);}}
  function logout(){Alert.alert('Sair da conta?', 'Você precisará entrar novamente para acessar os dados da equipe.',[{text:'Cancelar',style:'cancel'},{text:'Sair',style:'destructive',onPress:signOut}]);}

  return <Screen>
    <Header title="Configurações" subtitle="Conta e conexão do sistema" />
    <SectionTitle title="Conta" />
    <Card><KeyValue k="Nome" v={user?.name||'—'}/><KeyValue k="E-mail" v={user?.email||'—'}/><KeyValue k="Perfil" v={user?.role||'—'}/></Card>
    <Btn label="Alterar senha" variant="ghost" onPress={()=>setPasswordOpen(true)} style={{marginTop:10}} />
    <SectionTitle title="Servidor da barbearia" />
    <Card><Text style={[font.small,{lineHeight:18,marginBottom:12}]}>O celular e o computador que executa a API devem estar na mesma rede. Digite o endereço IP local do computador servidor.</Text><Field label="Endereço da API" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="http://192.168.0.100:4000" hint="Ex.: 192.168.0.100:4000 · a porta padrão é 4000"/><Btn label="Salvar e testar conexão" onPress={saveServer} loading={busy}/></Card>
    <SectionTitle title="Sobre a barbearia" />
    <Card><Text style={font.h3}>{salon.name}</Text><Text style={[font.small,{marginTop:4}]}>{salon.tagline}</Text><Divider/><KeyValue k="Telefone" v={salon.phone||'—'}/><KeyValue k="Endereço" v={salon.address||'—'}/><KeyValue k="Instagram" v={salon.instagram||'—'}/><KeyValue k="E-mail" v={salon.email||'—'}/></Card>
    <SectionTitle title="Agendamento" />
    <Card><KeyValue k="Antecedência mínima" v={`${Math.round((booking?.minAdvanceMin||30)/60*10)/10} h`}/><KeyValue k="Limite de dias" v={`${booking?.maxDaysAhead||45} dias`}/><KeyValue k="Cancelamento" v={`${booking?.cancelCutoffHours||3} h antes`}/></Card>
    <Btn label="Atualizar dados" variant="soft" onPress={()=>refresh().then(()=>Alert.alert('Atualizado','Dados sincronizados.')).catch(e=>Alert.alert('Erro',e.message))} style={{marginTop:14}} />
    <Btn label="Sair da conta" variant="danger" onPress={logout} style={{marginTop:10}} />
    <Text style={{color:colors.textMute,fontSize:11,textAlign:'center',marginTop:20}}>BRUNO SOUZA BARBEARIA · App móvel · v1.0.0</Text>
    <Sheet visible={passwordOpen} onClose={()=>setPasswordOpen(false)} title="Alterar senha"><Field label="Senha atual" value={oldPass} onChangeText={setOldPass} secureTextEntry/><Field label="Nova senha" value={newPass} onChangeText={setNewPass} secureTextEntry hint="Mínimo de 8 caracteres"/><Field label="Confirmar senha nova" value={confirm} onChangeText={setConfirm} secureTextEntry/><Btn label="Atualizar senha" onPress={savePassword} loading={passBusy}/></Sheet>
  </Screen>;
}



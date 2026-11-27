import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api';
import { brl, dateOf, hm, labelDate, STATUS } from '../format';
import { colors, font } from '../theme';
import { Avatar, Banner, Card, Divider, Empty, Field, Header, Icon, IconBtn, Row, Screen, SectionTitle, Sheet, Stat } from '../ui';

export default function CustomersScreen() {
  const [query,setQuery]=useState('');
  const [rows,setRows]=useState([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [selected,setSelected]=useState(null);
  const [detail,setDetail]=useState(null);
  const [detailBusy,setDetailBusy]=useState(false);

  const load=useCallback(async(q=query)=>{setBusy(true);setError('');try{const out=await api.customers(q.trim());setRows(out.data||[]);}catch(e){setError(e.message);}finally{setBusy(false);}},[query]);
  useFocusEffect(useCallback(()=>{load();},[]));
  async function open(c){setSelected(c);setDetail(null);setDetailBusy(true);try{const out=await api.customer(c.id);setDetail(out.data);}catch(e){setError(e.message);}finally{setDetailBusy(false);}}

  return <Screen>
    <Header title="Clientes" subtitle="Busca, ficha e histórico de visitas" right={<Text style={{color:colors.goldBright,fontWeight:'800'}}>{rows.length}</Text>} />
    <Field value={query} onChangeText={setQuery} placeholder="Buscar por nome ou telefone" returnKeyType="search" onSubmitEditing={()=>load(query)} autoCapitalize="none" />
    {error?<Banner tone="danger" title="Erro ao carregar clientes">{error}</Banner>:null}
    <SectionTitle title={`Resultados · ${rows.length}`} right={busy?<ActivityIndicator color={colors.gold}/>:<IconBtn name="search" color={colors.gold} onPress={()=>load(query)}/>} />
    {rows.length===0&&!busy?<Card><Empty title="Nenhum cliente encontrado" sub="Tente buscar pelo nome ou telefone completo." icon="users"/></Card>:rows.map(c=><Card key={c.id} onPress={()=>open(c)} style={{marginBottom:8,padding:12}}>
      <Row justify="flex-start" gap={11}><Avatar name={c.name} size={42}/><View style={{flex:1}}><Text style={font.h3}>{c.name}</Text><Text style={[font.small,{marginTop:3}]}>{c.phone}</Text></View><Icon name="plus" size={14} color={colors.textMute}/></Row>
      <Divider style={{marginVertical:9}}/><Row><Text style={{color:colors.textMute,fontSize:11.5}}>{c.total_visits||0} visitas · {c.last_visit?`última ${labelDate(dateOf(c.last_visit))}`:'sem histórico'}</Text><Text style={{color:colors.goldBright,fontSize:12,fontWeight:'800'}}>{brl(c.spent_cents)}</Text></Row>
      {c.chemical_safety?<Text style={{color:colors.chemical,fontSize:11,marginTop:7}}>⚠ Alerta químico registrado</Text>:null}
    </Card>)}
    <Sheet visible={!!selected} onClose={()=>{setSelected(null);setDetail(null);}} title={selected?.name||'Ficha do cliente'} maxHeight="90%">
      {detailBusy?<ActivityIndicator color={colors.gold} style={{padding:30}}/>:detail?<>
        <Row justify="flex-start" gap={12}><Avatar name={detail.name} size={54}/><View style={{flex:1}}><Text style={font.h2}>{detail.name}</Text><Text style={[font.small,{marginTop:4}]}>{detail.phone}</Text>{detail.email?<Text style={[font.small,{marginTop:2}]}>{detail.email}</Text>:null}</View></Row>
        <Row style={{marginTop:15}} gap={8}><Stat label="Visitas" value={detail.stats?.visits||0} icon="calendar"/><Stat label="Total gasto" value={brl(detail.stats?.spent_cents)} icon="cash" tone="ok"/></Row>
        <SectionTitle title="Preferências e notas"/>
        <Card><Text style={font.small}>{detail.notes||'Nenhuma observação cadastrada.'}</Text></Card>
        {detail.chemical_safety?<><SectionTitle title="Segurança química"/><Banner tone="chemical" title="Alerta no cadastro">{detail.chemical_safety}</Banner></>:null}
        <SectionTitle title={`Histórico · ${(detail.history||[]).length}`}/>
        {(detail.history||[]).map(a=><Card key={a.id} style={{marginBottom:7,padding:11}}><Row><View style={{flex:1}}><Text style={font.h3}>{dateOf(a.starts_at).split('-').reverse().join('/')} · {hm(a.starts_at)}</Text><Text style={[font.small,{marginTop:3}]}>{a.services}</Text><Text style={{color:colors.textMute,fontSize:11,marginTop:3}}>{a.staff_name}</Text></View><View style={{alignItems:'flex-end'}}><Text style={font.price}>{brl(a.total_cents)}</Text><Text style={{color:colors.textMute,fontSize:10,marginTop:4}}>{STATUS[a.status]?.label||a.status}</Text></View></Row></Card>)}
      </>:null}
    </Sheet>
  </Screen>;
}



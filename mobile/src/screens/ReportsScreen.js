import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api';
import { useApp } from '../store';
import { addDays, brl, brlShort, today } from '../format';
import { colors, font } from '../theme';
import { Banner, Card, Divider, Empty, Header, IconBtn, Row, Screen, SectionTitle, Stat } from '../ui';

export default function ReportsScreen({navigation}) {
  const {user}=useApp();
  const [summary,setSummary]=useState(null);
  const [day,setDay]=useState(null);
  const [occupancy,setOccupancy]=useState([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const from=addDays(today(),-29), to=today();
  const load=useCallback(async()=>{setBusy(true);setError('');try{const [s,d,o]=await Promise.all([api.summary({from,to}),api.dayReport(to),api.occupancy({from,to})]);setSummary(s);setDay(d);setOccupancy(o.data||[]);}catch(e){setError(e.message);}finally{setBusy(false);}},[from,to]);
  useFocusEffect(useCallback(()=>{load();},[load]));
  const totals=summary?.totals||{};
  const categories=summary?.by_category||[];
  const maxCat=Math.max(1,...categories.map(x=>Number(x.total_cents)||0));
  const maxStaff=Math.max(1,...occupancy.map(x=>Number(x.booked_min)||0));

  return <Screen onRefresh={load} refreshing={busy}>
    <Header title="Visão geral" subtitle="Desempenho dos últimos 30 dias" right={<IconBtn name="gear" color={colors.gold} onPress={()=>navigation.navigate('Configuracoes')}/>} />
    {error?<Banner tone="danger" title="Relatórios indisponíveis">{error}</Banner>:null}
    <Row style={{marginTop:5}} gap={8}><Stat label="Faturamento" value={brlShort(totals.revenue_cents)} sub={`${totals.done||0} atendimentos concluídos`} tone="ok" icon="cash"/><Stat label="Ticket médio" value={brl(totals.average_ticket_cents)} sub="por atendimento concluído" tone="gold" icon="chart"/></Row>
    <Row style={{marginTop:8}} gap={8}><Stat label="Agendamentos" value={totals.appts||0} sub={`${totals.pending||0} pendentes`} tone="info" icon="calendar"/><Stat label="Químicos" value={`${summary?.chemical?.share_pct??0}%`} sub={`${brlShort(summary?.chemical?.revenue_cents)} de receita`} tone="chemical" icon="alert"/></Row>
    <SectionTitle title="Hoje" />
    {day?<Card><Row><View><Text style={font.label}>AGENDA</Text><Text style={{fontSize:21,fontWeight:'900',color:colors.goldBright,marginTop:5}}>{day.count||0} horários</Text></View><View style={{alignItems:'flex-end'}}><Text style={font.label}>ENTRADAS</Text><Text style={{fontSize:19,fontWeight:'900',color:colors.ok,marginTop:5}}>{brl(day.revenue_cents)}</Text></View></Row><Divider/><Row><Text style={font.small}>Pendente / a receber</Text><Text style={{color:colors.warn,fontWeight:'800'}}>{brl(day.pending_cents||day.unpaid_cents)}</Text></Row></Card>:<Card><Empty title="Carregando resumo"/></Card>}
    <SectionTitle title="Receita por categoria" />
    {categories.length? <Card>{categories.map((c,i)=>{const n=Number(c.total_cents)||0;const chemical=!!Number(c.is_chemical);return <View key={c.slug||i} style={{marginBottom:i===categories.length-1?0:15}}><Row style={{marginBottom:7}}><Text style={font.h3}>{c.category}</Text><Text style={{color:chemical?colors.chemical:colors.goldBright,fontWeight:'800'}}>{brl(n)}</Text></Row><View style={{height:7,borderRadius:7,backgroundColor:colors.bgDeep,overflow:'hidden'}}><View style={{height:7,width:`${Math.max(3,n/maxCat*100)}%`,backgroundColor:chemical?colors.chemical:colors.gold,borderRadius:7}}/></View><Text style={{color:colors.textMute,fontSize:11,marginTop:4}}>{c.qty} serviços</Text></View>;})}</Card>:<Card><Empty title="Sem dados no período"/></Card>}
    <SectionTitle title="Equipe · ocupação" />
    {occupancy.length?<Card>{occupancy.map((s,i)=>{const pct=Math.round(Number(s.booked_min||0)/maxStaff*100);return <View key={s.staff_id} style={{marginBottom:i===occupancy.length-1?0:15}}><Row style={{marginBottom:6}}><Text style={font.h3}>{s.name}</Text><Text style={{color:colors.textDim,fontSize:12,fontWeight:'700'}}>{s.count} horários</Text></Row><View style={{height:7,borderRadius:7,backgroundColor:colors.bgDeep,overflow:'hidden'}}><View style={{height:7,width:`${Math.max(pct,3)}%`,backgroundColor:s.color||colors.gold,borderRadius:7}}/></View><Text style={{color:colors.textMute,fontSize:11,marginTop:4}}>{Math.floor((s.booked_min||0)/60)}h agendadas · {Number(s.occupancy_pct||0)}% ocupação</Text></View>;})}</Card>:<Card><Empty title="Sem horários"/></Card>}
    <SectionTitle title="Indicadores do período" />
    <Card><Row><Text style={font.small}>Comissões</Text><Text style={font.h3}>{brl(totals.commission_cents)}</Text></Row><Divider/><Row><Text style={font.small}>Taxa de faltas/cancelamentos</Text><Text style={{color:colors.warn,fontWeight:'800'}}>{totals.loss_rate||0}%</Text></Row><Divider/><Row><Text style={font.small}>Receita líquida estimada</Text><Text style={{color:colors.ok,fontWeight:'900'}}>{brl(totals.net_cents)}</Text></Row></Card>
    {summary?.top_customers?.length?<><SectionTitle title="Clientes mais frequentes"/><Card>{summary.top_customers.slice(0,5).map((c,i)=><View key={c.id}><Row style={{paddingVertical:7}}><View style={{flexDirection:'row',alignItems:'center',gap:9,flex:1}}><Text style={{color:colors.gold,fontWeight:'900',width:18}}>{i+1}</Text><Text style={[font.body,{flex:1}]} numberOfLines={1}>{c.name}</Text></View><Text style={{color:colors.textMute,fontSize:11}}>{c.visits} visitas</Text></Row>{i<4?<Divider style={{marginVertical:0}}/>:null}</View>)}</Card></>:null}
    <Text style={{color:colors.textMute,fontSize:11,textAlign:'center',marginTop:14}}>Relatório de {from.split('-').reverse().join('/')} a {to.split('-').reverse().join('/')}</Text>
  </Screen>;
}



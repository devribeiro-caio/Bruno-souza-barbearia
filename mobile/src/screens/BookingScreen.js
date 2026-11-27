import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import api from '../api';
import { useApp } from '../store';
import { addDays, brl, dur, labelDate, maskPhone, today } from '../format';
import { colors, font } from '../theme';
import { Avatar, Banner, Btn, Card, Chip, Divider, Empty, Field, Header, Icon, Row, Screen, SectionTitle } from '../ui';

const STEPS = ['Serviços', 'Profissional', 'Horário', 'Cliente'];

export default function BookingScreen() {
  const { services, categories, staff, booking, refresh } = useApp();
  const [step, setStep] = useState(0);
  const [selectedServices, setSelectedServices] = useState([]);
  const [staffId, setStaffId] = useState(null);
  const [date, setDate] = useState(today());
  const [slots, setSlots] = useState([]);
  const [slot, setSlot] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  const selected = useMemo(() => selectedServices.map((id) => services.find((s) => Number(s.id) === Number(id))).filter(Boolean), [selectedServices, services]);
  const total = selected.reduce((n,s)=>n+Number(s.effective_price_cents ?? s.price_cents ?? 0),0);
  const duration = selected.reduce((n,s)=>n+Number(s.duration_min||0),0);
  const dates = Array.from({length:14},(_,i)=>addDays(today(),i));

  function toggleService(id) {
    setError(''); setSlot(null);
    setSelectedServices((current) => current.includes(Number(id)) ? current.filter((x)=>x!==Number(id)) : current.length >= 8 ? current : [...current,Number(id)]);
  }

  async function findSlots(nextDate=date,nextStaff=staffId) {
    if (!nextStaff || !selectedServices.length) return;
    setLoadingSlots(true); setError(''); setSlots([]); setSlot(null);
    try {
      const out = await api.availability({date:nextDate,staff_id:nextStaff,service_ids:selectedServices.join(',')});
      setSlots(out.slots || []);
      if (out.closed) setError('A barbearia está fechada nessa data. Escolha outro dia.');
    } catch (e) { setError(e.message); }
    finally { setLoadingSlots(false); }
  }

  function chooseStaff(id) { setStaffId(id); setSlot(null); setSlots([]); }
  function chooseDate(d) { setDate(d); setSlot(null); setSlots([]); }
  function continueFromStaff() { if (!staffId) return setError('Escolha um profissional.'); findSlots(date,staffId); setStep(2); }

  async function submit() {
    if (!name.trim()) return setError('Informe o nome do cliente.');
    if (phone.replace(/\D/g,'').length < 10) return setError('Informe um telefone válido com DDD.');
    if (!slot) return setError('Escolha um horário disponível.');
    setSubmitting(true); setError('');
    try {
      const out = await api.publicBooking({
        items:selectedServices.map((service_id)=>({service_id})),
        staff_id:Number(staffId), starts_at:`${date} ${slot.time}:00`,
        name:name.trim(), phone:phone.replace(/\D/g,''), email:email.trim() || undefined,
        notes:notes.trim() || undefined,
      });
      setResult(out.data); await refresh({quiet:true}).catch(()=>{});
    } catch (e) { setError(e.message); if (e.status===409) findSlots(date,staffId); }
    finally { setSubmitting(false); }
  }

  function reset() { setStep(0); setSelectedServices([]); setStaffId(null); setDate(today()); setSlots([]); setSlot(null); setResult(null); setName(''); setPhone(''); setEmail(''); setNotes(''); setError(''); }

  if (result) return <Screen>
    <Header title="Horário reservado" subtitle="Agendamento realizado com sucesso" />
    <View style={{alignItems:'center',paddingTop:36}}><View style={{width:76,height:76,borderRadius:38,backgroundColor:colors.okDim,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:colors.ok}}><Icon name="check" size={36} color={colors.ok}/></View>
      <Text style={{...font.h1,textAlign:'center',marginTop:20}}>Tudo certo, {result.customer_name?.split(' ')[0] || name.split(' ')[0]}!</Text>
      <Text style={[font.small,{textAlign:'center',marginTop:8}]}>Guarde o código para consultar ou confirmar o agendamento.</Text>
    </View>
    <Card style={{marginTop:24,alignItems:'center',padding:22,borderColor:colors.goldLine}}><Text style={font.label}>CÓDIGO DO AGENDAMENTO</Text><Text style={{color:colors.goldBright,fontSize:29,fontWeight:'900',letterSpacing:2,marginTop:8}}>{result.code}</Text><Divider/><Text style={font.h3}>{labelDate(date)} · {slot?.time}</Text><Text style={[font.small,{marginTop:5}]}>{result.staff_name}</Text><Text style={[font.price,{marginTop:13}]}>{brl(result.total_cents)}</Text></Card>
    <Btn label="Novo agendamento" onPress={reset} icon="plus" style={{marginTop:18}} />
    <Text style={[font.small,{textAlign:'center',marginTop:12}]}>O horário já foi confirmado pela barbearia.</Text>
  </Screen>;

  return <Screen>
    <Header title="Novo agendamento" subtitle="Escolha os serviços e reserve um horário" />
    <View style={{flexDirection:'row',alignItems:'center',marginBottom:14}}>{STEPS.map((label,i)=><React.Fragment key={label}><View style={{alignItems:'center',flex:1}}><View style={{width:28,height:28,borderRadius:14,backgroundColor:i<=step?colors.gold:colors.cardHi,borderWidth:1,borderColor:i<=step?colors.gold:colors.border,alignItems:'center',justifyContent:'center'}}><Text style={{fontWeight:'900',fontSize:12,color:i<=step?'#1A1408':colors.textMute}}>{i<step?'✓':i+1}</Text></View><Text style={{fontSize:9.5,color:i===step?colors.goldBright:colors.textMute,marginTop:4,fontWeight:'700'}}>{label}</Text></View>{i<STEPS.length-1?<View style={{height:1,flex:1,backgroundColor:i<step?colors.gold:colors.border,marginTop:-13}}/>:null}</React.Fragment>)}</View>
    {error ? <Banner tone="danger" title="Confira os dados">{error}</Banner> : null}

    {step===0 ? <>
      <Card style={{padding:12,marginBottom:4}}><Row><Text style={font.h3}>Serviços selecionados</Text><Text style={{color:colors.goldBright,fontWeight:'900'}}>{selected.length} · {brl(total)}</Text></Row><Text style={[font.small,{marginTop:3}]}>{selected.length?`${dur(duration)} de atendimento`:'Selecione um ou mais serviços'}</Text></Card>
      {categories.map((cat)=><View key={cat.slug}><SectionTitle title={cat.name} right={cat.is_chemical?<Text style={{color:colors.chemical,fontSize:11,fontWeight:'800'}}>QUÍMICA</Text>:null}/>{cat.items.map((s)=>{const active=selectedServices.includes(Number(s.id));return <Card key={s.id} onPress={()=>toggleService(s.id)} active={active} style={{marginBottom:8,padding:12}}><Row align="flex-start" gap={10}><View style={{width:23,height:23,borderRadius:7,borderWidth:1.5,borderColor:active?colors.gold:colors.border,backgroundColor:active?colors.goldDim:'transparent',alignItems:'center',justifyContent:'center'}}>{active?<Icon name="check" size={15} color={colors.goldBright}/>:null}</View><View style={{flex:1}}><Text style={font.h3}>{s.name}</Text>{s.description?<Text style={[font.small,{marginTop:3,lineHeight:17}]}>{s.description}</Text>:null}<Row style={{marginTop:8}}><Text style={[font.small,{color:colors.textMute}]}>{dur(s.duration_min)}</Text><Text style={font.price}>{brl(s.effective_price_cents ?? s.price_cents)}</Text></Row>{s.safety_note?<View style={{marginTop:7,padding:8,borderRadius:8,backgroundColor:colors.chemicalDim}}><Text style={{fontSize:11.5,color:'#D5C0F7',lineHeight:16}}>⚠ {s.safety_note}</Text></View>:null}</View></Row></Card>;})}</View>)}
      <Btn label="Escolher profissional" disabled={!selected.length} onPress={()=>{setError('');setStep(1);}} style={{marginTop:8}} />
    </> : null}

    {step===1 ? <>
      <SectionTitle title="Quem vai atender?" />
      {staff.map((s)=><Card key={s.id} onPress={()=>chooseStaff(Number(s.id))} active={staffId===Number(s.id)} style={{marginBottom:9,padding:13}}><Row justify="flex-start" gap={12}><Avatar name={s.name} color={s.color||colors.gold} size={46}/><View style={{flex:1}}><Text style={font.h3}>{s.name}</Text><Text style={[font.small,{marginTop:3}]}>{s.specialty || s.role}</Text></View>{staffId===Number(s.id)?<Icon name="check" size={20} color={colors.goldBright}/>:null}</Row></Card>)}
      <SectionTitle title="Data" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingBottom:6}}>{dates.map((d)=><Card key={d} onPress={()=>chooseDate(d)} active={date===d} style={{paddingVertical:10,paddingHorizontal:13,minWidth:66,alignItems:'center'}}><Text style={{color:colors.textMute,fontSize:10,fontWeight:'800',textTransform:'uppercase'}}>{labelDate(d).split(',')[0]}</Text><Text style={{fontSize:20,fontWeight:'900',color:date===d?colors.goldBright:colors.text,marginTop:3}}>{d.slice(8,10)}</Text><Text style={{color:colors.textMute,fontSize:10}}>{d.slice(5,7)}</Text></Card>)}</ScrollView>
      <Card style={{marginTop:12}}><Text style={font.h3}>Resumo</Text><Divider/>{selected.map((s)=><Row key={s.id} style={{paddingVertical:3}}><Text style={[font.small,{flex:1}]}>{s.name}</Text><Text style={font.small}>{brl(s.effective_price_cents ?? s.price_cents)}</Text></Row>)}<Divider/><Row><Text style={font.h3}>Total · {dur(duration)}</Text><Text style={font.price}>{brl(total)}</Text></Row></Card>
      <Row style={{marginTop:14}}><Btn label="Voltar" variant="soft" onPress={()=>{setStep(0);setError('');}} style={{flex:1}}/><Btn label="Ver horários" disabled={!staffId} onPress={continueFromStaff} style={{flex:1}} /></Row>
    </> : null}

    {step===2 ? <>
      <Card style={{marginBottom:12}}><Row><View style={{flex:1}}><Text style={font.h3}>{labelDate(date)}</Text><Text style={[font.small,{marginTop:4}]}>{staff.find(s=>Number(s.id)===Number(staffId))?.name} · {dur(duration)}</Text></View><Text style={font.price}>{brl(total)}</Text></Row></Card>
      <SectionTitle title="Horários disponíveis" right={<Btn label="Atualizar" variant="ghost" size="sm" onPress={()=>findSlots(date,staffId)} loading={loadingSlots}/>} />
      {loadingSlots?<Text style={[font.small,{textAlign:'center',padding:22}]}>Buscando horários...</Text>:slots.filter(s=>s.available).length===0?<Card><Empty title="Sem horários disponíveis" sub="Tente outra data ou escolha outro profissional." icon="clock"/></Card>:<View style={{flexDirection:'row',flexWrap:'wrap',gap:9}}>{slots.filter(s=>s.available).map((s)=><Chip key={s.time} label={s.time} active={slot?.time===s.time} onPress={()=>setSlot(s)} color={colors.gold} />)}</View>}
      <Text style={[font.small,{marginTop:12}]}>Mostrando somente horários compatíveis com a duração combinada dos serviços.</Text>
      <Row style={{marginTop:16}}><Btn label="Voltar" variant="soft" onPress={()=>{setStep(1);setError('');}} style={{flex:1}}/><Btn label="Informar cliente" disabled={!slot} onPress={()=>{setStep(3);setError('');}} style={{flex:1}}/></Row>
    </> : null}

    {step===3 ? <>
      <Card style={{marginBottom:14}}><Row><View style={{flex:1}}><Text style={font.h3}>{labelDate(date)} · {slot?.time}</Text><Text style={[font.small,{marginTop:4}]}>{staff.find(s=>Number(s.id)===Number(staffId))?.name} · {dur(duration)}</Text></View><Text style={font.price}>{brl(total)}</Text></Row></Card>
      <Field label="Nome completo" value={name} onChangeText={setName} placeholder="Nome do cliente" autoCapitalize="words" />
      <Field label="Celular / WhatsApp" value={phone} onChangeText={(v)=>setPhone(maskPhone(v))} placeholder="(11) 99999-9999" keyboardType="phone-pad" />
      <Field label="E-mail (opcional)" value={email} onChangeText={setEmail} placeholder="cliente@email.com" keyboardType="email-address" autoCapitalize="none" />
      <Field label="Observações (opcional)" value={notes} onChangeText={setNotes} placeholder="Preferências ou observações" multiline />
      {selected.some(s=>s.is_chemical)&&<Banner tone="chemical" title="Procedimento químico">Confirme teste de mecha e teste de sensibilidade conforme a ficha técnica antes do atendimento.</Banner>}
      <Text style={[font.small,{marginBottom:12}]}>Ao confirmar, o cliente será cadastrado automaticamente e receberá um código de referência.</Text>
      <Row><Btn label="Voltar" variant="soft" onPress={()=>{setStep(2);setError('');}} style={{flex:1}}/><Btn label="Confirmar reserva" onPress={submit} loading={submitting} style={{flex:1}}/></Row>
    </> : null}
  </Screen>;
}



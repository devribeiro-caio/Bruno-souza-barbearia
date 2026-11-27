import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api';
import { useApp } from '../store';
import { addDays, brl, dateOf, hm, labelDateLong, STATUS, today } from '../format';
import { colors, font } from '../theme';
import { Avatar, Badge, Banner, Btn, Card, Chip, Divider, Empty, Header, IconBtn, Row, Screen, SectionTitle, Sheet, Stat } from '../ui';

const FILTERS = ['todos', 'confirmado', 'pendente', 'concluido', 'cancelado', 'falta'];

export default function TodayScreen({ navigation }) {
  const { staff, refreshing, refresh } = useApp();
  const [date, setDate] = useState(today());
  const [filter, setFilter] = useState('todos');
  const [staffId, setStaffId] = useState(null);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try {
      const out = await api.agenda({ from: date, to: date, ...(staffId ? { staff_id: staffId } : {}) });
      setRows(out.appointments || []);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  }, [date, staffId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => rows.filter((x) => filter === 'todos' || x.status === filter).sort((a,b) => String(a.starts_at).localeCompare(String(b.starts_at))), [rows, filter]);
  const total = rows.filter((x) => !['cancelado','falta'].includes(x.status)).reduce((n,x) => n + Number(x.total_cents || 0), 0);
  const pending = rows.filter((x) => ['pendente','confirmado'].includes(x.status)).length;

  async function changeStatus(item, status) {
    const verb = status === 'concluido' ? 'concluir' : status === 'cancelado' ? 'cancelar' : status === 'falta' ? 'marcar falta' : 'confirmar';
    Alert.alert('Atualizar agendamento', `Deseja ${verb} ${item.customer_name}?`, [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Confirmar', onPress: async () => {
        try { await api.setStatus(item.id, status); setSelected(null); await load(); }
        catch (e) { Alert.alert('Erro', e.message); }
      } },
    ]);
  }

  return (
    <Screen onRefresh={load} refreshing={busy || refreshing}>
      <Header title="Agenda de hoje" subtitle={labelDateLong(date)} right={<IconBtn name="refresh" onPress={load} color={colors.gold} />} />
      {err ? <Banner tone="danger" title="Não foi possível carregar">{err}</Banner> : null}
      <Card style={{ padding: 12 }}>
        <Row>
          <IconBtn name="close" color={colors.textDim} onPress={() => setDate(addDays(date,-1))} />
          <View style={{ alignItems: 'center', flex: 1 }}><Text style={font.h3}>{date === today() ? 'Hoje' : labelDateLong(date)}</Text><Text style={[font.small,{marginTop:2}]}>{date}</Text></View>
          <IconBtn name="plus" color={colors.gold} onPress={() => setDate(addDays(date,1))} />
        </Row>
        {date !== today() ? <Btn label="Voltar para hoje" variant="ghost" size="sm" onPress={() => setDate(today())} style={{ marginTop: 10 }} /> : null}
      </Card>
      <Row style={{ marginTop: 12 }} gap={9}>
        <Stat label="Agendamentos" value={rows.length} sub={`${pending} próximos`} icon="calendar" />
        <Stat label="Previsto" value={brl(total)} sub="serviços não cancelados" tone="ok" icon="cash" />
      </Row>
      <SectionTitle title="Profissional" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        <Chip label="Todos" active={!staffId} onPress={() => setStaffId(null)} />
        {staff.map((s) => <Chip key={s.id} label={s.name.split(' ')[0]} active={staffId === s.id} color={s.color || colors.gold} onPress={() => setStaffId(staffId === s.id ? null : s.id)} />)}
      </View>
      <SectionTitle title="Status" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {FILTERS.map((f) => <Chip key={f} label={f === 'todos' ? 'Todos' : STATUS[f]?.label || f} active={filter === f} onPress={() => setFilter(f)} small />)}
      </View>
      <SectionTitle title={`Horários · ${filtered.length}`} right={<Btn label="Novo" size="sm" icon="plus" onPress={() => navigation.navigate('Agendar')} />} />
      {filtered.length === 0 ? <Card><Empty title={busy ? 'Carregando agenda' : 'Dia livre'} sub={filter !== 'todos' ? 'Nenhum agendamento com este status.' : 'Ainda não há horários reservados para esta data.'} /></Card> : filtered.map((a) => (
        <Card key={a.id} onPress={() => setSelected(a)} style={{ marginBottom: 9, padding: 12 }}>
          <Row align="flex-start" gap={11}>
            <View style={{ width: 55, alignItems: 'center', paddingTop: 2 }}><Text style={{ color: colors.goldBright, fontSize: 17, fontWeight: '900' }}>{a.time || hm(a.starts_at)}</Text><Text style={{ color: colors.textMute, fontSize: 11, marginTop: 3 }}>{a.duration_min} min</Text></View>
            <View style={{ width: 2, alignSelf: 'stretch', backgroundColor: a.staff_color || colors.gold, borderRadius: 2 }} />
            <View style={{ flex: 1 }}>
              <Row justify="flex-start" gap={8}><Avatar name={a.customer_name} size={32} color={a.staff_color || colors.gold} /><View style={{ flex: 1 }}><Text style={font.h3} numberOfLines={1}>{a.customer_name}</Text><Text style={[font.small,{marginTop:2}]} numberOfLines={1}>{a.items?.map((i)=>i.name).join(' + ') || a.staff_name}</Text></View></Row>
              <Row style={{ marginTop: 8 }}><Text style={{ color: colors.textMute, fontSize: 11.5 }}>{a.staff_name}</Text><Row gap={7}><Badge status={a.status} /><Text style={{ color: colors.goldBright, fontWeight: '800', fontSize: 13 }}>{brl(a.total_cents)}</Text></Row></Row>
            </View>
          </Row>
        </Card>
      ))}
      <Sheet visible={!!selected} onClose={() => setSelected(null)} title={selected?.customer_name || 'Agendamento'}>
        {selected ? <>
          <Row style={{ marginBottom: 12 }}><Badge status={selected.status} /><Text style={font.price}>{brl(selected.total_cents)}</Text></Row>
          <Text style={font.h3}>{selected.time || hm(selected.starts_at)} · {selected.duration_min} min</Text>
          <Text style={[font.small,{marginTop:5}]}>{selected.staff_name}</Text>
          <Divider />
          {(selected.items || []).map((it,i)=><Row key={i} style={{ paddingVertical: 5 }}><Text style={[font.body,{flex:1}]}>{it.name}{it.is_chemical?' · químico':''}</Text><Text style={font.small}>{brl(it.price_cents)}</Text></Row>)}
          {selected.customer_phone ? <Text style={[font.small,{marginTop:8}]}>Telefone: {selected.customer_phone}</Text> : null}
          {selected.notes ? <Text style={[font.small,{marginTop:8}]}>Obs.: {selected.notes}</Text> : null}
          <Divider />
          <View style={{ gap: 8 }}>
            {selected.status === 'pendente' ? <Btn label="Confirmar horário" variant="ok" icon="check" onPress={()=>changeStatus(selected,'confirmado')} /> : null}
            {['pendente','confirmado'].includes(selected.status) ? <Btn label="Concluir atendimento" variant="primary" onPress={()=>changeStatus(selected,'concluido')} /> : null}
            {['pendente','confirmado'].includes(selected.status) ? <Row gap={8}><Btn label="Marcar falta" variant="danger" onPress={()=>changeStatus(selected,'falta')} style={{flex:1}}/><Btn label="Cancelar" variant="soft" onPress={()=>changeStatus(selected,'cancelado')} style={{flex:1}}/></Row> : null}
          </View>
        </> : null}
      </Sheet>
    </Screen>
  );
}



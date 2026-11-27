import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import api from '../api';
import { useApp } from '../store';
import { brl, dur } from '../format';
import { colors, font } from '../theme';
import { Banner, Card, Chip, Divider, Field, Header, Icon, IconBtn, Row, Screen, SectionTitle, Sheet } from '../ui';

export default function PricesScreen() {
  const { categories, services, user, refresh } = useApp();
  const [filter, setFilter] = useState('todos');
  const [selected, setSelected] = useState(null);
  const [price, setPrice] = useState('');
  const [promo, setPromo] = useState('');
  const [saving, setSaving] = useState(false);
  const isManager = ['admin','gerente'].includes(user?.role);
  const cats = useMemo(()=>categories.filter(c=>filter==='todos'||c.slug===filter),[categories,filter]);

  function edit(s) { setSelected(s); setPrice((Number(s.price_cents||0)/100).toFixed(2).replace('.',',')); setPromo(s.promo_price_cents==null?'':(Number(s.promo_price_cents)/100).toFixed(2).replace('.',',')); }
  async function save() {
    const cents=Math.round(Number(String(price).replace(',','.'))*100);
    const promoCents=promo.trim()?Math.round(Number(String(promo).replace(',','.'))*100):null;
    if(!Number.isFinite(cents)||cents<0) return Alert.alert('Valor inválido','Informe um valor maior ou igual a zero.');
    if(promoCents!==null&&(!Number.isFinite(promoCents)||promoCents<0||promoCents>cents)) return Alert.alert('Promoção inválida','O preço promocional deve ser menor ou igual ao preço normal.');
    setSaving(true);
    try {
      await api.request(`/api/services/${selected.id}`,{method:'PUT',body:{price:cents,promo_price:promoCents}});
      await refresh({quiet:true}); setSelected(null); Alert.alert('Salvo','Preço atualizado no catálogo.');
    } catch(e) { Alert.alert('Não foi possível salvar',e.message); }
    finally { setSaving(false); }
  }

  return <Screen onRefresh={()=>refresh().catch(()=>{})} refreshing={false}>
    <Header title="Tabela de valores" subtitle={`${services.length} serviços · cortes, barba e química`} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8,paddingBottom:6}}>{[{slug:'todos',name:'Todos'},...categories.map(c=>({slug:c.slug,name:c.name}))].map(c=><Chip key={c.slug} label={c.name} active={filter===c.slug} onPress={()=>setFilter(c.slug)} small />)}</ScrollView>
    {cats.map((cat)=><View key={cat.slug}><SectionTitle title={cat.name} right={cat.is_chemical?<View style={{flexDirection:'row',alignItems:'center',gap:4}}><Icon name="alert" size={13} color={colors.chemical}/><Text style={{color:colors.chemical,fontSize:10.5,fontWeight:'800'}}>AVALIAÇÃO OBRIGATÓRIA</Text></View>:null}/>{cat.items.map(s=><Card key={s.id} style={{marginBottom:8,padding:13}}>
      <Row align="flex-start"><View style={{flex:1,paddingRight:10}}><Text style={font.h3}>{s.name}</Text>{s.description?<Text style={[font.small,{marginTop:4,lineHeight:17}]}>{s.description}</Text>:null}<Text style={{color:colors.textMute,fontSize:11.5,marginTop:7}}>{dur(s.duration_min)}{s.featured?' · Destaque':''}</Text></View><View style={{alignItems:'flex-end'}}>{s.promo_price_cents!=null?<><Text style={{color:colors.textMute,fontSize:11,textDecorationLine:'line-through'}}>{brl(s.price_cents)}</Text><Text style={font.price}>{brl(s.promo_price_cents)}</Text></>:<Text style={font.price}>{brl(s.price_cents)}</Text>}{isManager?<IconBtn name="gear" size={16} color={colors.textMute} onPress={()=>edit(s)}/>:null}</View></Row>
      {s.safety_note?<View style={{marginTop:9,backgroundColor:colors.chemicalDim,borderRadius:9,padding:9,flexDirection:'row',gap:8}}><Icon name="alert" size={14} color={colors.chemical}/><Text style={{color:'#D5C0F7',fontSize:11.5,flex:1,lineHeight:17}}>{s.safety_note}</Text></View>:null}
    </Card>)}</View>)}
    <Card style={{marginTop:10}}><Text style={font.h3}>Sobre os valores</Text><Text style={[font.small,{marginTop:6,lineHeight:18}]}>Os preços são definidos pela gestão da Bruno Souza. Procedimentos químicos podem variar após avaliação presencial, comprimento, volume e histórico do cabelo.</Text></Card>
    <Sheet visible={!!selected} onClose={()=>setSelected(null)} title="Editar preço">
      {selected?<><Text style={[font.small,{marginBottom:14}]}>{selected.name}</Text><Field label="Preço normal (R$)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0,00"/><Field label="Preço promocional (opcional)" value={promo} onChangeText={setPromo} keyboardType="decimal-pad" placeholder="Deixe vazio para remover"/><Banner tone="warn" title="Atenção">A alteração atualiza o valor público e novos agendamentos. Atendimentos existentes preservam o preço combinado.</Banner><Btn label="Salvar preço" onPress={save} loading={saving}/></>:null}
    </Sheet>
  </Screen>;
}




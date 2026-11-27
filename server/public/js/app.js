/* =============================================================
   BRUNO SOUZA BARBEARIA - Painel (app web: desktop e mobile)
   ============================================================= */
(function () {
  'use strict';
  const { brl, brlInput, parseBRL, esc, today, addDays, iso, labelDate, weekdayOf, hm, dur, initials, STATUS } = API;

  const S = {
    view: 'agenda',
    date: today(),
    user: null,
    salon: null,
    booking: null,
    services: [],
    categories: [],
    staff: [],
    agenda: null,
    mode: 'dia',
    filterStaff: '',
    svcCat: '',
    svcQ: '',
    repDays: 29,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const el = (tag, attrs = {}, html) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined) n.setAttribute(k, v); });
    if (html !== undefined) n.innerHTML = html;
    return n;
  };

  /* ---------------- toast ---------------- */
  function toast(msg, kind = '') {
    const box = el('div', { class: 'toast ' + kind }, esc(msg));
    $('#toasts').appendChild(box);
    setTimeout(() => { box.style.opacity = '0'; box.style.transition = '.3s'; setTimeout(() => box.remove(), 320); }, kind === 'err' ? 6000 : 3400);
  }
  const warn = (e) => toast(e && e.message ? e.message : String(e), 'err');

  /* ---------------- modal ---------------- */
  let onCloseModal = null;
  function modal(html, { wide = false, onClose } = {}) {
    const wrap = $('#modalWrap');
    $('#modal').className = 'modal' + (wide ? ' wide' : '');
    $('#modal').innerHTML = html;
    wrap.classList.add('on');
    onCloseModal = onClose || null;
    document.body.style.overflow = 'hidden';
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
    return $('#modal');
  }
  function closeModal() {
    $('#modalWrap').classList.remove('on');
    $('#modal').innerHTML = '';
    document.body.style.overflow = '';
    if (onCloseModal) { const f = onCloseModal; onCloseModal = null; f(); }
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#modalWrap').classList.contains('on')) closeModal(); });

  function modalShell(title, bodyHtml, footHtml = '') {
    return `<div class="modal-head"><h3>${esc(title)}</h3><div class="spacer"></div>
      <button class="x" data-close>&times;</button></div>
      <div class="modal-body">${bodyHtml}</div>
      ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}`;
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    if (!API.token()) return showLogin();
    try {
      const me = await API.get('/api/auth/me');
      S.user = me.user;
    } catch (err) {
      if (err.status === 401) return showLogin();
      $('#apiStatus').textContent = 'API offline';
      toast(err.message, 'err');
      return showLogin(true);
    }
    API.setUser(S.user);
    await enterApp();
  }

  function showLogin(keepForm = false) {
    $('#login').style.display = keepForm ? 'grid' : 'grid';
    $('#app').hidden = true;
    $('#loginBtn').disabled = false;
    $('#loginBtn').innerHTML = 'Entrar';
  }

  function showApp() { $('#login').style.display = 'none'; $('#app').hidden = false; }

  async function enterApp() {
    showApp();
    $('#userName').textContent = S.user.name;
    $('#userRole').textContent = S.user.staff_name ? `${S.user.role} · ${S.user.staff_name}` : S.user.role;
    $('#userAv').textContent = initials(S.user.name);
    try {
      const b = await API.get('/api/bootstrap');
      S.salon = b.salon; S.booking = b.booking; S.services = b.services; S.staff = b.staff;
      $('#brandSub').textContent = b.salon.tagline || 'Painel';
      document.title = `${b.salon.name} — Painel`;
      $('#apiStatus').textContent = `${b.services.length} serviços · ${b.staff.length} profissionais`;
    } catch (err) { $('#apiStatus').textContent = 'sem dados'; warn(err); }
    try { S.categories = (await API.get('/api/categories')).data; } catch (_) { S.categories = []; }
    buildNav();
    const saved = location.hash.replace('#', '');
    go(VIEWS.some((v) => v.id === saved) ? saved : 'agenda');
  }

  /* ---------------- navegacao ---------------- */
  const VIEWS = [
    { id: 'agenda', label: 'Agenda', icon: '📅', perm: () => true },
    { id: 'servicos', label: 'Valores', icon: '✂️', perm: () => true },
    { id: 'clientes', label: 'Clientes', icon: '👤', perm: () => ['admin', 'gerente', 'barbeiro', 'recepcionista'].includes(S.user?.role) },
    { id: 'relatorios', label: 'Relatórios', icon: '📊', perm: () => ['admin', 'gerente'].includes(S.user?.role) },
    { id: 'equipe', label: 'Equipe', icon: '🧑‍🔧', perm: () => ['admin', 'gerente'].includes(S.user?.role) },
    { id: 'config', label: 'Config', icon: '⚙️', perm: () => ['admin', 'gerente'].includes(S.user?.role) },
  ];

  function buildNav() {
    const allowed = VIEWS.filter((v) => v.perm());
    $('#nav').innerHTML = allowed.map((v) => `<button class="nav-btn" data-view="${v.id}"><span class="ic">${v.icon}</span>${v.label}</button>`).join('');
    $('#mobilebar').innerHTML = allowed.slice(0, 5).map((v) => `<button data-view="${v.id}"><span class="ic">${v.icon}</span>${v.label}</button>`).join('');
    [...$$('#nav .nav-btn'), ...$$('#mobilebar button')].forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
  }

  function go(view) {
    if (!VIEWS.some((v) => v.id === view)) view = 'agenda';
    S.view = view;
    location.hash = view;
    $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + view; });
    $$('#nav .nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $$('#mobilebar button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    const v = VIEWS.find((x) => x.id === view);
    $('#pageTitle').firstChild.textContent = v.label;
    $('#topActions').innerHTML = '';
    if (view === 'agenda') renderAgenda();
    if (view === 'servicos') renderServices();
    if (view === 'clientes') renderCustomers();
    if (view === 'relatorios') renderReports();
    if (view === 'equipe') renderStaff();
    if (view === 'config') renderConfig();
  }

  /* ---------------- helpers de dados ---------------- */
  const svcById = (id) => S.services.find((s) => Number(s.id) === Number(id));
  const staffById = (id) => S.staff.find((s) => Number(s.id) === Number(id));
  const priceOf = (s) => s.effective_price_cents;

  /* =============================================================
     AGENDA
     ============================================================= */
  async function renderAgenda() {
    const to = S.date;
    const from = S.mode === 'dia' ? S.date : addDays(S.date, -S.dateOffset());
    $('#pageSub').textContent = S.mode === 'dia' ? labelDate(S.date) : `${labelDate(from)} até ${labelDate(S.date)}`;
    renderDaybar();
    $('#pickDate').value = S.date;
    const sel = $('#filterStaff');
    if (sel.options.length <= 1) {
      S.staff.forEach((p) => sel.appendChild(el('option', { value: p.id }, p.name)));
    }
    sel.value = S.filterStaff;
    try {
      S.agenda = await API.get('/api/appointments/agenda', { from, to, staff_id: S.filterStaff });
    } catch (err) { warn(err); return; }
    renderAgendaKpis();
    const area = $('#agendaArea');
    if (S.mode === 'dia') area.innerHTML = viewByStaff(S.agenda);
    else if (S.mode === 'profissional') area.innerHTML = viewColumns(S.agenda);
    else area.innerHTML = viewList(S.agenda);
    bindAgenda();
  }
  function dateOffset() {
    const w = weekdayOf(S.date);
    return w === 0 ? 6 : w - 1; // volta ate segunda
  }

  function renderDaybar() {
    const bar = $('#daybar');
    const days = [];
    for (let i = -2; i < 12; i += 1) {
      const d = addDays(today(), i);
      const n = S.agenda ? S.agenda.appointments.filter((a) => a.date === d && a.status !== 'cancelado').length : 0;
      days.push(`<button class="daychip ${d === S.date ? 'on' : ''}" data-date="${d}">
        <span>${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][weekdayOf(d)]}</span>
        <b>${d.slice(8, 10)}</b>
        ${n ? `<span class="dot" style="width:auto;font-size:9.5px;opacity:.8">${n}</span>` : '<span class="dot"></span>'}
      </button>`);
    }
    bar.innerHTML = days.join('');
    $$('.daychip', bar).forEach((b) => b.addEventListener('click', () => { S.date = b.dataset.date; renderAgenda(); }));
  }

  function renderAgendaKpis() {
    const t = S.agenda.totals;
    $('#agendaKpis').innerHTML = `
      <div class="kpi"><div class="lbl">Hoje</div><div class="val">${t.count}</div><div class="delta">${t.pending} pendentes · ${t.confirmed} confirmados</div></div>
      <div class="kpi"><div class="lbl">Concluídos</div><div class="val">${t.done}</div><div class="delta">${t.cancelled} cancelados · ${t.noShow} faltas</div></div>
      <div class="kpi"><div class="lbl">Faturamento</div><div class="val gold">${brl(t.revenue_cents)}</div><div class="delta">químicos ${brl(t.chemical_cents)}</div></div>
      <div class="kpi"><div class="lbl">Comissões</div><div class="val">${brl(t.commission_cents)}</div><div class="delta">líquido ${brl(t.revenue_cents - t.commission_cents)}</div></div>`;
  }

  function apptCard(a) {
    const st = STATUS[a.status] || STATUS.pendente;
    return `<div class="appt st-${a.status} ${a.has_chemical ? 'chem' : ''}" data-id="${a.id}" title="${esc(a.items.map((i) => i.name).join(' + '))}">
      <div class="t">${a.time}–${a.endTime}</div>
      <div class="n">${esc(a.customer_name)}</div>
      <div class="s">${esc(a.items.map((i) => i.name).join(' + '))}</div>
      <div class="row" style="gap:5px;margin-top:4px">
        <span class="chip ${st.cls}" style="font-size:10px">${st.label}</span>
        <span class="spacer"></span><span class="p">${brl(a.total_cents)}</span>
      </div>
    </div>`;
  }

  function viewColumns() {
    const pros = S.filterStaff ? S.staff.filter((p) => String(p.id) === String(S.filterStaff)) : S.staff;
    return `<div class="agenda-cols">` + pros.map((p) => {
      const list = S.agenda.appointments.filter((a) => a.staff_id === p.id).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      const sum = list.filter((a) => a.status !== 'cancelado').reduce((s, a) => s + a.total_cents, 0);
      const mins = list.filter((a) => a.status !== 'cancelado').reduce((s, a) => s + a.duration_min, 0);
      return `<div class="pro-col">
        <div class="pro-head"><span class="pdot" style="background:${p.color}"></span>
          <div style="flex:1;min-width:0"><b>${esc(p.name)}</b><span>${list.length} · ${brl(sum)} · ${dur(mins)}</span></div>
        </div>
        <div class="pro-body">${list.length ? list.map(apptCard).join('') : '<div class="slot-empty">sem agendamentos</div>'}</div>
      </div>`;
    }).join('') + `</div>`;
  }
  const viewByStaff = () => viewColumns();

  function viewList() {
    const rows = S.agenda.appointments.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    if (!rows.length) return `<div class="empty"><div class="big">📅</div>Nenhum agendamento neste período.</div>`;
    return `<div class="card" style="overflow-x:auto">
      <table class="tbl"><thead><tr>
        <th>Data</th><th>Hora</th><th>Cliente</th><th>Serviços</th><th>Profissional</th><th>Status</th><th class="num">Valor</th>
      </tr></thead><tbody>
      ${rows.map((a) => `<tr data-id="${a.id}" style="cursor:pointer">
        <td class="nowrap">${a.date.slice(8, 10)}/${a.date.slice(5, 7)}</td>
        <td class="mono">${a.time}–${a.endTime}</td>
        <td><b>${esc(a.customer_name)}</b><div class="tiny muted">${esc(a.customer_phone)}</div></td>
        <td class="tiny">${esc(a.items.map((i) => i.name).join(' + '))}${a.has_chemical ? ' <span class="chip chem" style="font-size:9px">química</span>' : ''}</td>
        <td><span class="chip" style="background:${a.staff_color}22;color:${a.staff_color}">${esc(a.staff_name)}</span></td>
        <td><span class="chip ${(STATUS[a.status] || {}).cls}">${(STATUS[a.status] || {}).label}</span></td>
        <td class="num">${brl(a.total_cents)}</td>
      </tr>`).join('')}
      </tbody></table></div>`;
  }

  function bindAgenda() {
    $$('#agendaArea .appt').forEach((n) => n.addEventListener('click', () => openAppointment(Number(n.dataset.id))));
    $$('#agendaArea tr[data-id]').forEach((n) => n.addEventListener('click', () => openAppointment(Number(n.dataset.id))));
  }

  /* ---------------- ficha do agendamento ---------------- */
  async function openAppointment(id) {
    let a;
    try { a = await API.get('/api/appointments/' + id); } catch (err) { return warn(err); }
    const ap = a.data;
    const st = STATUS[ap.status] || {};
    modal(modalShell(`Agendamento ${esc(ap.code)}`, `
      <div class="row" style="justify-content:space-between;margin-bottom:14px">
        <div><b style="font-size:16px">${esc(ap.customer_name)}</b>
          <div class="muted tiny">${esc(ap.customer_phone)}${ap.customer_email ? ' · ' + esc(ap.customer_email) : ''}</div></div>
        <span class="chip ${st.cls}">${st.label}</span>
      </div>
      <div class="grid g2" style="margin-bottom:14px">
        <div class="field"><label>Profissional</label><div><span class="chip" style="background:${ap.staff_color}22;color:${ap.staff_color}">${esc(ap.staff_name)}</span></div></div>
        <div class="field"><label>Início</label><div>${labelDate(ap.starts_at.slice(0, 10))} · <b>${hm(ap.starts_at)}</b> às ${hm(ap.ends_at)} (${dur(ap.duration_min)})</div></div>
      </div>
      <div class="field"><label>Serviços</label>
        ${ap.items.map((i) => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)">
          <span style="flex:1">${esc(i.name)} ${i.is_chemical ? '<span class="chip chem" style="font-size:9px">química</span>' : ''}</span>
          <span class="mono muted tiny">${dur(i.duration_min)}</span><b>${brl(i.price_cents)}</b></div>`).join('')}
        <div class="row" style="justify-content:flex-end;margin-top:10px;gap:16px">
          <span class="muted">subtotal ${brl(ap.price_cents)}</span>
          ${ap.discount_cents ? `<span style="color:var(--ok)">desconto −${brl(ap.discount_cents)}</span>` : ''}
          ${ap.material_cents ? `<span class="muted">material ${brl(ap.material_cents)}</span>` : ''}
          <b style="font-size:17px;color:var(--gold-2)">${brl(ap.total_cents)}</b>
        </div>
      </div>
      ${ap.notes ? `<div class="field"><label>Observações</label><div class="muted">${esc(ap.notes)}</div></div>` : ''}
      <div class="field"><label>Pagamento</label>
        <div class="row"><span>${esc(ap.payment_method || 'Não informado')}</span>
          <span class="chip ${ap.paid ? 'ok' : 'muted'}">${ap.paid ? 'Recebido' : 'Pendente'}</span>
          <span class="chip muted">comissão ${brl(ap.commission_cents)}</span>
        </div>
      </div>`, `
      <button class="btn" id="btnMove">↔ Reagendar</button>
      <button class="btn" id="btnChem">🧪 Add. química</button>
      <div class="spacer" style="flex:1"></div>
      <button class="btn danger" id="btnCancel">Cancelar</button>
      <button class="btn" id="btnConfirm" ${ap.status === 'confirmado' ? 'disabled' : ''}>Confirmar</button>
      ${ap.payment_method === 'pix' && !ap.paid && S.user.role === 'admin' ? '<button class="btn" id="btnConfirmPix">Confirmar Pix recebido</button>' : ''}
      <button class="btn gold" id="btnDone">Concluir</button>
      <button class="btn ghost" data-close>Fechar</button>`), { wide: true });

    const save = async (patch, msg) => {
      try { await API.patch(`/api/appointments/${ap.id}/status`, patch); toast(msg, 'ok'); closeModal(); renderAgenda(); }
      catch (err) { warn(err); }
    };
    $('#btnDone').onclick = () => {
      save({ status: 'concluido' }, 'Serviço concluído e registrado no caixa');
    };
    const pixButton = $('#btnConfirmPix');
    if (pixButton) pixButton.onclick = async () => {
      try {
        await API.patch(`/api/appointments/${ap.id}/payment/confirm-pix`, {});
        toast('Recebimento Pix confirmado manualmente', 'ok'); closeModal(); renderAgenda();
      } catch (err) { warn(err); }
    };
    $('#btnConfirm').onclick = () => save({ status: 'confirmado' }, 'Agendamento confirmado');
    $('#btnCancel').onclick = async () => {
      const reason = prompt('Motivo do cancelamento (opcional):');
      if (reason === null) return;
      try { await API.patch(`/api/appointments/${ap.id}/status`, { status: 'cancelado', cancel_reason: reason }); toast('Cancelado', 'ok'); closeModal(); renderAgenda(); }
      catch (err) { warn(err); }
    };
    $('#btnMove').onclick = () => { closeModal(); bookingFlow({ edit: ap }); };
    $('#btnChem').onclick = () => { closeModal(); bookingFlow({ edit: ap, addChemical: true }); };
  }

  /* =============================================================
     NOVO AGENDAMENTO / EDICAO (wizard em 3 passos)
     ============================================================= */
  let B = null;
  function blankBooking(seed = {}) {
    return Object.assign({
      step: 1, items: [], staff_id: seed.staff_id || (S.user.staff_id || (S.staff[0] && S.staff[0].id) || 1),
      date: seed.date || today(), time: null, availability: null,
      customer: { name: '', phone: '', email: '' }, notes: '', discount_cents: 0,
      edit: seed.edit || null, addChemical: !!seed.addChemical, saving: false,
    }, seed.prefill || {});
  }

  const bookingTotal = () => B.items.reduce((s, id) => s + priceOf(svcById(id) || {}), 0);
  const bookingDur = () => B.items.reduce((s, id) => { const x = svcById(id); return s + (x ? x.duration_min : 0); }, 0);

  function bookingFlow(seed = {}) {
    B = blankBooking(seed);
    if (seed.edit) {
      B.items = seed.edit.items.map((i) => i.service_id).filter(Boolean);
      B.staff_id = seed.edit.staff_id;
      B.date = seed.edit.starts_at.slice(0, 10);
      B.time = hm(seed.edit.starts_at);
      B.step = 2;
      B.customer = { name: seed.edit.customer_name, phone: seed.edit.customer_phone };
    }
    if (seed.addChemical && !B.items.some((id) => (svcById(id) || {}).is_chemical)) {
      const chem = S.services.filter((s) => s.is_chemical && s.effective_price_cents > 0)[0];
      if (chem) B.items.push(chem.id);
    }
    drawBooking();
  }

  function drawBooking() {
    const steps = ['Serviços', 'Data e horário', 'Cliente e confirmação'];
    const body = `
      <div class="row" style="gap:6px;margin-bottom:16px">
        ${steps.map((s, i) => `<div class="chip ${B.step === i + 1 ? '' : 'muted'}" style="${B.step === i + 1 ? 'background:var(--gold);color:#1a1408' : ''} cursor:pointer" data-step="${i + 1}">${i + 1}. ${s}</div>`).join('')}
      </div>
      ${B.step === 1 ? stepServices() : B.step === 2 ? stepTime() : stepConfirm()}`;

    const foot = B.step === 1
      ? `<span class="muted tiny" style="margin-right:auto">${B.items.length} selecionado(s) · ${dur(bookingDur())} · <b>${brl(bookingTotal())}</b></span>
         <button class="btn ghost" data-close>Voltar</button>
         <button class="btn gold" id="bNext" ${B.items.length ? '' : 'disabled'}>Continuar →</button>`
      : B.step === 2
        ? `<button class="btn ghost" id="bBack">← Serviços</button><span class="spacer" style="flex:1"></span>
           ${B.time ? `<span class="chip ok" style="margin-right:auto">${labelDate(B.date)} · ${B.time}</span>` : ''}
           <button class="btn gold" id="bNext" ${B.time ? '' : 'disabled'}>Continuar →</button>`
        : `<button class="btn ghost" id="bBack">← Horário</button><span class="spacer" style="flex:1"></span>
           <button class="btn gold" id="bSave" ${B.saving ? 'disabled' : ''}>${B.edit ? 'Salvar alterações' : 'Confirmar agendamento'}</button>`;

    modal(modalShell(B.edit ? `Editar agendamento ${esc(B.edit.code || '')}` : 'Novo agendamento', body, foot), { wide: true });

    $$('#modal .chip[data-step]').forEach((c) => c.addEventListener('click', () => { const n = Number(c.dataset.step); if (n < B.step || (n === 2 && B.items.length) || (n === 3 && B.time)) { B.step = n; drawBooking(); } }));
    $$('#modal .svc-pick').forEach((n) => n.addEventListener('click', () => {
      const id = Number(n.dataset.id);
      const i = B.items.indexOf(id);
      i >= 0 ? B.items.splice(i, 1) : B.items.push(id);
      if (B.time) { B.time = null; B.availability = null; }
      drawBooking();
    }));
    $$('#modal .cat-tab').forEach((n) => n.addEventListener('click', () => { B.cat = n.dataset.cat; drawBooking(); }));
    const next = $('#bNext'); if (next) next.onclick = () => { B.step += 1; drawBooking(); };
    const back = $('#bBack'); if (back) back.onclick = () => { B.step -= 1; drawBooking(); };
    const save = $('#bSave'); if (save) save.onclick = submitBooking;

    if (B.step === 2) {
      $('#bDate').onchange = (e) => { B.date = e.target.value; B.time = null; loadSlots(); };
      $('#bStaff').onchange = (e) => { B.staff_id = Number(e.target.value); B.time = null; loadSlots(); };
      loadSlots();
    }
  }

  function stepServices() {
    const cats = [...new Set(S.services.map((s) => s.category_slug))];
    const sel = B.cat || cats[0];
    const list = S.services.filter((s) => s.category_slug === sel);
    return `
      <div class="row" style="margin-bottom:12px">
        ${cats.map((c) => {
          const cat = S.categories.find((x) => x.slug === c) || { name: c, color: '#c8963e' };
          const count = B.items.filter((id) => (svcById(id) || {}).category_slug === c).length;
          return `<button class="cat-tab btn sm ${c === sel ? 'gold' : ''}" data-cat="${c}">${esc(cat.name)}${count ? ` (${count})` : ''}</button>`;
        }).join('')}
      </div>
      <div class="pick-list">
        ${list.map((s) => {
          const on = B.items.includes(s.id);
          return `<div class="pick ${on ? 'on' : ''}" data-id="${s.id}">
            <div class="cb">${on ? '✓' : ''}</div>
            <div style="flex:1;min-width:0">
              <b>${esc(s.name)}</b> ${s.is_chemical ? '<span class="chip chem" style="font-size:9px">química</span>' : ''}
              <div class="meta">${dur(s.duration_min)}${s.featured ? ' · mais pedido' : ''}</div>
              ${s.safety_note && on ? `<div class="safety">🧪 ${esc(s.safety_note)}</div>` : ''}
            </div>
            <div style="text-align:right">
              ${s.promo_price_cents !== null && s.promo_price_cents !== undefined ? `<div class="tiny muted" style="text-decoration:line-through">${brl(s.price_cents)}</div>` : ''}
              <b style="color:var(--gold-2)">${brl(s.effective_price_cents)}</b>
            </div>
          </div>`;
        }).join('')}
      </div>`;
  }

  function stepTime() {
    const durTxt = dur(bookingDur()) || '—';
    return `
      <div class="row" style="margin-bottom:12px">
        <div class="field" style="flex:1;min-width:150px;margin:0">
          <label>Profissional</label>
          <select class="input" id="bStaff">
            ${S.staff.map((p) => `<option value="${p.id}" ${Number(p.id) === Number(B.staff_id) ? 'selected' : ''}>${esc(p.name)} · ${esc(p.role)}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="width:170px;margin:0">
          <label>Data</label>
          <input type="date" class="input" id="bDate" value="${B.date}" min="${today()}">
        </div>
        <div class="field" style="width:140px;margin:0">
          <label>Duração</label>
          <div class="chip" style="margin-top:6px">${durTxt}</div>
        </div>
      </div>
      <div class="row" style="margin-bottom:8px">
        ${[-1, 0, 1, 2, 3].map((i) => { const d = addDays(B.date, i); return `<button class="daychip ${d === B.date ? 'on' : ''}" data-d="${d}" style="padding:6px 10px"><span>${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][weekdayOf(d)]}</span><b>${d.slice(8, 10)}</b></button>`; }).join('')}
      </div>
      <div id="slotsArea"><div class="row"><span class="spin"></span><span class="muted tiny">carregando horários...</span></div></div>`;
  }

  async function loadSlots() {
    const area = $('#slotsArea');
    if (!area) return;
    area.innerHTML = '<div class="row"><span class="spin"></span><span class="muted tiny">carregando...</span></div>';
    try {
      const av = await API.get('/api/appointments/availability', {
        staff_id: B.staff_id, date: B.date, service_ids: B.items.join(','),
        ...(B.edit ? { exclude_id: B.edit.id } : {}),
      });
      B.availability = av;
      if (av.closed) { area.innerHTML = `<div class="empty"><div class="big">🚫</div>${esc(av.reason || 'Sem atendimento neste dia.')}</div>`; return; }
      const free = av.slots.filter((s) => s.available);
      area.innerHTML = `
        <div class="tiny muted" style="margin-bottom:8px">${esc(av.label)} · ${av.open}–${av.close} · <b style="color:var(--ok)">${free.length}</b> vagas livres</div>
        <div class="slots">${av.slots.map((s) => `<button class="slot ${B.time === s.time ? 'on' : ''}" data-t="${s.time}" ${s.available ? '' : 'disabled title="' + (s.reason || 'indisponível') + '"'}>${s.time}</button>`).join('')}</div>
        ${free.length === 0 ? '<div class="empty"><div class="big">⏰</div>Nenhum horário livre. Tente outra data ou outro profissional.</div>' : ''}`;
      $$('#slotsArea .slot').forEach((n) => n.addEventListener('click', () => {
        B.time = n.dataset.t;
        $$('#slotsArea .slot').forEach((x) => x.classList.toggle('on', x === n));
        drawBooking();
      }));
    } catch (err) { area.innerHTML = `<div class="empty">Erro ao carregar vagas: ${esc(err.message)}</div>`; }
  }

  function stepConfirm() {
    const c = B.customer;
    return `
      <div class="grid g2">
        <div class="field"><label>Nome do cliente *</label><input class="input" id="bName" value="${esc(c.name)}" placeholder="Nome completo"></div>
<div class="field"><label>Telefone / WhatsApp *</label><input class="input" id="bPhone" value="${esc(c.phone)}" placeholder="(00) 00000-0000"></div>
      </div>
      <div class="field"><label>E-mail</label><input class="input" id="bEmail" value="${esc(c.email || '')}" placeholder="opcional"></div>
      <div class="grid g2">
        <div class="field"><label>Desconto (R$)</label><input class="input" id="bDisc" value="${B.discount_cents ? brlInput(B.discount_cents) : ''}" placeholder="0,00"></div>
        <div class="field"><label>Observações</label><input class="input" id="bNotes" value="${esc(B.notes)}" placeholder="ex.: prefere máquina 2 nas laterais"></div>
      </div>
      <div class="card" style="background:var(--surface-2);margin:6px 0 0">
        <div class="row" style="gap:14px;align-items:flex-start">
          <div style="flex:1">
            <b>${esc(c.name || 'Cliente')}</b>
            <div class="tiny muted">${esc((staffById(B.staff_id) || {}).name || '')} · ${labelDate(B.date)} · <b>${B.time}</b> · ${dur(bookingDur())}</div>
            <ul class="tiny muted" style="margin:6px 0 0;padding-left:18px">
              ${B.items.map((id) => { const s = svcById(id); return s ? `<li>${esc(s.name)} — ${brl(s.effective_price_cents)}${s.is_chemical ? ' 🧪' : ''}</li>` : ''; }).join('')}
            </ul>
            ${B.items.some((id) => (svcById(id) || {}).is_chemical) ? '<div class="safety" style="margin-top:8px">🧪 Procedimento químico: confirme o teste de mecha/alergia na ficha do cliente.</div>' : ''}
          </div>
          <div style="text-align:right">
            <div class="tiny muted">subtotal ${brl(bookingTotal())}</div>
            ${B.discount_cents ? `<div class="tiny" style="color:var(--ok)">− ${brl(B.discount_cents)}</div>` : ''}
            <div style="font-size:22px;font-weight:750;color:var(--gold-2)">${brl(bookingTotal() - B.discount_cents)}</div>
          </div>
        </div>
      </div>`;
  }

  async function submitBooking() {
    const c = {
      name: $('#bName').value.trim(), phone: $('#bPhone').value.trim(),
      email: $('#bEmail').value.trim(),
    };
    B.notes = $('#bNotes').value.trim();
    B.discount_cents = parseBRL($('#bDisc').value) || 0;
    if (!c.name || !c.phone) return toast('Preencha nome e telefone do cliente', 'err');
    if (!B.time) return toast('Escolha um horário', 'err');
    B.customer = c;

    const body = {
      staff_id: B.staff_id,
      starts_at: `${B.date}T${B.time}`,
      items: B.items.map((id) => ({ service_id: id })),
      discount_cents: B.discount_cents,
      notes: B.notes,
    };
    B.saving = true; drawBooking();
    try {
      if (B.edit) {
        // garante que o cliente existe (edição parte de um agendamento existente)
        await API.put('/api/appointments/' + B.edit.id, body);
        toast('Agendamento atualizado', 'ok');
      } else {
        let cid = null;
        try {
          const found = await API.get('/api/customers', { q: c.phone, limit: 1 });
          cid = found.data && found.data.length ? found.data[0].id : null;
        } catch (_) { cid = null; }
        if (!cid) {
          try { cid = (await API.post('/api/customers', c)).id; } catch (err) {
            if (err.status === 409 && err.details && err.details.customer_id) cid = err.details.customer_id; else throw err;
          }
        }
        await API.post('/api/appointments', Object.assign(body, { customer_id: cid }));
        toast('Agendamento criado', 'ok');
      }
      closeModal();
      S.date = B.date;
      renderAgenda();
    } catch (err) {
      B.saving = false;
      if (err.status === 409) { B.time = null; toast('Este horário acabou de ser ocupado. Escolha outro.', 'err'); drawBooking(); loadSlots(); }
      else { drawBooking(); warn(err); }
    }
  }

  /* =============================================================
     SERVIÇOS / VALORES
     ============================================================= */
  async function renderServices() {
    const sel = $('#svcFilterCat');
    if (sel.options.length <= 1) {
      S.categories.forEach((c) => sel.appendChild(el('option', { value: c.slug }, c.name + (Number(c.is_chemical) ? ' 🧪' : ''))));
      sel.onchange = () => { S.svcCat = sel.value; renderServices(); };
      $('#svcSearch').oninput = (e) => { S.svcQ = e.target.value.toLowerCase(); renderSvcList(); };
      $('#newSvcBtn').onclick = () => serviceForm();
    }
    sel.value = S.svcCat;
    renderSvcList();
  }

  function renderSvcList() {
    const canEdit = ['admin', 'gerente'].includes(S.user.role);
    let list = S.services.slice();
    if (S.svcCat) list = list.filter((s) => s.category_slug === S.svcCat);
    if (S.svcQ) list = list.filter((s) => (s.name + ' ' + (s.description || '')).toLowerCase().includes(S.svcQ));
    $('#svcCount').textContent = `${list.length} serviços`;

    const byCat = {};
    list.forEach((s) => { (byCat[s.category_slug] = byCat[s.category_slug] || []).push(s); });
    const order = S.categories.map((c) => c.slug).filter((c) => byCat[c]);

    $('#svcArea').innerHTML = order.map((slug) => {
      const cat = S.categories.find((c) => c.slug === slug) || { name: slug, color: '#c8963e', is_chemical: 0 };
      const items = byCat[slug];
      const from = Math.min(...items.map((s) => s.effective_price_cents));
      const to = Math.max(...items.map((s) => s.effective_price_cents));
      return `
        <div class="cat-head">
          <h2 style="color:${cat.color}">${esc(cat.name)}${Number(cat.is_chemical) ? ' 🧪' : ''}</h2>
          <span class="chip">${items.length} itens</span>
          <span class="chip muted">${brl(from)} – ${brl(to)}</span>
          <div class="line"></div>
          ${canEdit ? `<button class="btn sm" data-newcat="${cat.id}">+ em ${esc(cat.name)}</button>` : ''}
        </div>
        <div class="grid g3">
          ${items.map((s) => `
            <div class="svc-card" data-id="${s.id}">
              <div class="top">
                <div class="nm">${esc(s.name)} ${s.featured ? '<span class="chip" style="font-size:9px">top</span>' : ''}</div>
                <button class="btn sm ghost act-edit" data-id="${s.id}" title="Editar">✎</button>
              </div>
              <div class="ds">${esc(s.description || '')}</div>
              <div class="row" style="gap:6px;margin-top:2px">
                <span class="chip muted">${dur(s.duration_min)}</span>
                <span class="chip">comissão ${Number(s.commission_pct).toFixed(0).replace('.0', '')}%</span>
                ${s.effective_price_cents === 0 ? '<span class="chip ok">gratuito</span>' : ''}
              </div>
              <div class="row" style="margin-top:8px;justify-content:space-between">
                <div class="pr">${s.promo_price_cents !== null && s.promo_price_cents !== undefined ? `<span class="old">${brl(s.price_cents)}</span>` : ''}${brl(s.effective_price_cents)}</div>
                ${canEdit ? `<button class="btn sm act-price" data-id="${s.id}">alterar valor</button>` : ''}
              </div>
              ${s.safety_note ? `<div class="safety">🧪 ${esc(s.safety_note)}</div>` : ''}
            </div>`).join('')}
        </div>`;
    }).join('') || `<div class="empty"><div class="big">✂️</div>Nenhum serviço encontrado.</div>`;

    if (canEdit) {
      $$('#svcArea .act-edit').forEach((b) => b.onclick = () => serviceForm(svcById(b.dataset.id)));
      $$('#svcArea .act-price').forEach((b) => b.onclick = (e) => { e.stopPropagation(); quickPrice(svcById(b.dataset.id)); });
      $$('#svcArea .svc-card').forEach((c) => c.onclick = () => serviceForm(svcById(c.dataset.id)));
      $$('#svcArea [data-newcat]').forEach((b) => b.onclick = () => serviceForm(null, b.dataset.newcat));
    }
  }

  function quickPrice(s) {
    const v = prompt(`Novo valor para "${s.name}" (R$):`, brlInput(s.effective_price_cents));
    if (v === null) return;
    const cents = parseBRL(v);
    if (cents === null || cents < 0) return toast('Valor inválido', 'err');
    API.put('/api/services/' + s.id, { price: cents / 100 })
      .then(() => { s.price_cents = cents; s.effective_price_cents = cents; s.promo_price_cents = null; toast(`${s.name} agora custa ${brl(cents)}`, 'ok'); renderSvcList(); })
      .catch(warn);
  }

  function serviceForm(s, catId) {
    const cat = s ? s.category_id : Number(catId || (S.categories.find((c) => c.slug === 'corte') || {}).id);
    modal(modalShell(s ? 'Editar serviço' : 'Novo serviço', `
      <div class="field"><label>Nome *</label><input class="input" id="fName" value="${esc(s ? s.name : '')}" placeholder="ex.: Degradê Navalhado"></div>
      <div class="grid g2">
        <div class="field"><label>Categoria *</label>
          <select class="input" id="fCat">${S.categories.map((c) => `<option value="${c.id}" ${Number(c.id) === Number(cat) ? 'selected' : ''}>${esc(c.name)}${Number(c.is_chemical) ? ' (químico)' : ''}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Duração (min) *</label><input class="input" id="fDur" type="number" min="5" max="600" step="5" value="${s ? s.duration_min : 30}"></div>
      </div>
      <div class="grid g3">
        <div class="field"><label>Valor (R$) *</label><input class="input" id="fPrice" value="${s ? brlInput(s.price_cents) : '45,00'}" placeholder="45,00"></div>
        <div class="field"><label>Valor promocional</label><input class="input" id="fPromo" value="${s && s.promo_price_cents !== null ? brlInput(s.promo_price_cents) : ''}" placeholder="opcional"></div>
        <div class="field"><label>Comissão (%)</label><input class="input" id="fComm" type="number" min="0" max="100" step="1" value="${s ? Number(s.commission_pct) : 50}"></div>
      </div>
      <div class="field"><label>Descrição</label><textarea class="input" id="fDesc" placeholder="O que está incluso no serviço">${esc(s ? s.description || '' : '')}</textarea></div>
      <div class="field"><label>Observação de segurança (químicos)</label><input class="input" id="fSafety" value="${esc(s ? s.safety_note || '' : '')}" placeholder="ex.: teste de mecha obrigatório, oxidante máx. 20 vol."></div>
      <div class="row">
        <label class="row" style="gap:6px"><input type="checkbox" id="fActive" ${!s || s.active ? 'checked' : ''}> Ativo</label>
        <label class="row" style="gap:6px"><input type="checkbox" id="fFeat" ${s && s.featured ? 'checked' : ''}> Destaque</label>
      </div>`, `
      ${s ? '<button class="btn danger" id="fDel">Desativar</button>' : ''}
      <div style="flex:1"></div>
      <button class="btn ghost" data-close>Cancelar</button>
      <button class="btn gold" id="fSave">${s ? 'Salvar' : 'Criar serviço'}`), { onClose: null });

    $('#fSave').onclick = async () => {
      const body = {
        name: $('#fName').value.trim(),
        category_id: Number($('#fCat').value),
        duration_min: Number($('#fDur').value),
        price: parseBRL($('#fPrice').value),
        commission_pct: Number($('#fComm').value || 0),
        description: $('#fDesc').value.trim(),
        chem_neutralization_note: $('#fSafety').value.trim() || null,
        active: $('#fActive').checked,
        featured: $('#fFeat').checked,
      };
      const promo = parseBRL($('#fPromo').value);
      if (promo !== null) body.promo_price = promo;
      if (!body.name) return toast('Informe o nome', 'err');
      if (body.price === null) return toast('Informe o valor', 'err');
      try {
        if (s) { await API.put('/api/services/' + s.id, body); toast('Serviço atualizado', 'ok'); }
        else { await API.post('/api/services', body); toast('Serviço criado', 'ok'); }
        closeModal(); await reloadServices(); renderSvcList();
      } catch (err) { warn(err); }
    };
    if (s) $('#fDel').onclick = async () => {
      try { const r = await API.del('/api/services/' + s.id); toast(r.deactivated ? 'Serviço desativado (tinha histórico)' : 'Serviço excluído', 'ok'); closeModal(); await reloadServices(); renderSvcList(); }
      catch (err) { warn(err); }
    };
  }

  async function reloadServices() {
    const b = await API.get('/api/bootstrap');
    S.services = b.services; S.staff = b.staff;
  }

  /* =============================================================
     CLIENTES
     ============================================================= */
  async function renderCustomers() {
    if (!$('#newCusBtn').dataset.bound) {
      $('#newCusBtn').dataset.bound = '1';
      $('#newCusBtn').onclick = () => customerForm();
      $('#cusSearchBtn').onclick = () => loadCustomers();
      $('#cusSearch').onkeydown = (e) => { if (e.key === 'Enter') loadCustomers(); };
    }
    if (!S.customers) return loadCustomers();
    drawCustomerTable(S.customers);
  }

  async function loadCustomers() {
    $('#cusArea').innerHTML = '<div class="row"><span class="spin"></span> <span class="muted tiny">carregando...</span></div>';
    try {
      const r = await API.get('/api/customers', { q: $('#cusSearch').value.trim(), limit: 60 });
      S.customers = r.data;
      drawCustomerTable(r.data);
    } catch (err) { $('#cusArea').innerHTML = ''; warn(err); }
  }

  function drawCustomerTable(list) {
    $('#cusArea') && ($('#cusArea').innerHTML = list.length ? `
      <div style="overflow-x:auto">
        <table class="tbl"><thead><tr>
          <th>Cliente</th><th>Telefone</th><th>Visitas</th><th>Última</th><th class="num">Total gasto</th><th></th>
        </tr></thead><tbody>
        ${list.map((c) => `<tr data-cid="${c.id}" style="cursor:pointer">
          <td><div class="row" style="gap:9px;flex-wrap:nowrap">
            <span class="av" style="width:30px;height:30px;border-radius:50%;background:var(--surface-3);display:grid;place-items:center;font-size:11px;color:var(--gold-2);font-weight:700">${initials(c.name)}</span>
            <div><b>${esc(c.name)}</b>${c.chemical_safety ? ' <span class="chip chem" style="font-size:9px">química ⚠</span>' : ''}<div class="tiny muted">${esc(c.email || '')}</div></div>
          </div></td>
          <td class="mono tiny">${esc(c.phone)}</td>
          <td>${c.total_visits}</td>
          <td class="tiny">${c.last_visit ? labelDate(String(c.last_visit).slice(0, 10)) : '—'}</td>
          <td class="num">${brl(c.spent_cents)}</td>
          <td class="num"><button class="btn sm act-new" data-cid="${c.id}">agendar</button></td>
        </tr>`).join('')}
        </tbody></table>
      </div>` : `<div class="empty"><div class="big">👤</div>Nenhum cliente encontrado.</div>`);
    $$('#cusArea tr[data-cid]').forEach((tr) => {
      tr.onclick = (e) => {
        if (e.target.classList.contains('act-new')) return;
        customerSheet(Number(tr.dataset.cid));
      };
    });
    $$('#cusArea .act-new').forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const c = list.find((x) => String(x.id) === b.dataset.cid);
      bookingFlow({ prefill: { customer: { name: c.name, phone: c.phone, email: c.email || '' }, existingCustomerId: c.id } });
    });
  }

  async function customerSheet(id) {
    let c;
    try { c = (await API.get('/api/customers/' + id)).data; } catch (err) { return warn(err); }
    modal(modalShell(esc(c.name), `
      <div class="grid g3" style="margin-bottom:14px">
        <div class="kpi"><div class="lbl">Visitas</div><div class="val">${c.stats.visits || 0}</div></div>
        <div class="kpi"><div class="lbl">Total gasto</div><div class="val gold">${brl(c.stats.spent_cents || 0)}</div></div>
        <div class="kpi"><div class="lbl">Faltas / cancel.</div><div class="val">${(c.stats.no_shows || 0) + (c.stats.cancels || 0)}</div></div>
      </div>
      <div class="grid g2" style="margin-bottom:12px">
        <div><label class="muted tiny">Telefone</label><div>${esc(c.phone)}</div></div>
        <div><label class="muted tiny">E-mail</label><div>${esc(c.email || '—')}</div></div>
        <div><label class="muted tiny">Nascimento</label><div>${c.birth_date ? labelDate(c.birth_date) : '—'}</div></div>
        <div><label class="muted tiny">Primeira visita</label><div>${c.stats.first_visit ? labelDate(String(c.stats.first_visit).slice(0, 10)) : '—'}</div></div>
      </div>
      ${c.notes ? `<div class="field"><label>Preferências</label><div class="muted">${esc(c.notes)}</div></div>` : ''}
      ${c.chemical_safety ? `<div class="safety">⚠ Restrição química: ${esc(c.chemical_safety)}</div>` : ''}
      <div class="field"><label>Histórico</label>
        <div class="pick-list" style="max-height:220px">
          ${(c.history || []).map((h) => `<div class="pick" data-aid="${h.id}">
            <div style="flex:1">
              <b style="font-size:13px">${labelDate(String(h.starts_at).slice(0, 10))} · ${hm(h.starts_at)}</b>
              <div class="meta">${esc(h.services || '')} · ${esc(h.staff_name)} ${h.had_chemical ? '🧪' : ''}</div>
            </div>
            <div style="text-align:right"><b>${brl(h.total_cents)}</b><div class="tiny muted">${(STATUS[h.status] || {}).label || h.status}</div></div>
          </div>`).join('') || '<div class="empty tiny">sem histórico</div>'}
        </div>
      </div>`, `
      <button class="btn" id="csEdit">✎ Editar cadastro</button>
      <div style="flex:1"></div>
      <button class="btn gold" id="csBook">+ Agendar para este cliente</button>
      <button class="btn ghost" data-close>Fechar</button>`), { wide: true });

    $('#csBook').onclick = () => { closeModal(); bookingFlow({ prefill: { customer: { name: c.name, phone: c.phone, email: c.email || '' }, existingCustomerId: c.id } }); };
    $('#csEdit').onclick = () => { closeModal(); customerForm(c); };
    $$('#modal .pick[data-aid]').forEach((p) => p.onclick = () => { closeModal(); openAppointment(Number(p.dataset.aid)); });
  }

  function customerForm(c) {
    modal(modalShell(c ? 'Editar cliente' : 'Novo cliente', `
      <div class="field"><label>Nome *</label><input class="input" id="cName" value="${esc(c ? c.name : '')}"></div>
      <div class="grid g2">
<div class="field"><label>Telefone *</label><input class="input" id="cPhone" value="${esc(c ? c.phone : '')}" placeholder="(00) 00000-0000"></div>
        <div class="field"><label>Nascimento</label><input class="input" id="cBirth" type="date" value="${c && c.birth_date ? String(c.birth_date).slice(0, 10) : ''}"></div>
      </div>
      <div class="field"><label>E-mail</label><input class="input" id="cEmail" value="${esc(c ? c.email || '' : '')}"></div>
      <div class="field"><label>Preferências (fixo, máquina, pomada...)</label><textarea class="input" id="cNotes">${esc(c ? c.notes || '' : '')}</textarea></div>
      <div class="field"><label>Restrição para química</label><input class="input" id="cSafe" value="${esc(c ? c.chemical_safety || '' : '')}" placeholder="ex.: alergia a amônia, usou henna"></div>`,
      `<button class="btn ghost" data-close>Cancelar</button><button class="btn gold" id="cSave">Salvar</button>`));

    $('#cSave').onclick = async () => {
      const body = {
        name: $('#cName').value.trim(), phone: $('#cPhone').value.trim(),
        email: $('#cEmail').value.trim() || null, birth_date: $('#cBirth').value || null,
        notes: $('#cNotes').value.trim() || null, chemical_safety: $('#cSafe').value.trim() || null,
      };
      if (!body.name || !body.phone) return toast('Nome e telefone são obrigatórios', 'err');
      try {
        if (c) await API.put('/api/customers/' + c.id, body);
        else await API.post('/api/customers', body);
        toast('Cliente salvo', 'ok');
        S.customers = null; closeModal(); loadCustomers();
      } catch (err) { warn(err); }
    };
  }

  /* =============================================================
     RELATÓRIOS
     ============================================================= */
  async function renderReports() {
    if (!$('#repGo').dataset.bound) {
      $('#repGo').dataset.bound = '1';
      $('#repGo').onclick = () => loadReports();
      $$('#repRange button').forEach((b) => b.onclick = () => {
        $$('#repRange button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        S.repDays = Number(b.dataset.d);
        setRangeInputs();
        loadReports();
      });
      $('#printRep').onclick = () => window.print();
      $('#csvRep').onclick = exportCsv;
      setRangeInputs();
    }
    loadReports();
  }
  function setRangeInputs() { $('#repTo').value = today(); $('#repFrom').value = addDays(today(), -S.repDays); }

  async function loadReports() {
    const area = $('#repArea');
    area.innerHTML = '<div class="row"><span class="spin"></span> <span class="muted tiny">calculando relatórios...</span></div>';
    try {
      const r = await API.get('/api/reports/summary', { from: $('#repFrom').value, to: $('#repTo').value });
      S.report = r;
      drawReport(r, area);
    } catch (err) { area.innerHTML = ''; warn(err); }
  }

  function drawReport(r, area) {
    const t = r.totals;
    const maxDay = Math.max(1, ...r.by_day.map((d) => Number(d.revenue_cents)));
    area.innerHTML = `
      <div class="grid g4" style="margin-bottom:16px">
        <div class="kpi"><div class="lbl">Faturamento</div><div class="val gold">${brl(t.revenue_cents)}</div><div class="delta">${r.done} serviços concluídos</div></div>
        <div class="kpi"><div class="lbl">Ticket médio</div><div class="val">${brl(t.average_ticket_cents)}</div><div class="delta">por atendimento</div></div>
        <div class="kpi"><div class="lbl">Comissões</div><div class="val">${brl(t.commission_cents)}</div><div class="delta">líquido ${brl(t.net_cents)}</div></div>
        <div class="kpi"><div class="lbl">Perdas</div><div class="val" style="color:var(--danger)">${t.loss_rate}%</div><div class="delta">${t.cancelled} cancel. · ${t.no_shows} faltas</div></div>
      </div>

      <div class="grid g2">
        <div class="card">
          <h3>Faturamento por dia</h3>
          ${r.by_day.length ? r.by_day.slice(-30).map((d) => `
            <div class="row" style="gap:9px;margin:6px 0">
              <span class="tiny muted" style="width:74px">${d.day.slice(8, 10)}/${d.day.slice(5, 7)}</span>
              <div class="bar-track" style="flex:1"><div class="bar-fill" style="width:${(Number(d.revenue_cents) / maxDay * 100).toFixed(1)}%"></div></div>
              <span class="tiny mono" style="width:82px;text-align:right">${brl(d.revenue_cents)}</span>
            </div>`).join('') : '<div class="empty tiny">sem dados no período</div>'}
        </div>

        <div class="card">
          <h3>Química × Corte</h3>
          <div class="grid g3" style="margin-bottom:12px">
            <div class="kpi"><div class="lbl">Receita química</div><div class="val" style="color:var(--chem)">${brl(r.chemical.revenue_cents)}</div><div class="delta">${r.chemical.qty} procedimentos</div></div>
            <div class="kpi"><div class="lbl">Participação</div><div class="val">${r.chemical.share_pct}%</div><div class="delta">do faturamento</div></div>
            <div class="kpi"><div class="lbl">Receita total</div><div class="val">${brl(t.revenue_cents)}</div><div class="delta">descontos ${brl(t.discount_cents)}</div></div>
          </div>
          <table class="tbl"><thead><tr><th>Categoria</th><th class="num">Qtde</th><th class="num">Receita</th><th class="num">%</th></tr></thead><tbody>
            ${r.by_category.map((c) => `<tr><td>${Number(c.is_chemical) ? '🧪 ' : ''}${esc(c.category || '—')}</td>
              <td class="num">${c.qty}</td><td class="num">${brl(c.total_cents)}</td>
              <td class="num">${t.revenue_cents ? (Number(c.total_cents) / t.revenue_cents * 100).toFixed(1) : 0}%</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>

      <div class="grid g2">
        <div class="card">
          <h3>Serviços mais vendidos</h3>
          <table class="tbl"><thead><tr><th>Serviço</th><th class="num">Qtde</th><th class="num">Receita</th></tr></thead><tbody>
            ${r.by_service.slice(0, 12).map((s) => `<tr><td>${Number(s.is_chemical) ? '🧪 ' : ''}${esc(s.service_name)}</td><td class="num">${s.qty}</td><td class="num">${brl(s.total_cents)}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="card">
          <h3>Ranking de profissionais</h3>
          <table class="tbl"><thead><tr><th>Profissional</th><th class="num">Atend.</th><th class="num">Receita</th><th class="num">Comissão</th></tr></thead><tbody>
            ${r.by_staff.map((s) => `<tr><td><b>${esc(s.name)}</b><div class="tiny muted">${esc(s.role)} · ${Number(s.commission_pct)}%</div></td>
              <td class="num">${s.appts}</td><td class="num">${brl(s.revenue_cents)}</td><td class="num">${brl(s.commission_cents)}</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>

      <div class="grid g2">
        <div class="card">
          <h3>Formas de pagamento</h3>
          <table class="tbl"><thead><tr><th>Forma</th><th class="num">Vendas</th><th class="num">Valor</th></tr></thead><tbody>
            ${r.by_payment.map((p) => `<tr><td>${esc(p.method)}</td><td class="num">${p.n}</td><td class="num">${brl(p.total_cents)}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="card">
          <h3>Top clientes</h3>
          <table class="tbl"><thead><tr><th>Cliente</th><th class="num">Visitas</th><th class="num">Total</th></tr></thead><tbody>
            ${r.top_customers.map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${c.visits}</td><td class="num">${brl(c.spent_cents)}</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>`;
  }

  function exportCsv() {
    if (!S.report) return toast('Carregue o relatório primeiro', 'err');
    const rows = [['Data', 'Servico', 'Categoria', 'Quimico', 'Quantidade', 'ReceitaR$']];
    S.report.by_service.forEach((s) => rows.push([s.service_name, s.category_slug, s.is_chemical ? 'sim' : 'nao', s.qty, (Number(s.total_cents) / 100).toFixed(2)]));
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = el('a', { href: url, download: `bruno-souza-relatorio-${$('#repFrom').value}-a-${$('#repTo').value}.csv` });
    document.body.appendChild(a); a.click(); a.remove();
    toast('CSV exportado', 'ok');
  }

  /* =============================================================
     EQUIPE
     ============================================================= */
  async function renderStaff() {
    const canEdit = ['admin', 'gerente'].includes(S.user.role);
    try { S.staff = (await API.get('/api/staff')).data; } catch (err) { return warn(err); }
    $('#staffArea').innerHTML = `<div class="grid g3">
      ${S.staff.map((p) => `
        <div class="card" style="margin:0;border-left:3px solid ${p.color}">
          <div class="row" style="align-items:flex-start">
            <span style="width:42px;height:42px;border-radius:50%;background:${p.color}22;color:${p.color};display:grid;place-items:center;font-weight:700">${initials(p.name)}</span>
            <div style="flex:1"><b>${esc(p.name)}</b><div class="tiny muted">${esc(p.role)}${p.specialty ? ' · ' + esc(p.specialty) : ''}</div></div>
            ${canEdit ? `<button class="btn sm ghost" data-edit="${p.id}">✎</button>` : ''}
          </div>
          ${p.bio ? `<p class="tiny muted" style="margin:9px 0 6px">${esc(p.bio)}</p>` : ''}
          <div class="row" style="gap:6px;margin-top:4px">
            <span class="chip">comissão ${Number(p.commission_pct)}%</span>
            <span class="chip ${p.today_count ? 'ok' : 'muted'}">${p.today_count || 0} hoje</span>
            <span class="chip muted">${p.clients_total || 0} clientes</span>
          </div>
          <div class="tiny muted" style="margin-top:7px">${(p.schedule || []).length} turnos na semana</div>
        </div>`).join('')}
    </div>`;
    if (canEdit) {
      $$('#staffArea [data-edit]').forEach((b) => b.onclick = () => staffForm(S.staff.find((x) => String(x.id) === b.dataset.edit)));
      $('#newStaffBtn').onclick = () => staffForm();
      $('#newStaffBtn').style.display = '';
    } else $('#newStaffBtn').style.display = 'none';
    renderHours();
  }

  function staffForm(p) {
    const weekdays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    const shifts = new Map((p && p.schedule || []).map((shift) => [Number(shift.weekday), shift]));
    modal(modalShell(p ? 'Editar profissional' : 'Novo profissional', `
      <div class="field"><label>Nome *</label><input class="input" id="sName" value="${esc(p ? p.name : '')}"></div>
      <div class="grid g2">
        <div class="field"><label>Função</label>
          <select class="input" id="sRole">${['barbeiro', 'colorista', 'esteticista', 'gerente', 'recepcionista'].map((r) => `<option value="${r}" ${p && p.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        <div class="field"><label>Comissão padrão (%)</label><input class="input" id="sComm" type="number" min="0" max="100" value="${p ? Number(p.commission_pct) : 50}"></div>
      </div>
      <div class="field"><label>Especialidade</label><input class="input" id="sSpec" value="${esc(p ? p.specialty || '' : '')}"></div>
      <div class="field"><label>Bio curta</label><textarea class="input" id="sBio">${esc(p ? p.bio || '' : '')}</textarea></div>
      <div class="grid g2">
        <div class="field"><label>Telefone</label><input class="input" id="sPhone" value="${esc(p ? p.phone || '' : '')}"></div>
        <div class="field"><label>Cor na agenda</label><input class="input" id="sColor" type="color" value="${p ? p.color : '#c8963e'}" style="height:42px;padding:4px"></div>
      </div>
      <label class="row" style="gap:6px"><input type="checkbox" id="sActive" ${!p || p.active ? 'checked' : ''}> Ativo na agenda</label>
      <div class="field" style="margin-top:16px"><label>Turnos semanais (necessários para liberar horários públicos)</label>
        <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Dia</th><th>Atende</th><th>Início</th><th>Fim</th><th>Intervalo</th></tr></thead><tbody id="scheduleEditor">
          ${weekdays.map((day, weekday) => { const shift = shifts.get(weekday); return `<tr data-weekday="${weekday}">
            <td>${day}</td><td><input type="checkbox" data-shift-active ${shift ? 'checked' : ''}></td>
            <td><input class="input" type="time" data-shift-start value="${shift ? shift.start : '09:00'}"></td>
            <td><input class="input" type="time" data-shift-end value="${shift ? shift.end : '18:00'}"></td>
            <td><span class="row" style="gap:4px"><input class="input" type="time" data-shift-break-start value="${shift ? shift.break_start || '' : ''}"><input class="input" type="time" data-shift-break-end value="${shift ? shift.break_end || '' : ''}"></span></td>
          </tr>`; }).join('')}
        </tbody></table></div>
      </div>`,
      `<button class="btn ghost" data-close>Cancelar</button><button class="btn gold" id="sSave">Salvar</button>`));

    $('#sSave').onclick = async () => {
      const body = {
        name: $('#sName').value.trim(), role: $('#sRole').value, commission_pct: Number($('#sComm').value),
        specialty: $('#sSpec').value.trim(), bio: $('#sBio').value.trim(), phone: $('#sPhone').value.trim(),
        color: $('#sColor').value, active: $('#sActive').checked,
      };
      if (!body.name) return toast('Informe o nome', 'err');
      try {
        let staffId = p && p.id;
        if (p) await API.put('/api/staff/' + p.id, body);
        else staffId = (await API.post('/api/staff', body)).id;
        const schedule = $$('#scheduleEditor tr[data-weekday]').filter((row) => row.querySelector('[data-shift-active]').checked).map((row) => ({
          weekday: Number(row.dataset.weekday),
          start: row.querySelector('[data-shift-start]').value,
          end: row.querySelector('[data-shift-end]').value,
          break_start: row.querySelector('[data-shift-break-start]').value || null,
          break_end: row.querySelector('[data-shift-break-end]').value || null,
        }));
        await API.put(`/api/staff/${staffId}/schedule`, { schedule });
        toast('Equipe atualizada', 'ok'); closeModal();
        renderStaff();
      } catch (err) { warn(err); }
    };
  }

  async function renderHours() {
    try {
      const st = await API.get('/api/settings');
      const canEdit = ['admin', 'gerente'].includes(S.user.role);
      $('#hoursArea').innerHTML = `
        <table class="tbl"><thead><tr><th>Dia</th><th>Abre</th><th>Fecha</th><th>Aberto</th></tr></thead><tbody>
        ${st.business_hours.map((h) => `<tr>
          <td>${h.label}</td>
          <td>${canEdit ? `<input type="time" class="input" data-w="${h.weekday}" data-f="open" value="${h.open || ''}" style="width:110px">` : (h.open || '—')}</td>
          <td>${canEdit ? `<input type="time" class="input" data-w="${h.weekday}" data-f="close" value="${h.close || ''}" style="width:110px">` : (h.close || '—')}</td>
          <td>${h.closed ? '<span class="chip danger">fechado</span>' : '<span class="chip ok">aberto</span>'}</td>
        </tr>`).join('')}</tbody></table>
        ${canEdit ? '<button class="btn gold sm" id="saveHours" style="margin-top:10px">Salvar horário</button>' : ''}`;
      if (canEdit) {
        $('#saveHours').onclick = async () => {
          const hours = $$('#hoursArea input[data-w]').reduce((acc, i) => {
            const w = Number(i.dataset.w);
            acc[w] = acc[w] || { weekday: w, open: null, close: null, slot_min: 15, closed: true };
            acc[w][i.dataset.f] = i.value || null;
            return acc;
          }, {});
          const list = Object.values(hours).map((h) => ({ ...h, closed: !h.open || !h.close }));
          try { await API.put('/api/settings/business-hours', { hours: list }); toast('Horário salvo', 'ok'); renderHours(); }
          catch (err) { warn(err); }
        };
      }
    } catch (err) { warn(err); }
  }

  /* =============================================================
     CONFIGURAÇÕES
     ============================================================= */
  async function renderConfig() {
    let st;
    try { st = await API.get('/api/settings'); } catch (err) { return warn(err); }
    const s = st.salon; const b = st.booking; const pix = st.pix || {};
    $('#salonForm').innerHTML = `
      ${[['name', 'Nome do salão'], ['tagline', 'Slogan'], ['phone', 'Telefone'], ['whatsapp', 'WhatsApp (só dígitos, com DDI)'],
        ['email', 'E-mail'], ['address', 'Endereço'], ['instagram', 'Instagram'], ['cnpj', 'CNPJ']]
        .map(([k, l]) => `<div class="field"><label>${l}</label><input class="input" data-salon="${k}" value="${esc(s[k] || '')}"></div>`).join('')}
      <button class="btn gold" type="button" id="saveSalon">Salvar dados</button>`;
    $('#rulesForm').innerHTML = `
      <div class="grid g2">
        <div class="field"><label>Antecedência mínima (min)</label><input class="input" type="number" data-rule="min_advance_min" value="${b.minAdvanceMin}"></div>
        <div class="field"><label>Dias à frente na agenda</label><input class="input" type="number" data-rule="max_days_ahead" value="${b.maxDaysAhead}"></div>
        <div class="field"><label>Prazo p/ cliente cancelar (h)</label><input class="input" type="number" data-rule="cancel_cutoff_hours" value="${b.cancelCutoffHours}"></div>
        <div class="field"><label>Confirmação automática</label>
          <select class="input" data-rule="auto_confirm"><option value="1" ${b.autoConfirm ? 'selected' : ''}>Confirmar automaticamente</option>
          <option value="0" ${!b.autoConfirm ? 'selected' : ''}>Ficar pendente (revisão manual)</option></select></div>
      </div>
      <button class="btn gold" type="button" id="saveRules">Salvar regras</button>`;
    $('#pixForm').innerHTML = `
      <div class="field"><label>Tipo de chave Pix</label><select class="input" data-pix="key_type">
        <option value="" ${!pix.keyType ? 'selected' : ''}>Não configurado</option>
        ${[['cpf','CPF'],['cnpj','CNPJ'],['email','E-mail'],['telefone','Telefone'],['aleatoria','Aleatória']].map(([v,l]) => `<option value="${v}" ${pix.keyType === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select></div>
      <div class="field"><label>Chave Pix fornecida pelo salão</label><input class="input" data-pix="key" value="${esc(pix.key || '')}" autocomplete="off"></div>
      <div class="field"><label>Nome do titular (opcional)</label><input class="input" data-pix="receiver_name" value="${esc(pix.receiverName || '')}"></div>
      <div class="field"><label>URL HTTPS ou caminho local da imagem do QR (opcional)</label><input class="input" data-pix="qr_image_url" value="${esc(pix.qrImageUrl || '')}" placeholder="https://... ou /img/pix-qr.png"></div>
      <div class="field"><label>Pix Copia e Cola (opcional)</label><textarea class="input" data-pix="copy_paste" maxlength="4096">${esc(pix.copyPaste || '')}</textarea></div>
      <div class="field"><label>Instrução ao cliente (opcional)</label><input class="input" data-pix="instructions" value="${esc(pix.instructions || '')}" maxlength="500"></div>
      <button class="btn gold" type="button" id="savePix">Salvar dados Pix</button>
      <p class="tiny muted">Somente os dados fornecidos pelo responsável do salão serão exibidos; a equipe confirma o recebimento manualmente.</p>`;
    $('#saveSalon').onclick = async () => {
      const salon = {};
      $$('#salonForm [data-salon]').forEach((i) => { salon[i.dataset.salon] = i.value.trim(); });
      try { await API.put('/api/settings', { salon }); toast('Dados do salão salvos', 'ok'); enterApp(); } catch (err) { warn(err); }
    };
    $('#saveRules').onclick = async () => {
      const booking = {};
      $$('#rulesForm [data-rule]').forEach((i) => { booking[i.dataset.rule] = i.value; });
      try { await API.put('/api/settings', { booking }); toast('Regras salvas', 'ok'); } catch (err) { warn(err); }
    };
    $('#savePix').onclick = async () => {
      const pix = {};
      $$('#pixForm [data-pix]').forEach((i) => { pix[i.dataset.pix] = i.value.trim(); });
      try { await API.put('/api/settings', { pix }); toast('Dados Pix salvos', 'ok'); }
      catch (err) { warn(err); }
    };
    try {
      const a = await API.get('/api/settings/activity');
      $('#activityArea').innerHTML = a.data.length ? `<table class="tbl"><tbody>
        ${a.data.slice(0, 25).map((x) => `<tr><td class="tiny muted nowrap">${API.labelDateTime(x.created_at)}</td><td>${esc(x.action)}</td>
          <td class="tiny">${esc(x.detail || '')}</td><td class="tiny muted">${esc(x.user_name || 'sistema')}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty tiny">sem registros</div>';
    } catch (_) { /* ignore */ }
  }

  /* ---------------- eventos globais ---------------- */
  function bindGlobal() {
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#loginBtn'); const errBox = $('#loginErr');
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> entrando...'; errBox.style.display = 'none';
      try {
        const r = await API.post('/api/auth/login', { email: $('#email').value.trim(), password: $('#pass').value });
        API.setToken(r.token); S.user = r.user;
        await enterApp();
      } catch (err) {
        errBox.textContent = err.message; errBox.style.display = 'block';
      } finally { btn.disabled = false; btn.innerHTML = 'Entrar'; }
    });
    $('#logoutBtn').onclick = () => { API.setToken(null); API.setUser(null); location.hash = ''; showLogin(); };
    window.addEventListener('unauthorized', () => { showLogin(); toast('Sessão expirada, entre novamente', 'err'); });
    window.addEventListener('hashchange', () => { const v = location.hash.replace('#', ''); if (v && v !== S.view && API.token()) go(v); });

    $('#prevDay').onclick = () => { S.date = addDays(S.date, -1); renderAgenda(); };
    $('#nextDay').onclick = () => { S.date = addDays(S.date, 1); renderAgenda(); };
    $('#todayBtn').onclick = () => { S.date = today(); renderAgenda(); };
    $('#pickDate').onchange = (e) => { S.date = e.target.value; renderAgenda(); };
    $('#filterStaff').onchange = (e) => { S.filterStaff = e.target.value; renderAgenda(); };
    $('#newApptBtn').onclick = () => bookingFlow();
    $('#mobileRefresh').onclick = () => (S.customers = null, enterApp());
    $$('#viewMode button').forEach((b) => b.onclick = () => {
      $$('#viewMode button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on'); S.mode = b.dataset.m; renderAgenda();
    });
  }

  /* ---------------- start ---------------- */
  document.addEventListener('DOMContentLoaded', async () => {
    bindGlobal();
    if ('serviceWorker' in navigator) {
      try { await navigator.serviceWorker.register('/sw.js'); } catch (_) { /* opcional */ }
    }
    await boot();
  });
})();



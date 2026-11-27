/* ============================================================
   Bruno Souza - pages publicas: /valores e /agendar
   Sem login: o cliente ve os valores e agenda o horario dele.
   ============================================================ */
(function () {
  'use strict';
  const { brl, esc, today, addDays, iso, weekdayOf, parseBRL } = API;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  const state = { salon: null, booking: null, hours: [], services: [], staff: [], sel: [], staffId: null, date: null, time: null, slots: null };

  function toast(msg, kind = '') {
    const n = document.createElement('div');
    n.className = 'toast ' + kind;
    n.innerHTML = esc(msg);
    document.body.appendChild(n);
    setTimeout(() => n.remove(), 4200);
  }
  const err = (e) => toast(e && e.message ? e.message : String(e), 'err');

  async function load() {
    const b = await API.get('/api/bootstrap');
    Object.assign(state, { salon: b.salon, booking: b.booking, pix: {}, hours: b.business_hours, services: b.services, staff: b.staff, priceRange: b.price_range });
    document.title = `${b.salon.name} — ${document.title.split('—')[1] || ''}`.trim();
    $$('[data-bind="salon.name"]').forEach((n) => { n.textContent = b.salon.name; });
    $$('[data-bind="salon.tagline"]').forEach((n) => { n.textContent = b.salon.tagline; });
    $$('[data-bind="salon.phone"]').forEach((n) => { n.textContent = b.salon.phone; });
    $$('[data-bind="salon.address"]').forEach((n) => { n.textContent = b.salon.address; });
    $$('[data-bind="salon.instagram"]').forEach((n) => { n.textContent = b.salon.instagram; });
    const hoursInfo = $('#hoursInfo');
    if (hoursInfo) hoursInfo.innerHTML = state.hours.map((h) => `${esc(h.label)}: ${h.closed ? 'fechado' : `${h.open}–${h.close}`}`).join('<br>');
    $$('[data-bind="price.min"]').forEach((n) => { n.textContent = brl(b.price_range.min_cents); });
    $$('[data-bind="price.max"]').forEach((n) => { n.textContent = brl(b.price_range.max_cents); });
    $$('[data-bind="salon.whatsappLink"]').forEach((n) => { n.href = 'https://wa.me/' + String(b.salon.whatsapp || '').replace(/\D/g, ''); });
    $$('[data-bind-href]').forEach((n) => {
      const path = n.getAttribute('data-bind-href').replace(/^salon\./, '');
      const v = b.salon[path];
      if (path === 'whatsappLink') n.href = 'https://wa.me/' + String(b.salon.whatsapp || '').replace(/\D/g, '');
      else if (v) n.href = (path === 'instagram' ? 'https://instagram.com/' + String(v).replace('@', '') : v);
      n.style.display = v ? '' : 'none';
    });
    return b;
  }

  /* ---------------- pagina de valores ---------------- */
  function renderPrices() {
    const box = $('#priceList');
    if (!box) return;
    // agrupa por categoria mantendo a ordem vinda do bootstrap
    const byCat = new Map();
    state.services.forEach((s) => {
      const key = s.category.name;
      if (!byCat.has(key)) byCat.set(key, { name: key, slug: s.category.slug, color: s.category.color, isChem: s.is_chemical, items: [] });
      byCat.get(key).items.push(s);
    });
    box.innerHTML = [...byCat.values()].map((g) => `
      <section class="cat-block ${g.isChem ? 'chem' : ''}">
        <div class="cat-title" style="border-color:${g.color}">
          <h2>${g.isChem ? '🧪 ' : ''}${esc(g.name)}</h2>
          <span class="tiny muted">${g.items.length} serviços</span>
        </div>
        <div class="price-rows">
          ${g.items.map((s) => `
            <div class="price-row">
              <div class="pr-left">
                <b>${esc(s.name)}</b>
                ${s.description ? `<p class="tiny muted">${esc(s.description)}</p>` : ''}
                ${s.safety_note ? `<p class="tiny safety-note">🧪 ${esc(s.safety_note)}</p>` : ''}
                <span class="tiny muted">⏱ ${API.dur(s.duration_min)}${s.featured ? ' · mais pedido' : ''}</span>
              </div>
              <div class="pr-right">
                ${s.promo_price_cents !== null && s.promo_price_cents !== undefined ? `<s class="tiny muted">${brl(s.price_cents)}</s>` : ''}
                <b>${s.effective_price_cents === 0 ? 'grátis' : brl(s.effective_price_cents)}</b>
                <button class="btn sm gold" data-book="${s.id}">agendar</button>
              </div>
            </div>`).join('')}
        </div>
      </section>`).join('');
    $$('#priceList [data-book]').forEach((b) => b.onclick = () => {
      sessionStorage.setItem('bruno-souza.bookPrefill', JSON.stringify([Number(b.dataset.book)]));
      location.href = '/agendar';
    });
  }

  /* ---------------- agendamento publico ---------------- */
  const selTotal = () => state.sel.reduce((a, id) => { const s = state.services.find((x) => x.id === id); return a + (s ? s.effective_price_cents : 0); }, 0);
  const selDur = () => state.sel.reduce((a, id) => { const s = state.services.find((x) => x.id === id); return a + (s ? s.duration_min : 0); }, 0);

  function renderBooking() {
    const stepEl = $('#bkSteps');
    const step = state.step || 1;
    if (stepEl) {
      stepEl.innerHTML = ['Serviço', 'Profissional e data', 'Horário', 'Seus dados', 'Confirmação']
        .map((l, i) => `<div class="wstep ${i + 1 === step ? 'on' : ''} ${i + 1 < step ? 'done' : ''}"><span>${i + 1}</span>${l}</div>`).join('');
    }
    const body = $('#bkBody');
    if (!body) return;

    if (step === 1) {
      const byCat = new Map();
      state.services.forEach((s) => { if (!byCat.has(s.category.name)) byCat.set(s.category.name, []); byCat.get(s.category.name).push(s); });
      body.innerHTML = `<p class="muted">Escolha um ou mais serviços. O total e a duração aparecem no rodapé.</p>
        ${[...byCat.entries()].map(([cat, items]) => `
          <h3 class="pick-cat">${esc(cat)}</h3>
          <div class="pick-grid">
            ${items.map((s) => `
              <label class="pitem ${state.sel.includes(s.id) ? 'on' : ''}" data-id="${s.id}">
                <input type="checkbox" ${state.sel.includes(s.id) ? 'checked' : ''}>
                <div><b>${esc(s.name)}</b>${s.is_chemical ? ' <span class="tag chem">química</span>' : ''}
                  <div class="tiny muted">⏱ ${API.dur(s.duration_min)}</div></div>
                <div class="pprice">${brl(s.effective_price_cents)}</div>
              </label>`).join('')}
          </div>`).join('')}`;
      $$('#bkBody .pitem').forEach((n) => n.onclick = (e) => {
        e.preventDefault();
        const id = Number(n.dataset.id);
        const i = state.sel.indexOf(id);
        i >= 0 ? state.sel.splice(i, 1) : state.sel.push(id);
        state.time = null;
        renderBooking();
      });
    }

    if (step === 2 && !state.staff.length) {
      body.innerHTML = '<div class="notice">Ainda não há profissionais cadastrados. A equipe precisa configurar profissionais e turnos no painel antes de liberar o agendamento online.</div>';
    }

    if (step === 2 && state.staff.length) {
      body.innerHTML = `
        <h3 class="pick-cat">Profissional</h3>
        <div class="pro-grid">
          ${state.staff.map((p) => `
            <button class="prob ${Number(state.staffId) === p.id ? 'on' : ''}" data-id="${p.id}">
              <span class="av" style="background:${p.color}22;color:${p.color}">${API.initials(p.name)}</span>
              <b>${esc(p.name)}</b><span class="tiny muted">${esc(p.specialty || p.role)}</span>
            </button>`).join('')}
        </div>
        <h3 class="pick-cat" style="margin-top:22px">Data</h3>
        <div class="dates">
        ${Array.from({ length: Math.min(60, Number(state.booking.maxDaysAhead || 21) + 1) }, (_, i) => addDays(today(), i)).map((d) => {
            const h = state.hours[weekdayOf(d)];
            const closed = !h || h.closed;
            return `<button class="dateb ${state.date === d ? 'on' : ''}" data-d="${d}" ${closed ? 'disabled' : ''}>
              <span>${DIAS[weekdayOf(d)]}</span><b>${d.slice(8, 10)}</b></button>`;
          }).join('')}
        </div>
        <p class="tiny muted" style="margin-top:10px">A agenda abre ${state.booking.maxDaysAhead} dias. Preciso de pelo menos ${state.booking.minAdvanceMin} min de antecedência.</p>`;
      $$('#bkBody .prob').forEach((b) => b.onclick = () => { state.staffId = Number(b.dataset.id); state.time = null; renderBooking(); });
      $$('#bkBody .dateb').forEach((b) => b.onclick = () => { state.date = b.dataset.d; state.time = null; renderBooking(); });
    }

    if (step === 3) {
      body.innerHTML = `<div id="slotBox"><span class="spin"></span> procurando horários...</div>`;
      loadSlots();
    }

    if (step === 4) {
      body.innerHTML = `
        <div class="field"><label>Seu nome *</label><input class="input" id="pName" placeholder="Como você quer ser chamado"></div>
        <div class="grid g2">
        <div class="field"><label>WhatsApp *</label><input class="input" id="pPhone" placeholder="(00) 00000-0000" inputmode="tel"></div>
          <div class="field"><label>E-mail</label><input class="input" id="pEmail" placeholder="opcional" inputmode="email"></div>
        </div>
        <div class="field"><label>Observação para o barbeiro</label><textarea class="input" id="pNotes" placeholder="ex.: máquina 2 nas laterais, mantenho a química de mês em mês"></textarea></div>
        ${state.sel.some((id) => (state.services.find((s) => s.id === id) || {}).is_chemical)
          ? `<div class="notice chem">🧪 <b>Procedimento químico</b> — faremos teste de mecha antes de aplicar qualquer produto. Avise aqui se você já usou henna, guanidina ou progressiva.</div>` : ''}
        <div class="summary">
          <div class="tiny muted">${esc(state.staff.find((p) => p.id === Number(state.staffId)).name)}</div>
          <b>${API.labelDate(state.date)} às ${state.time}</b>
          <div class="tiny muted">${state.sel.map((id) => esc((state.services.find((s) => s.id === id) || {}).name)).join(' + ')}</div>
          <div class="sumtot">${brl(selTotal())} <span class="tiny muted">· ${API.dur(selDur())}</span></div>
        </div>`;
    }

    if (step === 5) return; // tela de sucesso ja desenhada

    $('#bkNext').disabled = (step === 1 && !state.sel.length) || (step === 2 && (!state.staff.length || !state.staffId || !state.date)) || (step === 3 && !state.time);
    $('#bkNext').textContent = step === 4 ? 'Confirmar agendamento' : 'Continuar';
    $('#bkBack').style.visibility = step > 1 ? 'visible' : 'hidden';
    $('#bkFoot').style.display = step === 5 ? 'none' : 'flex';
    $('#bkTotal').innerHTML = state.sel.length ? `<b>${brl(selTotal())}</b> <span class="tiny muted">· ${API.dur(selDur())}</span>` : '';
  }

  async function loadSlots() {
    const box = $('#slotBox');
    try {
      const av = await API.get('/api/appointments/availability', { staff_id: state.staffId, date: state.date, service_ids: state.sel.join(',') });
      if (av.closed) { box.innerHTML = `<p class="muted">${esc(av.reason || 'Sem atendimento neste dia.')}</p>`; return; }
      const free = av.slots.filter((s) => s.available);
      box.innerHTML = `
        <p class="tiny muted">${esc(av.label)} · aberto ${av.open}–${av.close} · ${free.length} vaga(s)</p>
        ${free.length ? `<div class="slots">${free.map((s) => `<button class="slot ${state.time === s.time ? 'on' : ''}" data-t="${s.time}">${s.time}</button>`).join('')}</div>`
          : '<p class="muted">Sem vagas nessa data. Escolha outro dia ou outro profissional.</p>'}
        ${av.slots.filter((s) => !s.available).length ? `<details style="margin-top:14px"><summary class="tiny muted">horários indisponíveis</summary>
          <div class="slots" style="margin-top:8px;opacity:.5">${av.slots.filter((s) => !s.available).map((s) => `<button class="slot" disabled>${s.time}</button>`).join('')}</div></details>` : ''}`;
      $$('#slotBox .slot[data-t]').forEach((b) => b.onclick = () => { state.time = b.dataset.t; renderBooking(); });
    } catch (e) { box.innerHTML = ''; err(e); }
  }

  async function submitPublic() {
    const name = $('#pName').value.trim(); const phone = $('#pPhone').value.trim();
    if (!name || !phone) return toast('Preencha nome e WhatsApp', 'err');
    const btn = $('#bkNext'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> reservando...';
    try {
      const r = await API.post('/api/appointments/public', {
        name, phone, email: $('#pEmail').value.trim() || undefined, notes: $('#pNotes').value.trim() || undefined,
        staff_id: state.staffId, starts_at: `${state.date}T${state.time}`, items: state.sel.map((id) => ({ service_id: id })),
      });
      state.step = 5;
      $('#bkBody').innerHTML = `
        <div class="done">
          <div class="big">✔</div>
          <h2>Solicitação recebida</h2>
          <p class="muted">Sua reserva está pendente de confirmação pela equipe. Guarde o código abaixo para consulta.</p>
          <div class="code">${esc(r.data.code)}</div>
          <div class="summary">
            <b>${API.labelDate(r.data.starts_at.slice(0, 10))} às ${r.data.starts_at.slice(11, 16)}</b>
            <div class="tiny muted">${esc(r.data.staff_name)} · ${r.data.items.map((i) => esc(i.name)).join(' + ')}</div>
            <div class="sumtot">${brl(r.data.total_cents)} · Pagamento</div>
          </div>
          <div class="notice" style="margin-top:16px">
            <h3>Pagamento</h3>
            ${state.pix.key || state.pix.qrImageUrl || state.pix.copyPaste ? `
              ${state.pix.receiverName ? `<p>Titular: <b>${esc(state.pix.receiverName)}</b></p>` : ''}
              ${state.pix.key ? `<p>Chave ${state.pix.keyType ? `(${esc(state.pix.keyType)})` : ''}: <b class="mono">${esc(state.pix.key)}</b></p>` : ''}
              ${state.pix.qrImageUrl ? `<img src="${esc(state.pix.qrImageUrl)}" alt="QR Pix informado pelo salão" style="display:block;max-width:220px;max-height:220px;margin:12px auto">` : ''}
              ${state.pix.copyPaste ? `<label class="tiny muted" for="pixCopyText">Pix Copia e Cola</label><textarea id="pixCopyText" class="input" readonly>${esc(state.pix.copyPaste)}</textarea>` : ''}
              ${state.pix.copyPaste || state.pix.key ? '<button class="btn sm" id="copyPix">Copiar Pix</button>' : ''}
              ${state.pix.instructions ? `<p>${esc(state.pix.instructions)}</p>` : ''}
              <p class="tiny muted">A equipe confirmará o recebimento manualmente. Não considere o pagamento confirmado até receber essa confirmação.</p>
            ` : '<p>Os dados de recebimento Pix ainda não foram cadastrados. Não faça transferência para outra chave; aguarde a equipe entrar em contato.</p>'}
          </div>
          <div class="row" style="justify-content:center;margin-top:18px">
            ${state.salon.whatsapp ? `<a class="btn gold" href="https://wa.me/${String(state.salon.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent('Oi! Acabei de agendar pelo site, código ' + r.data.code)}" target="_blank" rel="noopener">Avisar no WhatsApp</a>` : ''}
            <a class="btn" href="/valores">Ver valores</a>
          </div>
          <p class="tiny muted" style="margin-top:16px">Chegue 5 minutos antes. A reserva permanece pendente até confirmação da equipe. Cancelamentos com menos de ${state.booking.cancelCutoffHours}h de antecedência contam como falta.</p>
        </div>`;
      const copyButton = $('#copyPix');
      if (copyButton) copyButton.onclick = async () => {
        const value = state.pix.copyPaste || state.pix.key;
        try { await navigator.clipboard.writeText(value); toast('Dados Pix copiados', 'ok'); }
        catch (_) { window.prompt('Copie os dados Pix:', value); }
      };
      $('#bkFoot').style.display = 'none';
      $('#bkSteps').innerHTML = ['1. Serviço', '2. Profissional e data', '3. Horário', '4. Seus dados', '5. Confirmação'].map((l, i) => `<div class="wstep done"><span>✓</span>${l}</div>`).join('');
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Confirmar agendamento';
      if (e.status === 409) { toast(e.message, 'err'); state.step = 3; state.time = null; renderBooking(); } else err(e);
    }
  }

  function bindBookingPage() {
    if (!$('#bkSteps')) return;
    const pre = sessionStorage.getItem('bruno-souza.bookPrefill');
    if (pre) { state.sel = JSON.parse(pre); sessionStorage.removeItem('bruno-souza.bookPrefill'); }
    state.step = 1;
    state.staffId = state.staff[0] && state.staff[0].id;
    state.date = (() => { for (let i = 0; i <= Math.min(60, Number(state.booking.maxDaysAhead || 21)); i += 1) { const d = addDays(today(), i); const h = state.hours[weekdayOf(d)]; if (h && !h.closed) return d; } return today(); })();
    $('#bkNext').onclick = () => {
      if (state.step === 4) return submitPublic();
      state.step += 1; renderBooking();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    $('#bkBack').onclick = () => { state.step -= 1; renderBooking(); };
    renderBooking();
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await load();
      renderPrices();
      bindBookingPage();
    } catch (e) {
      const box = $('#priceList') || $('#bkBody');
      if (box) box.innerHTML = `<p class="muted">Não foi possível carregar (${esc(e.message)}). Verifique se o servidor está ativo.</p>`;
    }
  });
})();







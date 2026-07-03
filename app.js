(function(){
  'use strict';

  const state = {
    sb: null,
    session: null,
    user: null,
    orgs: [],
    org: null,
    parts: [],
    sales: [],
    tab: 'dashboard',
    loading: false
  };

  const $ = (sel, root=document) => root.querySelector(sel);
  const $$ = (sel, root=document) => Array.from(root.querySelectorAll(sel));
  const app = () => document.getElementById('app');
  const toastBox = () => document.getElementById('toast');

  window.addEventListener('error', (ev) => showFatal('Erro de JavaScript', ev.message || String(ev.error || ev)));
  window.addEventListener('unhandledrejection', (ev) => showFatal('Erro inesperado', errMsg(ev.reason)));

  document.addEventListener('DOMContentLoaded', init);

  function cfg(){ return window.NEXPARTS_CONFIG || {}; }
  function validConfig(){
    const c = cfg();
    return c.SUPABASE_URL && c.SUPABASE_ANON_KEY && !String(c.SUPABASE_URL).includes('COLE_AQUI') && !String(c.SUPABASE_ANON_KEY).includes('COLE_AQUI');
  }
  function escapeHtml(v){
    return String(v ?? '').replace(/[&<>'"]/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[s]));
  }
  function money(v){
    const n = Number(v || 0);
    return n.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  }
  function dateBR(v){
    if(!v) return '-';
    return new Date(v).toLocaleString('pt-BR');
  }
  function num(v){
    if(v === '' || v === null || v === undefined) return 0;
    const s = String(v).replace(/[R$\s.]/g,'').replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }
  function int(v){ return Math.max(0, parseInt(v || 0, 10) || 0); }
  function uid(){ return Math.random().toString(36).slice(2) + Date.now().toString(36); }
  function errMsg(err){
    if(!err) return 'Erro desconhecido.';
    if(typeof err === 'string') return err;
    if(err.message) return err.message;
    try{return JSON.stringify(err, null, 2)}catch(e){return String(err)}
  }
  function toast(msg, type='default'){
    const el = document.createElement('div');
    el.className = `toast-item ${type}`;
    el.textContent = msg;
    toastBox().appendChild(el);
    setTimeout(()=> el.remove(), 4200);
  }
  function setLoading(flag){
    state.loading = flag;
    $$('button').forEach(btn => {
      if(flag){ btn.dataset.oldDisabled = btn.disabled ? '1' : '0'; btn.disabled = true; }
      else if(btn.dataset.oldDisabled !== '1'){ btn.disabled = false; }
    });
  }

  async function init(){
    renderBoot('Conferindo configuração...');
    try{
      if(!window.supabase || !window.supabase.createClient){
        renderConfigError('A biblioteca do Supabase não carregou.', 'Confirme se o computador está com internet e se a Netlify não bloqueou o CDN.');
        return;
      }
      if(!validConfig()){
        renderConfigError('Configuração do Supabase incompleta.', 'Abra o arquivo config.js e cole SUPABASE_URL e SUPABASE_ANON_KEY. Use a anon public key, não use service_role.');
        return;
      }
      const c = cfg();
      state.sb = window.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      const { data, error } = await state.sb.auth.getSession();
      if(error) throw error;
      state.session = data.session || null;
      state.user = state.session?.user || null;
      state.sb.auth.onAuthStateChange((_event, session) => {
        state.session = session || null;
        state.user = session?.user || null;
      });
      if(!state.user) renderAuth('login');
      else await loadAfterLogin();
    }catch(err){
      showFatal('Falha ao iniciar sistema', errMsg(err));
    }
  }

  function renderBoot(msg){
    app().innerHTML = `<section class="boot-screen"><div class="loader"></div><h1>${escapeHtml(msg || 'Carregando...')}</h1><p>Se demorar muito, aperte Ctrl + F5.</p></section>`;
  }

  function renderConfigError(title, detail){
    app().innerHTML = `<section class="error-wrap"><div class="error-card">
      <div class="brand-row"><div class="logo-box">NP</div><div><p class="eyebrow">Configuração</p><h1>${escapeHtml(title)}</h1></div></div>
      <p>${escapeHtml(detail)}</p>
      <div class="notice"><b>Como resolver:</b><br>1. Abra <b>config.js</b>.<br>2. Cole sua URL do Supabase.<br>3. Cole sua <b>anon public key</b>.<br>4. Salve e recarregue a página com Ctrl + F5.</div>
      <pre>Arquivo esperado:
window.NEXPARTS_CONFIG = {
  SUPABASE_URL: "https://seuprojeto.supabase.co",
  SUPABASE_ANON_KEY: "sua_anon_public_key"
};</pre>
    </div></section>`;
  }

  function showFatal(title, detail){
    if(!app()) return;
    app().innerHTML = `<section class="error-wrap"><div class="error-card">
      <div class="brand-row"><div class="logo-box">NP</div><div><p class="eyebrow">Erro encontrado</p><h1>${escapeHtml(title)}</h1></div></div>
      <p>O sistema não ficou em branco. Ele parou para mostrar exatamente o problema abaixo:</p>
      <pre>${escapeHtml(detail)}</pre>
      <div class="notice">Tente apertar <b>Ctrl + F5</b>. Se continuar, confira se você rodou o arquivo <b>supabase.sql</b> inteiro no Supabase e se o <b>config.js</b> está correto.</div>
      <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn" onclick="location.reload()">Recarregar</button></div>
    </div></section>`;
  }

  function renderAuth(mode='login'){
    const isLogin = mode === 'login';
    app().innerHTML = `<section class="auth-wrap"><div class="auth-card">
      <div class="brand-row"><div class="logo-box">NP</div><div><p class="eyebrow">${escapeHtml(cfg().AGENCY_NAME || 'NexSite Agency')}</p><h1>${escapeHtml(cfg().APP_NAME || 'NexParts Cloud')}</h1><p>Estoque online com login, fotos, vendas, lucro e acesso de qualquer lugar.</p></div></div>
      <div class="tabs"><button class="tab-btn ${isLogin?'active':''}" data-auth-tab="login">Entrar</button><button class="tab-btn ${!isLogin?'active':''}" data-auth-tab="signup">Criar conta</button></div>
      <form id="authForm" class="form-grid">
        <input type="hidden" name="mode" value="${isLogin?'login':'signup'}">
        <div class="field"><label>Email</label><input type="email" name="email" autocomplete="email" required placeholder="seuemail@gmail.com"></div>
        <div class="field"><label>Senha</label><input type="password" name="password" autocomplete="current-password" required minlength="6" placeholder="mínimo 6 caracteres"></div>
        <button class="btn full" type="submit">${isLogin?'Entrar no sistema':'Criar conta grátis'}</button>
      </form>
      <p class="hint" style="text-align:center;margin-top:18px">Banco online Supabase • Fotos na nuvem • Responsivo</p>
    </div></section>`;
    $$('[data-auth-tab]').forEach(btn => btn.addEventListener('click', () => renderAuth(btn.dataset.authTab)));
    $('#authForm').addEventListener('submit', handleAuth);
  }

  async function handleAuth(ev){
    ev.preventDefault();
    setLoading(true);
    try{
      const fd = new FormData(ev.currentTarget);
      const email = String(fd.get('email')).trim();
      const password = String(fd.get('password'));
      const mode = fd.get('mode');
      if(mode === 'signup'){
        const { data, error } = await state.sb.auth.signUp({ email, password });
        if(error) throw error;
        if(data.session){
          state.session = data.session;
          state.user = data.user;
          toast('Conta criada e login realizado.', 'ok');
          await loadAfterLogin();
        }else{
          toast('Conta criada. Confirme seu email e depois faça login.', 'ok');
          renderAuth('login');
        }
      }else{
        const { data, error } = await state.sb.auth.signInWithPassword({ email, password });
        if(error) throw error;
        state.session = data.session;
        state.user = data.user;
        toast('Login realizado com sucesso.', 'ok');
        await loadAfterLogin();
      }
    }catch(err){ toast('Erro: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }

  async function loadAfterLogin(){
    renderBoot('Carregando estoque...');
    await loadOrgs();
    if(!state.orgs.length){ renderOnboarding(); return; }
    const saved = localStorage.getItem('nexparts_org_id');
    state.org = state.orgs.find(o => o.id === saved) || state.orgs[0];
    localStorage.setItem('nexparts_org_id', state.org.id);
    await refreshData();
    renderShell('dashboard');
  }

  async function loadOrgs(){
    const { data: memberRows, error: memberErr } = await state.sb
      .from('memberships')
      .select('org_id, role')
      .eq('user_id', state.user.id)
      .order('created_at', { ascending: true });
    if(memberErr) throw memberErr;
    const ids = (memberRows || []).map(r => r.org_id);
    if(!ids.length){ state.orgs = []; return; }
    const { data: orgRows, error: orgErr } = await state.sb
      .from('organizations')
      .select('*')
      .in('id', ids)
      .order('created_at', { ascending: true });
    if(orgErr) throw orgErr;
    state.orgs = (orgRows || []).map(org => ({...org, role: (memberRows || []).find(m => m.org_id === org.id)?.role || 'member'}));
  }

  function renderOnboarding(){
    app().innerHTML = `<section class="onboarding-wrap"><div class="onboarding-card">
      <div class="brand-row"><div class="logo-box">NP</div><div><p class="eyebrow">Primeiro acesso</p><h1>Criar ou entrar em um estoque</h1><p>Você está logado. Agora crie o estoque principal ou entre usando um código de convite.</p></div></div>
      <div class="panel" style="margin-bottom:14px">
        <h3>Criar estoque principal</h3>
        <form id="createOrgForm" class="form-grid">
          <div class="field"><label>Nome do estoque/loja</label><input name="name" required placeholder="Ex: NexParts Auto Peças"></div>
          <button class="btn" type="submit">Criar estoque</button>
        </form>
      </div>
      <div class="panel">
        <h3>Entrar em estoque existente</h3>
        <form id="joinOrgForm" class="form-grid">
          <div class="field"><label>Código de convite</label><input name="invite" required placeholder="Ex: ABC12345"></div>
          <button class="btn secondary" type="submit">Entrar com convite</button>
        </form>
      </div>
      <button class="btn danger full" id="logoutBtn">Sair da conta</button>
    </div></section>`;
    $('#createOrgForm').addEventListener('submit', createOrg);
    $('#joinOrgForm').addEventListener('submit', joinOrg);
    $('#logoutBtn').addEventListener('click', logout);
  }

  async function createOrg(ev){
    ev.preventDefault(); setLoading(true);
    try{
      const name = String(new FormData(ev.currentTarget).get('name')).trim();
      const invite = makeInvite();
      const { data: org, error } = await state.sb.from('organizations').insert({ name, invite_code: invite, created_by: state.user.id }).select('*').single();
      if(error) throw error;
      const { error: memErr } = await state.sb.from('memberships').insert({ org_id: org.id, user_id: state.user.id, role: 'admin' });
      if(memErr) throw memErr;
      toast('Estoque criado com sucesso.', 'ok');
      await loadAfterLogin();
    }catch(err){ toast('Erro ao criar estoque: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }
  function makeInvite(){ return Math.random().toString(36).slice(2,10).toUpperCase(); }

  async function joinOrg(ev){
    ev.preventDefault(); setLoading(true);
    try{
      const invite = String(new FormData(ev.currentTarget).get('invite')).trim().toUpperCase();
      const { error } = await state.sb.rpc('join_organization_by_invite', { p_invite_code: invite });
      if(error) throw error;
      toast('Você entrou no estoque.', 'ok');
      await loadAfterLogin();
    }catch(err){ toast('Erro ao entrar: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }

  async function refreshData(){
    if(!state.org) return;
    const [{data: parts, error: partsErr}, {data: sales, error: salesErr}] = await Promise.all([
      state.sb.from('parts').select('*').eq('org_id', state.org.id).order('created_at', { ascending:false }),
      state.sb.from('sales').select('*, parts(name, code, car_model)').eq('org_id', state.org.id).order('sold_at', { ascending:false }).limit(500)
    ]);
    if(partsErr) throw partsErr;
    if(salesErr) throw salesErr;
    state.parts = parts || [];
    state.sales = sales || [];
  }

  function renderShell(tab='dashboard'){
    state.tab = tab;
    app().innerHTML = `<div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="side-brand"><div class="logo-box">NP</div><div><strong>NexParts</strong><span>${escapeHtml(state.org?.name || '')}</span></div></div>
        <nav class="nav">
          ${navBtn('dashboard','📊','Dashboard')}
          ${navBtn('parts','🚗','Estoque')}
          ${navBtn('new','➕','Cadastrar peça')}
          ${navBtn('sales','💰','Vendas')}
          ${navBtn('import','📥','Importar')}
          ${navBtn('config','⚙️','Config')}
        </nav>
        <div class="side-bottom">
          <div class="footer-credit">${escapeHtml(cfg().AGENCY_NAME || 'NexSite Agency')}<br>${escapeHtml(cfg().AGENCY_INSTAGRAM || '@agencynexsite')}</div>
          <button class="btn danger" id="logoutBtnSide">Sair</button>
        </div>
      </aside>
      <section class="content">
        <div class="topbar"><div><button class="btn secondary mobile-menu" id="menuBtn">☰ Menu</button><h2>${titleFor(tab)}</h2><span class="org-pill">⚡ ${escapeHtml(state.org?.name || 'Estoque')}</span></div><div class="actions"><button class="btn secondary" id="syncBtn">Atualizar</button><button class="btn" id="quickNewBtn">+ Nova peça</button></div></div>
        <div id="view"></div>
      </section>
    </div>`;
    $$('.nav button').forEach(btn => btn.addEventListener('click', () => renderShell(btn.dataset.tab)));
    $('#logoutBtnSide').addEventListener('click', logout);
    $('#syncBtn').addEventListener('click', async()=>{ await safeRefresh(); renderShell(state.tab); toast('Atualizado.', 'ok'); });
    $('#quickNewBtn').addEventListener('click', () => renderShell('new'));
    const menuBtn = $('#menuBtn');
    if(menuBtn) menuBtn.addEventListener('click', () => $('#sidebar').classList.toggle('open'));
    renderView(tab);
  }
  function navBtn(tab, icon, label){ return `<button data-tab="${tab}" class="${state.tab===tab?'active':''}">${icon} ${label}</button>`; }
  function titleFor(tab){ return ({dashboard:'Dashboard',parts:'Estoque de peças',new:'Cadastrar peça',sales:'Vendas e lucro',import:'Importação',config:'Configurações'})[tab] || 'NexParts'; }
  async function safeRefresh(){ try{ await refreshData(); }catch(err){ toast('Erro ao atualizar: '+errMsg(err),'error'); } }

  function renderView(tab){
    if(tab === 'dashboard') return renderDashboard();
    if(tab === 'parts') return renderParts();
    if(tab === 'new') return renderPartForm();
    if(tab === 'sales') return renderSales();
    if(tab === 'import') return renderImport();
    if(tab === 'config') return renderConfig();
  }

  function renderDashboard(){
    const parts = state.parts;
    const sales = state.sales;
    const stockValue = parts.reduce((s,p)=>s + Number(p.price || 0) * Number(p.quantity || 0),0);
    const costValue = parts.reduce((s,p)=>s + Number(p.cost || 0) * Number(p.quantity || 0),0);
    const revenue = sales.reduce((s,v)=>s + Number(v.sale_price || 0),0);
    const profit = sales.reduce((s,v)=>s + Number(v.profit || 0),0);
    const available = parts.filter(p => p.status === 'disponivel' && Number(p.quantity || 0) > 0).length;
    const sold = parts.filter(p => p.status === 'vendido' || Number(p.quantity || 0) <= 0).length;
    $('#view').innerHTML = `<div class="stats-grid">
      ${stat('Peças cadastradas', parts.length, 'Total no sistema')}
      ${stat('Disponíveis', available, sold + ' vendidas/zeradas')}
      ${stat('Valor em estoque', money(stockValue), 'Custo: '+money(costValue))}
      ${stat('Lucro registrado', money(profit), 'Faturamento: '+money(revenue))}
    </div>
    <div class="panel"><div class="panel-head"><h3>Visão rápida</h3></div>
      <div class="kpi-list">
        <div class="notice"><b>Prioridade de venda rápida</b><br>Anuncie primeiro peças populares, faróis, lanternas, retrovisores, acabamentos e peças pequenas fáceis de enviar.</div>
        <div class="notice"><b>Rotina diária</b><br>Cadastre 20 peças por dia, atualize anúncios, responda rápido e registre cada venda para medir lucro real.</div>
      </div>
    </div>
    <div class="panel"><div class="panel-head"><h3>Últimas vendas</h3><button class="btn secondary" data-go="sales">Ver todas</button></div>${salesTable(sales.slice(0,8))}</div>
    <div class="panel"><div class="panel-head"><h3>Peças recentes</h3><button class="btn secondary" data-go="parts">Ver estoque</button></div>${parts.length ? `<div class="parts-grid">${parts.slice(0,6).map(partCard).join('')}</div>` : empty('Nenhuma peça cadastrada ainda.')}</div>`;
    $$('[data-go]').forEach(b=>b.addEventListener('click',()=>renderShell(b.dataset.go)));
    bindPartActions();
  }
  function stat(label,value,small){ return `<div class="stat-card"><div class="stat-label">${escapeHtml(label)}</div><div class="stat-value">${escapeHtml(value)}</div><div class="stat-small">${escapeHtml(small)}</div></div>`; }
  function empty(msg){ return `<div class="empty">${escapeHtml(msg)}</div>`; }

  function renderParts(){
    $('#view').innerHTML = `<div class="panel">
      <div class="filters">
        <input id="searchInput" placeholder="Buscar por peça, código, carro, marca...">
        <select id="statusFilter"><option value="">Status</option><option value="disponivel">Disponível</option><option value="reservado">Reservado</option><option value="vendido">Vendido</option><option value="encalhado">Encalhado</option><option value="avariado">Avariado</option></select>
        <select id="conditionFilter"><option value="">Estado</option><option value="novo">Novo</option><option value="usado">Usado</option><option value="recondicionado">Recondicionado</option><option value="com detalhe">Com detalhe</option></select>
        <input id="brandFilter" placeholder="Marca">
        <button class="btn secondary" id="clearFilters">Limpar</button>
      </div>
      <div id="partsList"></div>
    </div>`;
    ['searchInput','statusFilter','conditionFilter','brandFilter'].forEach(id => $('#'+id).addEventListener('input', updatePartsList));
    $('#clearFilters').addEventListener('click',()=>{['searchInput','statusFilter','conditionFilter','brandFilter'].forEach(id => $('#'+id).value=''); updatePartsList();});
    updatePartsList();
  }
  function updatePartsList(){
    const q = ($('#searchInput')?.value || '').toLowerCase().trim();
    const st = $('#statusFilter')?.value || '';
    const cond = $('#conditionFilter')?.value || '';
    const brand = ($('#brandFilter')?.value || '').toLowerCase().trim();
    const filtered = state.parts.filter(p => {
      const hay = [p.name,p.code,p.brand,p.car_model,p.category,p.compatibility,p.location,p.shelf,p.notes].join(' ').toLowerCase();
      return (!q || hay.includes(q)) && (!st || p.status === st) && (!cond || p.condition === cond) && (!brand || String(p.brand||'').toLowerCase().includes(brand));
    });
    $('#partsList').innerHTML = filtered.length ? `<div class="parts-grid">${filtered.map(partCard).join('')}</div>` : empty('Nenhuma peça encontrada com esses filtros.');
    bindPartActions();
  }
  function partCard(p){
    const statusClass = p.status === 'disponivel' ? 'ok' : p.status === 'vendido' ? 'danger' : 'warn';
    return `<article class="part-card" data-id="${p.id}">
      <div class="part-img">${p.photo_url ? `<img src="${escapeHtml(p.photo_url)}" alt="${escapeHtml(p.name)}">` : 'Sem foto'}</div>
      <div class="part-body">
        <div><div class="part-title">${escapeHtml(p.name || 'Peça sem nome')}</div><p class="hint">${escapeHtml(p.brand || '')} ${escapeHtml(p.car_model || '')} ${p.year_start?escapeHtml(p.year_start):''}${p.year_end?' - '+escapeHtml(p.year_end):''}</p></div>
        <div class="meta"><span class="badge gold">Qtd: ${escapeHtml(p.quantity ?? 0)}</span><span class="badge ${statusClass}">${escapeHtml(p.status || 'disponivel')}</span><span class="badge">${escapeHtml(p.condition || 'usado')}</span>${p.code?`<span class="badge">Cod: ${escapeHtml(p.code)}</span>`:''}</div>
        <div class="price-row"><div><div class="price">${money(p.price)}</div><div class="cost">Custo: ${money(p.cost)} • Mín: ${money(p.min_price)}</div></div></div>
        <div class="actions"><button class="btn" data-action="sell" data-id="${p.id}">Vender</button><button class="btn secondary" data-action="edit" data-id="${p.id}">Editar</button><button class="btn danger" data-action="delete" data-id="${p.id}">Excluir</button></div>
      </div>
    </article>`;
  }
  function bindPartActions(){
    $$('[data-action="sell"]').forEach(b=>b.addEventListener('click',()=>openSaleModal(b.dataset.id)));
    $$('[data-action="edit"]').forEach(b=>b.addEventListener('click',()=>renderPartForm(b.dataset.id)));
    $$('[data-action="delete"]').forEach(b=>b.addEventListener('click',()=>deletePart(b.dataset.id)));
  }

  function renderPartForm(id=null){
    const p = id ? state.parts.find(x=>x.id===id) : null;
    state.tab = 'new';
    $('#view').innerHTML = `<div class="panel"><div class="panel-head"><h3>${p?'Editar peça':'Cadastrar nova peça'}</h3>${p?'<button class="btn secondary" id="cancelEdit">Cancelar edição</button>':''}</div>
      <form id="partForm" class="form-grid" enctype="multipart/form-data">
        <input type="hidden" name="id" value="${escapeHtml(p?.id || '')}">
        <div class="form-grid form-two">
          ${field('Nome da peça','name',p?.name,'Ex: Farol direito')}
          ${field('Código','code',p?.code,'Código original/interno')}
          ${field('Categoria','category',p?.category,'Ex: Farol, Lanterna, Motor')}
          ${field('Marca','brand',p?.brand,'Ex: Chevrolet')}
          ${field('Modelo/Carro','car_model',p?.car_model,'Ex: Corsa, Gol G5')}
          ${field('Compatibilidade','compatibility',p?.compatibility,'Ex: 2008 a 2012')}
          ${field('Ano inicial','year_start',p?.year_start,'2008','number')}
          ${field('Ano final','year_end',p?.year_end,'2012','number')}
          ${selectField('Estado','condition',p?.condition || 'usado',['novo','usado','recondicionado','com detalhe'])}
          ${selectField('Status','status',p?.status || 'disponivel',['disponivel','reservado','vendido','encalhado','avariado'])}
          ${field('Quantidade','quantity',p?.quantity ?? 1,'1','number')}
          ${field('Custo','cost',p?.cost ?? 0,'0,00','text')}
          ${field('Preço anunciado','price',p?.price ?? 0,'0,00','text')}
          ${field('Preço mínimo','min_price',p?.min_price ?? 0,'0,00','text')}
          ${field('Localização','location',p?.location,'Ex: Estoque 1')}
          ${field('Prateleira','shelf',p?.shelf,'Ex: A3')}
          ${field('Procedência','origin',p?.origin,'Ex: NF, veículo desmontado, compra')}
          ${field('Canais anunciados','channels',Array.isArray(p?.channels)?p.channels.join(', '):(p?.channels||''),'Facebook, OLX, ML')}
        </div>
        <div class="field"><label>Observações</label><textarea name="notes" placeholder="Detalhes, avarias, testes, aplicação...">${escapeHtml(p?.notes || '')}</textarea></div>
        <div class="form-grid form-two">
          <div class="field"><label>Foto da peça</label><input type="file" name="photo" accept="image/*"><span class="hint">A foto sobe para o Supabase Storage.</span></div>
          <div class="photo-preview" id="photoPreview">${p?.photo_url ? `<img src="${escapeHtml(p.photo_url)}" alt="preview">` : 'Preview da foto'}</div>
        </div>
        <button class="btn full" type="submit">${p?'Salvar alterações':'Cadastrar peça'}</button>
      </form>
    </div>`;
    $('#partForm').addEventListener('submit', savePart);
    const cancel = $('#cancelEdit'); if(cancel) cancel.addEventListener('click',()=>renderShell('parts'));
    $('[name="photo"]').addEventListener('change', previewPhoto);
  }
  function field(label,name,value='',placeholder='',type='text'){
    return `<div class="field"><label>${escapeHtml(label)}</label><input type="${type}" name="${name}" value="${escapeHtml(value ?? '')}" placeholder="${escapeHtml(placeholder)}"></div>`;
  }
  function selectField(label,name,value,options){
    return `<div class="field"><label>${escapeHtml(label)}</label><select name="${name}">${options.map(o=>`<option value="${escapeHtml(o)}" ${o===value?'selected':''}>${escapeHtml(o)}</option>`).join('')}</select></div>`;
  }
  function previewPhoto(ev){
    const file = ev.target.files?.[0];
    if(!file) return;
    const url = URL.createObjectURL(file);
    $('#photoPreview').innerHTML = `<img src="${url}" alt="preview">`;
  }

  async function savePart(ev){
    ev.preventDefault(); setLoading(true);
    try{
      const fd = new FormData(ev.currentTarget);
      const id = String(fd.get('id') || '');
      const old = id ? state.parts.find(p=>p.id===id) : null;
      let photoUrl = old?.photo_url || null;
      const file = fd.get('photo');
      if(file && file.size){ photoUrl = await uploadPhoto(file); }
      const payload = {
        org_id: state.org.id,
        name: String(fd.get('name') || '').trim() || 'Peça sem nome',
        code: clean(fd.get('code')),
        category: clean(fd.get('category')),
        brand: clean(fd.get('brand')),
        car_model: clean(fd.get('car_model')),
        compatibility: clean(fd.get('compatibility')),
        year_start: fd.get('year_start') ? int(fd.get('year_start')) : null,
        year_end: fd.get('year_end') ? int(fd.get('year_end')) : null,
        condition: String(fd.get('condition') || 'usado'),
        status: String(fd.get('status') || 'disponivel'),
        quantity: int(fd.get('quantity')),
        cost: num(fd.get('cost')),
        price: num(fd.get('price')),
        min_price: num(fd.get('min_price')),
        location: clean(fd.get('location')),
        shelf: clean(fd.get('shelf')),
        origin: clean(fd.get('origin')),
        channels: String(fd.get('channels') || '').split(',').map(x=>x.trim()).filter(Boolean),
        notes: clean(fd.get('notes')),
        photo_url: photoUrl,
        created_by: state.user.id,
        updated_at: new Date().toISOString()
      };
      if(id){
        const { error } = await state.sb.from('parts').update(payload).eq('id', id).eq('org_id', state.org.id);
        if(error) throw error;
        toast('Peça atualizada.', 'ok');
      }else{
        const { error } = await state.sb.from('parts').insert(payload);
        if(error) throw error;
        toast('Peça cadastrada.', 'ok');
      }
      await refreshData();
      renderShell('parts');
    }catch(err){ toast('Erro ao salvar peça: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }
  function clean(v){ const s = String(v ?? '').trim(); return s || null; }
  async function uploadPhoto(file){
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');
    const path = `${state.org.id}/${Date.now()}-${uid()}.${ext}`;
    const { error } = await state.sb.storage.from('part-photos').upload(path, file, { cacheControl: '3600', upsert: false });
    if(error) throw new Error('Falha ao enviar foto. Confirme se o bucket part-photos foi criado pelo SQL. Detalhe: ' + errMsg(error));
    const { data } = state.sb.storage.from('part-photos').getPublicUrl(path);
    return data.publicUrl;
  }

  function openSaleModal(id){
    const p = state.parts.find(x=>x.id===id);
    if(!p) return;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `<div class="modal"><div class="modal-head"><h3>Vender peça</h3><button class="close-btn" type="button">×</button></div>
      <div class="notice"><b>${escapeHtml(p.name)}</b><br>Quantidade atual: ${escapeHtml(p.quantity || 0)} • Preço: ${money(p.price)}</div>
      <form id="saleForm" class="form-grid" style="margin-top:14px">
        <input type="hidden" name="part_id" value="${p.id}">
        <div class="form-grid form-two">
          ${field('Cliente','buyer_name','','Nome do cliente')}
          ${field('Telefone','buyer_phone','','WhatsApp')}
          ${field('Canal da venda','channel','','Facebook, OLX, Oficina...')}
          ${field('Quantidade','quantity',1,'1','number')}
          ${field('Valor total vendido','sale_price',p.price || 0,'0,00','text')}
          ${field('Observação','notes','','Entrega, garantia, retirada...')}
        </div>
        <button class="btn full" type="submit">Confirmar venda</button>
      </form></div>`;
    document.body.appendChild(modal);
    $('.close-btn', modal).addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',(e)=>{ if(e.target===modal) modal.remove(); });
    $('#saleForm', modal).addEventListener('submit', async (ev)=>{ await saveSale(ev); modal.remove(); });
  }

  async function saveSale(ev){
    ev.preventDefault(); setLoading(true);
    try{
      const fd = new FormData(ev.currentTarget);
      const partId = String(fd.get('part_id'));
      const p = state.parts.find(x=>x.id===partId);
      if(!p) throw new Error('Peça não encontrada.');
      const qty = int(fd.get('quantity')) || 1;
      const currentQty = int(p.quantity);
      if(qty > currentQty) throw new Error('Quantidade vendida maior que o estoque disponível.');
      const salePrice = num(fd.get('sale_price'));
      const costSnapshot = Number(p.cost || 0) * qty;
      const profit = salePrice - costSnapshot;
      const salePayload = {
        org_id: state.org.id,
        part_id: partId,
        buyer_name: clean(fd.get('buyer_name')),
        buyer_phone: clean(fd.get('buyer_phone')),
        channel: clean(fd.get('channel')),
        quantity: qty,
        sale_price: salePrice,
        cost_snapshot: costSnapshot,
        profit,
        notes: clean(fd.get('notes')),
        sold_by: state.user.id
      };
      const { error: saleErr } = await state.sb.from('sales').insert(salePayload);
      if(saleErr) throw saleErr;
      const remaining = currentQty - qty;
      const { error: updErr } = await state.sb.from('parts').update({ quantity: remaining, status: remaining <= 0 ? 'vendido' : p.status, updated_at: new Date().toISOString() }).eq('id', partId).eq('org_id', state.org.id);
      if(updErr) throw updErr;
      toast('Venda registrada e estoque baixado.', 'ok');
      await refreshData();
      renderShell('sales');
    }catch(err){ toast('Erro na venda: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }

  async function deletePart(id){
    if(!confirm('Excluir esta peça? Essa ação não apaga vendas já registradas.')) return;
    setLoading(true);
    try{
      const { error } = await state.sb.from('parts').delete().eq('id', id).eq('org_id', state.org.id);
      if(error) throw error;
      toast('Peça excluída.', 'ok');
      await refreshData();
      renderShell('parts');
    }catch(err){ toast('Erro ao excluir: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }

  function renderSales(){
    const revenue = state.sales.reduce((s,v)=>s + Number(v.sale_price || 0),0);
    const profit = state.sales.reduce((s,v)=>s + Number(v.profit || 0),0);
    $('#view').innerHTML = `<div class="stats-grid">${stat('Vendas registradas', state.sales.length, 'Histórico salvo online')}${stat('Faturamento', money(revenue), 'Total vendido')}${stat('Lucro', money(profit), 'Com base no custo cadastrado')}${stat('Ticket médio', money(state.sales.length? revenue/state.sales.length : 0), 'Média por venda')}</div><div class="panel"><div class="panel-head"><h3>Histórico de vendas</h3><button class="btn secondary" id="exportSales">Exportar CSV</button></div>${salesTable(state.sales)}</div>`;
    $('#exportSales').addEventListener('click',()=>exportCSV('vendas-nexparts.csv', state.sales.map(s=>({data:s.sold_at,peca:s.parts?.name || '',codigo:s.parts?.code || '',cliente:s.buyer_name || '',telefone:s.buyer_phone || '',canal:s.channel || '',quantidade:s.quantity,valor:s.sale_price,custo:s.cost_snapshot,lucro:s.profit,obs:s.notes || ''}))));
  }
  function salesTable(rows){
    if(!rows.length) return empty('Nenhuma venda registrada ainda.');
    return `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Peça</th><th>Cliente</th><th>Canal</th><th>Qtd</th><th>Valor</th><th>Lucro</th></tr></thead><tbody>${rows.map(s=>`<tr><td>${escapeHtml(dateBR(s.sold_at))}</td><td><b>${escapeHtml(s.parts?.name || 'Peça')}</b><br><span class="hint">${escapeHtml(s.parts?.code || '')} ${escapeHtml(s.parts?.car_model || '')}</span></td><td>${escapeHtml(s.buyer_name || '-')}<br><span class="hint">${escapeHtml(s.buyer_phone || '')}</span></td><td>${escapeHtml(s.channel || '-')}</td><td>${escapeHtml(s.quantity || 1)}</td><td>${money(s.sale_price)}</td><td>${money(s.profit)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function renderImport(){
    $('#view').innerHTML = `<div class="panel"><div class="panel-head"><h3>Importar Excel ou CSV</h3></div>
      <div class="import-box">
        <p>Você pode importar uma planilha com colunas como: Nome, Código, Carro, Marca, Estado, Quantidade, Custo, Valor, Localização, Prateleira, Observação.</p>
        <input id="importFile" type="file" accept=".xlsx,.xls,.csv">
        <div class="actions" style="margin-top:14px"><button class="btn" id="doImport">Importar planilha</button><button class="btn secondary" id="exportParts">Exportar estoque CSV</button></div>
      </div>
      <div class="notice" style="margin-top:16px">Dica: quanto mais limpa estiver a planilha, melhor. O sistema tenta reconhecer nomes parecidos de colunas automaticamente.</div>
    </div>`;
    $('#doImport').addEventListener('click', importFile);
    $('#exportParts').addEventListener('click',()=>exportCSV('estoque-nexparts.csv', state.parts));
  }
  async function importFile(){
    const file = $('#importFile').files?.[0];
    if(!file){ toast('Selecione um arquivo primeiro.', 'error'); return; }
    setLoading(true);
    try{
      const rows = await readSpreadsheet(file);
      if(!rows.length) throw new Error('Planilha vazia.');
      const payloads = rows.map(mapImportRow).filter(r=>r.name);
      if(!payloads.length) throw new Error('Não consegui identificar peças na planilha.');
      const { error } = await state.sb.from('parts').insert(payloads);
      if(error) throw error;
      toast(`${payloads.length} peças importadas.`, 'ok');
      await refreshData();
      renderShell('parts');
    }catch(err){ toast('Erro na importação: ' + errMsg(err), 'error'); }
    finally{ setLoading(false); }
  }
  async function readSpreadsheet(file){
    const data = await file.arrayBuffer();
    if(file.name.toLowerCase().endsWith('.csv') && !window.XLSX){
      const text = new TextDecoder('utf-8').decode(data);
      return csvToRows(text);
    }
    if(!window.XLSX) throw new Error('Biblioteca XLSX não carregou. Tente CSV ou confira internet.');
    const wb = XLSX.read(data, {type:'array'});
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws, {defval:''});
  }
  function csvToRows(text){
    const lines = text.split(/\r?\n/).filter(Boolean);
    if(!lines.length) return [];
    const headerLine = lines.shift();
    const sep = headerLine.includes(';') ? ';' : ',';
    const headers = headerLine.split(sep).map(h => h.trim());
    return lines.map(line=>{
      const vals = line.split(sep);
      return Object.fromEntries(headers.map((h,i)=>[h, vals[i] || '']));
    });
  }
  function getAny(row, names){
    const keys = Object.keys(row);
    for(const n of names){
      const found = keys.find(k => normalize(k) === normalize(n) || normalize(k).includes(normalize(n)));
      if(found !== undefined && row[found] !== '') return row[found];
    }
    return '';
  }
  function normalize(s){ return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,''); }
  function mapImportRow(row){
    const name = getAny(row,['nome','peca','produto','descrição','descricao','item']);
    return {
      org_id: state.org.id,
      name: clean(name),
      code: clean(getAny(row,['codigo','código','cod','sku'])),
      category: clean(getAny(row,['categoria','tipo'])),
      brand: clean(getAny(row,['marca','montadora'])),
      car_model: clean(getAny(row,['carro','modelo','veiculo','veículo','aplicacao','aplicação'])),
      condition: String(getAny(row,['estado','condicao','condição']) || 'usado').toLowerCase(),
      status: 'disponivel',
      quantity: int(getAny(row,['quantidade','qtd','estoque'])) || 1,
      cost: num(getAny(row,['custo','valor custo','preco custo'])),
      price: num(getAny(row,['valor','preço','preco','preco anunciado','venda'])),
      min_price: num(getAny(row,['preco minimo','mínimo','minimo'])),
      location: clean(getAny(row,['localização','localizacao','local','estoque'])),
      shelf: clean(getAny(row,['prateleira','lugar','box'])),
      notes: clean(getAny(row,['obs','observação','observacao','detalhes'])),
      created_by: state.user.id
    };
  }
  function exportCSV(filename, rows){
    const arr = rows || [];
    if(!arr.length){ toast('Nada para exportar.', 'error'); return; }
    const headers = Object.keys(arr[0]);
    const csv = [headers.join(';'), ...arr.map(r => headers.map(h => csvCell(r[h])).join(';'))].join('\n');
    const blob = new Blob([csv], {type:'text/csv;charset=utf-8'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); URL.revokeObjectURL(a.href);
  }
  function csvCell(v){ if(v === null || v === undefined) return ''; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return '"' + s.replace(/"/g,'""') + '"'; }

  function renderConfig(){
    $('#view').innerHTML = `<div class="panel"><div class="panel-head"><h3>Configurações</h3></div>
      <div class="form-grid">
        <div class="notice"><b>Organização:</b> ${escapeHtml(state.org.name)}<br><b>Código de convite:</b> <span id="inviteCode">${escapeHtml(state.org.invite_code)}</span></div>
        <div class="actions"><button class="btn" id="copyInvite">Copiar código</button><button class="btn secondary" id="reloadSqlTest">Testar conexão</button></div>
        <div class="notice"><b>Email logado:</b> ${escapeHtml(state.user.email)}<br><b>URL Supabase:</b> ${escapeHtml(cfg().SUPABASE_URL)}</div>
      </div>
    </div>`;
    $('#copyInvite').addEventListener('click', async()=>{ await navigator.clipboard.writeText(state.org.invite_code); toast('Código copiado.', 'ok'); });
    $('#reloadSqlTest').addEventListener('click', async()=>{ await safeRefresh(); toast('Conexão com banco OK.', 'ok'); });
  }

  async function logout(){
    try{ await state.sb.auth.signOut(); }catch(e){}
    state.user = null; state.session = null; state.org = null; state.parts = []; state.sales = [];
    renderAuth('login');
  }
})();

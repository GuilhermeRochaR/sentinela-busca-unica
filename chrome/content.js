/*
 * Sentinela - Busca Única
 * Junta os campos Matrícula, CPF, Nome e Login da "Consulta de Usuários"
 * em um campo só, que identifica sozinho o tipo do que foi colado/digitado.
 */
(() => {
  'use strict';

  // ===== Configurações =====
  const BUSCAR_AO_COLAR = true;     // dispara a busca automaticamente ao colar
  const BUSCAR_AO_DIGITAR = true;   // busca sozinha ao digitar/apagar, assim que você para de digitar
  const ESPERA_DIGITACAO_MS = 700;  // quanto tempo sem digitar antes de buscar
  const BUSCAR_SEM_RECARREGAR = true; // atualiza só a grade (a página não recarrega e nada do que você digita se perde)
  const TENTAR_LOGIN_SE_VAZIO = true; // se CPF/matrícula não achar nada, tenta no campo Login
  // ==========================

  const CHAVE = 'sentinelaBuscaUnica';
  const CHAVE_GRADE = 'sentinelaBuscaUnicaGrade'; // última busca feita sem recarregar (para o "voltar")
  const fazerFetch =
    typeof content !== 'undefined' && content && typeof content.fetch === 'function'
      ? content.fetch.bind(content)
      : window.fetch.bind(window);
  const byId = (id) => document.getElementById(id);

  const campos = {
    matricula: byId('intMatricula'),
    cpf: byId('strUsuarioId'),
    nome: byId('strUsuario'),
    login: byId('strLogin'),
    email: byId('strEmailUsuarioPesquisa'),
  };

  // Só roda na tela de Consulta de Usuários
  if (!campos.matricula || !campos.cpf || !campos.nome) return;
  const form = campos.nome.form || byId('formCadastro');
  const botao = form && form.querySelector('input[name="btnOk"], input[type="submit"]');
  if (!form || !botao) return;

  const ROTULO = { cpf: 'CPF', matricula: 'Matrícula', login: 'Login', nome: 'Nome', email: 'E-mail' };
  const CICLO = ['cpf', 'matricula', 'login', 'nome', 'email'].filter((t) => campos[t]);

  // ---------- Regras de detecção ----------

  function cpfValido(c) {
    if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
    for (let t = 9; t < 11; t++) {
      let soma = 0;
      for (let i = 0; i < t; i++) soma += Number(c[i]) * (t + 1 - i);
      if (((soma * 10) % 11) % 10 !== Number(c[t])) return false;
    }
    return true;
  }

  // Limpa o que veio da área de transferência (planilha, e-mail, etc.)
  function limpar(texto) {
    const linha = String(texto || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean) || '';
    return linha.replace(/[\t ]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  function detectar(texto) {
    const v = limpar(texto);
    if (!v) return null;

    if (v.includes('@')) {
      return { tipo: 'email', valor: v.toLowerCase(), ok: /\S+@\S+/.test(v) };
    }

    if (/[A-Za-zÀ-ÿ]/.test(v)) {
      return { tipo: 'nome', valor: v, ok: v.length >= 3 };
    }

    const d = v.replace(/\D/g, '');
    if (!d) return { tipo: 'invalido', ok: false, aviso: 'Não reconheci esse valor.' };

    if (d.length === 11) {
      const ok = cpfValido(d);
      return { tipo: 'cpf', valor: d, ok, aviso: ok ? '' : 'CPF com dígitos verificadores inválidos. Aperte Enter para buscar mesmo assim.' };
    }

    if (d.length > 11) {
      return { tipo: 'invalido', ok: false, aviso: `Número com ${d.length} dígitos: não é CPF (11) nem matrícula (até 10).` };
    }

    // 9 ou 10 dígitos: pode ser CPF que perdeu os zeros da frente (comum no Excel)
    if (d.length >= 9) {
      const completo = d.padStart(11, '0');
      if (cpfValido(completo)) {
        return { tipo: 'cpf', valor: completo, ok: true, aviso: `Completei os zeros: ${completo}. Se for matrícula, clique na etiqueta.` };
      }
    }

    return { tipo: 'matricula', valor: d, ok: true };
  }

  // Valor a usar quando o tipo foi escolhido manualmente na etiqueta
  function valorPara(tipo, texto) {
    const v = limpar(texto);
    const d = v.replace(/\D/g, '');
    const soNumeros = /^[\d.\-\/\s]+$/.test(v);
    switch (tipo) {
      case 'cpf': return d.length >= 9 && d.length < 11 ? d.padStart(11, '0') : d;
      case 'matricula': return d;
      case 'login': return soNumeros ? d : v;
      case 'email': return v.toLowerCase();
      default: return v;
    }
  }

  // ---------- Interface ----------

  const grupo = campos.nome.closest('.grupo_principal') || campos.nome.closest('.filtros');
  const originais = ['matricula', 'cpf', 'nome', 'login']
    .map((k) => campos[k] && campos[k].closest('.campo'))
    .filter(Boolean);

  const bloco = document.createElement('div');
  bloco.className = 'campo largura100 sbu-campo';
  bloco.innerHTML = `
    <label for="sbu-input">Matrícula, CPF, nome, login ou e-mail</label><br/>
    <div class="componente sbu-componente">
      <input type="text" id="sbu-input" autocomplete="off" spellcheck="false"
             placeholder="Cole ou digite e aperte Enter  (atalho: tecla / )" />
      <span class="sbu-acoes-input">
        <button type="button" id="sbu-limpar" class="sbu-x" title="Limpar o campo" tabindex="-1" hidden>×</button>
        <button type="button" id="sbu-colar" class="sbu-colar" title="Colar o que foi copiado e buscar">
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2.5" width="10" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="5.5" y="1" width="5" height="3" rx="1" fill="#fff" stroke="currentColor" stroke-width="1.3"/></svg>
          Colar
        </button>
        <button type="button" id="sbu-badge" class="sbu-badge" hidden
                title="Clique para trocar o tipo da busca"></button>
      </span>
    </div>
    <div class="sbu-rodape">
      <a id="sbu-toggle" class="sbu-toggle">mostrar campos originais</a>
      <span id="sbu-msg" class="sbu-msg"></span>
    </div>`;
  grupo.insertBefore(bloco, grupo.firstChild);

  const input = byId('sbu-input');

  // Copia altura, borda, fonte etc. do campo "Nome" original (antes de escondê-lo),
  // para o campo único ficar igual aos campos do sistema.
  (function copiarEstilo(ref) {
    const cs = getComputedStyle(ref);
    const props = [
      'paddingTop', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
      'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
      'borderRadius', 'backgroundColor', 'backgroundImage', 'boxShadow',
      'fontFamily', 'fontSize', 'fontWeight', 'color', 'lineHeight',
      'marginTop', 'marginBottom',
    ];
    props.forEach((p) => { input.style[p] = cs[p]; });
    const altura = ref.getBoundingClientRect().height;
    input.style.boxSizing = 'border-box';
    input.style.height = (altura > 0 ? altura : 30) + 'px';
  })(campos.nome);

  originais.forEach((el) => el.classList.add('sbu-oculto'));
  const badge = byId('sbu-badge');
  const msgEl = byId('sbu-msg');
  const toggle = byId('sbu-toggle');

  let tipoForcado = null;

  function mensagem(texto, classe) {
    msgEl.textContent = texto || '';
    msgEl.className = 'sbu-msg' + (classe ? ' ' + classe : '');
  }

  function tipoAtual() {
    const auto = detectar(input.value);
    if (!auto) return null;
    if (!tipoForcado) return auto;
    return {
      tipo: tipoForcado,
      valor: valorPara(tipoForcado, input.value),
      ok: true,
      aviso: `Tipo escolhido manualmente: ${ROTULO[tipoForcado]}.`,
      forcado: true,
    };
  }

  function atualizar() {
    byId('sbu-limpar').hidden = input.value === '';
    const det = tipoAtual();
    if (!det) {
      badge.hidden = true;
      mensagem('');
      return;
    }
    badge.hidden = false;
    if (det.tipo === 'invalido') {
      badge.textContent = '?';
      badge.className = 'sbu-badge erro';
      mensagem(det.aviso, 'erro');
      return;
    }
    badge.textContent = ROTULO[det.tipo] + (det.forcado ? ' ✎' : '');
    badge.className = 'sbu-badge' + (!det.ok ? ' erro' : det.aviso && !det.forcado ? ' aviso' : '');
    mensagem(det.aviso || '', !det.ok ? 'erro' : det.aviso ? 'aviso' : '');
  }

  function preencher(tipo, valor) {
    Object.values(campos).forEach((c) => { if (c) c.value = ''; });
    const alvo = campos[tipo] || campos.nome;
    alvo.value = valor;
  }

  function salvar(dados) {
    try { sessionStorage.setItem(CHAVE, JSON.stringify(dados)); } catch (e) { /* ignora */ }
  }

  function ler() {
    try { return JSON.parse(sessionStorage.getItem(CHAVE)); } catch (e) { return null; }
  }

  let ultimaChave = null;
  let timerDigitacao = null;
  const chaveBusca = (det) => `${det.tipo}:${det.valor}`;

  function agendarBusca() {
    if (!BUSCAR_AO_DIGITAR) return;
    clearTimeout(timerDigitacao);
    timerDigitacao = setTimeout(() => {
      const det = tipoAtual();
      if (!det || !det.ok || det.tipo === 'invalido') return;
      if (chaveBusca(det) === ultimaChave) return; // já é o que está na tela
      buscar('digitar');
    }, ESPERA_DIGITACAO_MS);
  }

  function buscar(origem = 'enter') {
    clearTimeout(timerDigitacao);
    const det = tipoAtual();
    if (!det) { input.focus(); return; }
    if (det.tipo === 'invalido') { atualizar(); input.focus(); return; }

    ultimaChave = chaveBusca(det);
    preencher(det.tipo, det.valor);
    if (!BUSCAR_SEM_RECARREGAR) salvar({
      texto: limpar(input.value),
      tipo: det.tipo,
      valor: det.valor,
      forcado: tipoForcado,
      origem,
      tentouLogin: false,
      ts: Date.now(),
    });
    mensagem(`Buscando por ${ROTULO[det.tipo]}…`, 'ok');
    if (BUSCAR_SEM_RECARREGAR) buscarNoLugar({ tipo: det.tipo, valor: det.valor, texto: limpar(input.value), forcado: tipoForcado, origem });
    else botao.click();
  }

  // ---------- Busca sem recarregar a página ----------
  // Antes, a busca enviava o formulário e a página inteira recarregava: o que você
  // digitasse nesse meio-tempo era perdido ("comia" letras). Agora a extensão pede
  // os resultados por trás e troca só a grade; o campo continua do jeito que está.

  // Codifica como o navegador faz num formulário de página ISO-8859-1
  function codificar(pares) {
    const enc = (txt) => {
      let out = '';
      for (const ch of String(txt)) {
        const c = ch.codePointAt(0);
        if (/[A-Za-z0-9*\-._]/.test(ch)) out += ch;
        else if (ch === ' ') out += '+';
        else if (c < 256) out += '%' + c.toString(16).toUpperCase().padStart(2, '0');
        else out += encodeURIComponent(`&#${c};`);
      }
      return out;
    };
    return pares.map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  }

  function camposDoFormulario() {
    const pares = [];
    for (const el of form.elements) {
      if (!el.name || el.disabled) continue;
      const tipo = (el.type || '').toLowerCase();
      if (el === botao) { pares.push([el.name, el.value]); continue; }
      if (['submit', 'button', 'image', 'reset', 'file'].includes(tipo)) continue;
      if ((tipo === 'checkbox' || tipo === 'radio') && !el.checked) continue;
      if (el.tagName === 'SELECT') { [...el.options].filter((o) => o.selected).forEach((o) => pares.push([el.name, o.value])); continue; }
      pares.push([el.name, el.value]);
    }
    return pares;
  }

  const gradeDe = (doc) => {
    const t = doc.querySelector('table.registros');
    return (t && t.closest('.grid')) || (doc.getElementById('formCadastro') || doc).querySelector('.grid');
  };

  let seqBusca = 0;
  let filtroProprio = false;

  async function buscarNoLugar(info, tentouLogin = false) {
    const seq = ++seqBusca;
    const enviarNormal = () => {
      if (seq !== seqBusca) return;
      salvar({ ...info, tentouLogin, ts: Date.now() });
      botao.click();
    };
    let doc;
    try {
      const url = new URL(form.getAttribute('action') || 'UsuarioAction.posConsultar.mtw', location.href).href;
      const r = await fazerFetch(url, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: codificar(camposDoFormulario()),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = await r.arrayBuffer();
      const m = /charset=([\w-]+)/i.exec(r.headers.get('content-type') || '');
      let html;
      try { html = new TextDecoder(m ? m[1] : 'windows-1252').decode(buf); } catch (e) { html = new TextDecoder('windows-1252').decode(buf); }
      doc = new DOMParser().parseFromString(html, 'text/html');
    } catch (e) {
      enviarNormal(); // deu algo errado: faz do jeito antigo
      return;
    }
    if (seq !== seqBusca) return; // você já buscou outra coisa depois

    const gradeNova = gradeDe(doc);
    const gradeAtual = gradeDe(document);
    if (!gradeNova || !gradeAtual || !doc.getElementById('formCadastro')) { enviarNormal(); return; }
    gradeAtual.replaceWith(document.importNode(gradeNova, true));
    try { sessionStorage.setItem(CHAVE_GRADE, JSON.stringify({ ...info, ts: Date.now() })); } catch (e) { /* ignora */ }

    const n = document.querySelectorAll('table.registros tbody tr a[href*="detalhesUsuario"]').length;
    const podeTentarLogin = TENTAR_LOGIN_SE_VAZIO && campos.login && n === 0 && !tentouLogin &&
      (info.tipo === 'cpf' || info.tipo === 'matricula');
    if (podeTentarLogin) {
      mensagem(`Nada encontrado por ${ROTULO[info.tipo]}. Tentando como Login…`, 'aviso');
      preencher('login', info.valor);
      buscarNoLugar(info, true);
      return;
    }
    if (tentouLogin) {
      if (n > 0) mensagem(`Não achei por ${ROTULO[info.tipo]}, mas encontrei pelo Login.`, 'ok');
      else mensagem(`Nenhum usuário encontrado como ${ROTULO[info.tipo]} nem como Login.`, 'erro');
    } else if (n === 0) {
      mensagem(`Nenhum usuário encontrado por ${ROTULO[info.tipo]}.`, 'erro');
    } else {
      mensagem('');
    }

    // depois de COLAR, deixa o texto selecionado (o próximo colar substitui), se você não mexeu nele
    if (info.origem === 'colar' && limpar(input.value) === info.texto && document.activeElement === input) input.select();

    // as outras partes da extensão (lotação, botões de copiar, "+") refazem a grade nova
    document.dispatchEvent(new CustomEvent('sbu-grade-nova'));

    // "localizar no grid" do Sentinela não enxerga linhas novas: a extensão filtra
    if (!filtroProprio) {
      filtroProprio = true;
      document.addEventListener('input', (e) => {
        const campo = e.target;
        if (!campo.matches || !campo.matches('input.id_search')) return;
        const termo = campo.value.trim().toLowerCase();
        document.querySelectorAll('table.registros tbody tr').forEach((tr) => {
          tr.style.display = !termo || termo === 'localizar no grid' || tr.textContent.toLowerCase().includes(termo) ? '' : 'none';
        });
      }, true);
    }
  }

  // ---------- Eventos ----------

  input.addEventListener('input', () => {
    tipoForcado = null;
    atualizar();
    agendarBusca();
  });

  input.addEventListener('paste', (e) => {
    const dados = e.clipboardData || window.clipboardData;
    const texto = dados && dados.getData('text');
    if (texto == null) return;
    e.preventDefault();
    input.value = limpar(texto);
    tipoForcado = null;
    atualizar();
    if (BUSCAR_AO_COLAR) {
      const det = tipoAtual();
      if (det && det.ok) setTimeout(() => buscar('colar'), 150);
    }
  });

  // Botão "Colar": lê a área de transferência e faz o mesmo que colar com Ctrl+V
  async function lerAreaDeTransferencia() {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText();
    } catch (e) { /* tenta o modo antigo */ }
    const ta = document.createElement('textarea');
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    let ok = false;
    try { ok = document.execCommand('paste'); } catch (e) { ok = false; }
    const texto = ta.value;
    ta.remove();
    if (!ok && !texto) throw new Error('sem permissão para ler a área de transferência');
    return texto;
  }

  const botaoLimpar = byId('sbu-limpar');
  botaoLimpar.addEventListener('mousedown', (e) => e.preventDefault());
  botaoLimpar.addEventListener('click', (e) => {
    e.preventDefault();
    clearTimeout(timerDigitacao);
    input.value = '';
    tipoForcado = null;
    atualizar();
    input.focus();
  });

  const botaoColar = byId('sbu-colar');
  botaoColar.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      const texto = limpar(await lerAreaDeTransferencia());
      if (!texto) { mensagem('A área de transferência está vazia.', 'aviso'); input.focus(); return; }
      input.value = texto;
      tipoForcado = null;
      input.focus();
      atualizar();
      const det = tipoAtual();
      if (det && det.ok) setTimeout(() => buscar('colar'), 150);
    } catch (err) {
      mensagem('O navegador não deixou ler a área de transferência. Use Ctrl+V no campo.', 'erro');
      input.focus();
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      buscar('enter');
    } else if (e.key === 'Escape') {
      input.value = '';
      tipoForcado = null;
      atualizar();
    }
  });

  // (Sem "selecionar tudo ao focar": isso fazia o texto ficar todo selecionado quando o
  //  foco voltava ao campo depois da busca, e a próxima tecla apagava o que foi digitado.)

  badge.addEventListener('click', () => {
    const det = tipoAtual();
    const atual = det && det.tipo !== 'invalido' ? det.tipo : CICLO[CICLO.length - 1];
    tipoForcado = CICLO[(CICLO.indexOf(atual) + 1) % CICLO.length];
    atualizar();
    input.focus();
    agendarBusca();
  });

  toggle.addEventListener('click', (e) => {
    e.preventDefault();
    const mostrando = toggle.dataset.mostrando === '1';
    originais.forEach((el) => el.classList.toggle('sbu-oculto', mostrando));
    toggle.dataset.mostrando = mostrando ? '0' : '1';
    toggle.textContent = mostrando ? 'mostrar campos originais' : 'esconder campos originais';
  });

  // Atalho: tecla "/" foca o campo (quando não estiver digitando em outro lugar)
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    input.focus();
    input.select();
  });

  // ---------- Ao carregar a página (inclusive depois de uma busca) ----------

  const linhas = document.querySelectorAll('table.registros tbody tr').length;
  const ultimo = ler();

  if (ultimo && Date.now() - ultimo.ts < 60000) {
    input.value = ultimo.texto || '';
    tipoForcado = ultimo.forcado || null;
    ultimaChave = `${ultimo.tipo}:${ultimo.valor}`;
    atualizar();

    const podeTentarLogin =
      TENTAR_LOGIN_SE_VAZIO && campos.login && linhas === 0 && !ultimo.tentouLogin &&
      (ultimo.tipo === 'cpf' || ultimo.tipo === 'matricula');

    if (podeTentarLogin) {
      salvar({ ...ultimo, tentouLogin: true, ts: Date.now() });
      mensagem(`Nada encontrado por ${ROTULO[ultimo.tipo]}. Tentando como Login…`, 'aviso');
      preencher('login', ultimo.valor);
      botao.click();
      return;
    }

    try { sessionStorage.removeItem(CHAVE); } catch (e) { /* ignora */ }

    if (ultimo.tentouLogin) {
      if (linhas > 0) mensagem(`Não achei por ${ROTULO[ultimo.tipo]}, mas encontrei pelo Login.`, 'ok');
      else mensagem(`Nenhum usuário encontrado como ${ROTULO[ultimo.tipo]} nem como Login.`, 'erro');
    } else if (linhas === 0) {
      mensagem(`Nenhum usuário encontrado por ${ROTULO[ultimo.tipo]}.`, 'erro');
    }
  } else if (restaurarBuscaNoLugar()) {
    // refeita a busca que estava na tela (voltar / atualizar a página)
  } else {
    // Sem busca recente pela extensão: aproveita o que o sistema já deixou preenchido
    const preenchido = ['cpf', 'matricula', 'nome', 'login', 'email']
      .find((k) => campos[k] && campos[k].value.trim());
    if (preenchido) {
      input.value = campos[preenchido].value.trim();
      const auto = detectar(input.value);
      if (!auto || auto.tipo !== preenchido) tipoForcado = preenchido;
      atualizar();
      const det = tipoAtual();
      if (det) ultimaChave = chaveBusca(det);
    }
  }

  function restaurarBuscaNoLugar() {
    if (!BUSCAR_SEM_RECARREGAR) return false;
    let nav = '';
    try { nav = (performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch (e) { nav = ''; }
    if (nav !== 'back_forward' && nav !== 'reload') return false;
    let g = null;
    try { g = JSON.parse(sessionStorage.getItem(CHAVE_GRADE)); } catch (e) { g = null; }
    if (!g || Date.now() - g.ts > 2 * 3600 * 1000 || !g.tipo) return false;
    input.value = g.texto || g.valor;
    tipoForcado = g.forcado || null;
    ultimaChave = `${g.tipo}:${g.valor}`;
    atualizar();
    preencher(g.tipo, g.valor);
    buscarNoLugar({ ...g, origem: 'restaurar' });
    return true;
  }

  // Cursor no fim depois de digitar ou de Enter; só depois de COLAR o texto fica selecionado
  // (assim o próximo colar substitui em vez de grudar no anterior).
  const cursorNoFim = !(ultimo && ultimo.origem === 'colar');
  function posicionarCursor() {
    if (cursorNoFim) input.setSelectionRange(input.value.length, input.value.length);
    else input.select();
  }
  input.focus();
  posicionarCursor();
  // Se a aba/janela ainda não estava com foco, reaplica a posição quando ela ganhar foco.
  if (!document.hasFocus()) {
    window.addEventListener('focus', () => { if (document.activeElement === input) posicionarCursor(); }, { once: true });
  }

  // ---------- Pesquisa "por trás" para outras partes da extensão (Atribuir a vários) ----------
  // Usa o mesmo formulário da consulta, sem mexer no que está na tela.
  function lerUsuarios(doc) {
    const tabela = doc.querySelector('table.registros');
    if (!tabela) return [];
    const ths = [...tabela.querySelectorAll('thead th')].map((th) => simplesTxt(th.textContent));
    const idx = (re, padrao) => { const i = ths.findIndex((t) => re.test(t)); return i >= 0 ? i : padrao; };
    const iCpf = idx(/^cpf/, 1); const iMat = idx(/^matr/, 2); const iUsu = idx(/^usu/, 3);
    const iLogin = idx(/^login/, 4); const iStatus = idx(/^status/, 5);
    return [...tabela.querySelectorAll('tbody tr')].map((tr) => {
      const link = tr.querySelector('a[href*="detalhesUsuario"]');
      if (!link) return null;
      const tds = tr.children;
      const txt = (i) => (tds[i] ? tds[i].textContent.replace(/\s+/g, ' ').trim() : '');
      const cpf = (new URL(link.getAttribute('href'), location.href).searchParams.get('strUsuarioId') || txt(iCpf)).replace(/\D/g, '');
      const tdUsu = tds[iUsu];
      const email = tdUsu && tdUsu.querySelector('.subtexto') ? tdUsu.querySelector('.subtexto').textContent.trim() : '';
      let nome = '';
      if (tdUsu) {
        const primeiro = [...tdUsu.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        nome = primeiro ? primeiro.textContent.replace(/\s+/g, ' ').trim() : txt(iUsu).replace(email, '').trim();
      }
      return { cpf, matricula: txt(iMat), nome, email, login: txt(iLogin), status: txt(iStatus) };
    }).filter(Boolean);
  }
  function simplesTxt(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }

  async function pesquisarPorTras(tipo, valor) {
    const nomes = { cpf: 'strUsuarioId', matricula: 'intMatricula', nome: 'strUsuario', login: 'strLogin', email: 'strEmailUsuarioPesquisa' };
    const pares = camposDoFormulario().map(([k, v]) => {
      if (Object.values(nomes).includes(k)) return [k, k === nomes[tipo] ? valor : ''];
      return [k, v];
    });
    if (!pares.some(([k]) => k === nomes[tipo])) pares.push([nomes[tipo], valor]);
    // mostra o máximo de linhas por página que o Sentinela oferece
    const selPag = form.querySelector('select[name="intRegistrosPagina"]');
    if (selPag && selPag.options.length) {
      const maior = [...selPag.options].map((o) => o.value).filter((v) => /^\d+$/.test(v)).sort((a, b) => b - a)[0];
      if (maior) pares.forEach((p) => { if (p[0] === 'intRegistrosPagina') p[1] = maior; });
    }
    const url = new URL(form.getAttribute('action') || 'UsuarioAction.posConsultar.mtw', location.href).href;
    const r = await fazerFetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: codificar(pares) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = await r.arrayBuffer();
    const m = /charset=([\w-]+)/i.exec(r.headers.get('content-type') || '');
    let html;
    try { html = new TextDecoder(m ? m[1] : 'windows-1252').decode(buf); } catch (e) { html = new TextDecoder('windows-1252').decode(buf); }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (!doc.getElementById('formCadastro')) throw new Error('a consulta não respondeu (sessão expirada?)');
    return lerUsuarios(doc);
  }

  // texto livre -> { tipo, valor, usuarios }
  async function pesquisar(texto) {
    const det = detectar(texto);
    if (!det || !det.ok) return { det, usuarios: [] };
    let usuarios = await pesquisarPorTras(det.tipo, det.valor);
    if (!usuarios.length && campos.login && (det.tipo === 'cpf' || det.tipo === 'matricula')) {
      usuarios = await pesquisarPorTras('login', det.valor);
    }
    return { det, usuarios };
  }

  globalThis.__sbuBusca = { detectar, pesquisar, ROTULO };
})();

/*
 * Sentinela - Busca Única: Lotação na grade de resultados
 * Para cada usuário do resultado, abre por trás a tela "Detalhar Usuário" (olho),
 * lê a Lotação Sentinela e mostra embaixo do e-mail.
 */
(() => {
  'use strict';

  // ===== Configurações =====
  const AUTO_ATE = 10;     // carrega sozinho quando houver até N resultados
  const PARALELO = 3;      // quantas telas de detalhe abrir ao mesmo tempo
  const CACHE_MINUTOS = 10; // reaproveita a lotação já lida por este tempo
  // ==========================

  const CHAVE_CACHE = 'sentinelaLotacaoCache';

  // No Firefox, content.fetch faz a requisição como a própria página (com a sessão).
  const fazerFetch =
    typeof content !== 'undefined' && content && typeof content.fetch === 'function'
      ? content.fetch.bind(content)
      : window.fetch.bind(window);

  const normalizar = (s) =>
    (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

  // ======================= Tela "Cadastro de Vínculos": cargo e lotações =======================
  const formVinculo = document.querySelector('form[action*="ComponenteGrupoAction.posInserir"]');
  if (formVinculo) setTimeout(() => montarFaixaServidor(formVinculo), 0);

  function montarFaixaServidor(form) {
    const campoCpf = form.querySelector('[name="strUsuarioId"]');
    const cpfAtual = () => ((campoCpf && campoCpf.value) || new URLSearchParams(location.search).get('strUsuarioId') || '').replace(/\D/g, '');

    // Campo no mesmo formato dos campos do Sentinela (somente leitura e SEM "name",
    // para nunca ir junto no envio do formulário)
    function campo(rotulo, largura, ajuda) {
      const div = document.createElement('div');
      div.className = `campo ${largura} sbu-campo-info`;
      const label = document.createElement('label');
      label.textContent = rotulo;
      const comp = document.createElement('div');
      comp.className = 'componente';
      const input = document.createElement('input');
      input.type = 'text';
      input.readOnly = true;
      input.tabIndex = -1;
      input.className = 'desabilitado sbu-info-input';
      comp.appendChild(input);
      const p = document.createElement('p');
      p.className = 'ajuda';
      p.textContent = ajuda;
      div.append(label, document.createElement('br'), comp, p);
      return { div, input };
    }

    const cargo = campo('Cargo/Função', 'largura30', 'Cargo ou função do usuário (MentoRH)');
    const sentinela = campo('Lotação Sentinela', 'largura40', 'Lotação do usuário no Sentinela');
    const mentorh = campo('Lotação MentoRH', 'largura30', 'Lotação do usuário no MentoRH');
    const fim = document.createElement('div');
    fim.className = 'clearfloat';

    // Logo abaixo da linha "Data de Início / Data de Expiração / Ativo / Documento"
    const ancora = form.querySelector('#divDocumento') ||
      (form.querySelector('[name="strDocumentoOficial"]') || form.querySelector('[name="dtaExpiracaoGrupo"]') || {}).closest?.('.campo');
    let depois = ancora;
    while (depois && depois.nextElementSibling && !depois.classList.contains('clearfloat')) depois = depois.nextElementSibling;
    const novos = [cargo.div, sentinela.div, mentorh.div, fim];
    if (depois && depois.parentNode) depois.after(...novos);
    else form.prepend(...novos);

    // Mesma altura/borda/espaçamento do campo "Nome" do Sentinela (e acompanha se ele mudar)
    const referencia = form.querySelector('[name="strNome"]') || form.querySelector('[name="strUsuarioId"]');
    function copiarGeometria() {
      if (!referencia) return;
      const cs = getComputedStyle(referencia);
      const altura = referencia.getBoundingClientRect().height;
      [cargo, sentinela, mentorh].forEach(({ input }) => {
        ['paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
          'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
          'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
          'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
          'borderRadius'].forEach((prop) => { input.style[prop] = cs[prop]; });
        input.style.boxSizing = 'border-box';
        if (altura > 0) input.style.height = `${altura}px`;
      });
    }
    // Mesma fonte do campo "Nome" — uma única vez, na criação (usa o tamanho ORIGINAL;
    // o aumento do "Texto: A+" do rodapé é aplicado em seguida pelo próprio ajuste de texto)
    if (referencia) {
      const cs = getComputedStyle(referencia);
      [cargo, sentinela, mentorh].forEach(({ input }) => {
        ['fontFamily', 'fontWeight', 'letterSpacing', 'color'].forEach((prop) => { input.style[prop] = cs[prop]; });
        input.style.fontSize = referencia.dataset.sbuFs ? `${referencia.dataset.sbuFs}px` : cs.fontSize;
      });
    }
    copiarGeometria();
    if (referencia && typeof ResizeObserver === 'function') new ResizeObserver(copiarGeometria).observe(referencia);

    const definir = (c, valor, dica, classe) => {
      c.input.value = valor || '';
      c.input.placeholder = valor ? '' : 'não informado';
      c.input.title = dica || valor || '';
      c.input.classList.remove('sbu-info-diferente', 'sbu-info-igual', 'sbu-info-erro');
      if (classe) c.input.classList.add(classe);
    };
    const todos = [cargo, sentinela, mentorh];

    let carregado = '';
    async function carregar() {
      const cpf = cpfAtual();
      if (!/^\d{11}$/.test(cpf)) { todos.forEach((c) => definir(c, '')); carregado = ''; return; }
      if (cpf === carregado) return;
      carregado = cpf;
      todos.forEach((c) => { c.input.value = ''; c.input.placeholder = 'carregando…'; });
      try {
        let d = doCache(cpf);
        if (!d || d.cargo === undefined) {
          d = await buscarLotacao(new URL(`UsuarioAction.detalhesUsuario.mtw?strUsuarioId=${cpf}`, location.href).href);
          salvarCache(cpf, d);
        }
        if (cpf !== carregado) return;
        const diferente = d.mentorh && normalizar(d.mentorh) !== normalizar(d.sentinela);
        const magistrado = /^s/i.test(d.magistrado || '');
        definir(cargo, (d.cargo || '') + (magistrado ? ' · MAGISTRADO' : ''));
        cargo.input.dataset.sbuCopiar = d.cargo || '';
        sentinela.input.dataset.sbuCopiar = d.sentinela || '';
        mentorh.input.dataset.sbuCopiar = d.mentorh || '';
        definir(sentinela, d.sentinela, d.data ? `${d.sentinela} — data de lotação: ${d.data}` : d.sentinela);
        if (diferente) definir(mentorh, d.mentorh, 'Diferente da Lotação Sentinela', 'sbu-info-diferente');
        else definir(mentorh, d.mentorh ? 'igual à Sentinela' : '', d.mentorh, d.mentorh ? 'sbu-info-igual' : '');
      } catch (e) {
        // sem alarde: os campos ficam como "não disponível" (o motivo aparece ao passar o mouse)
        todos.forEach((c) => {
          definir(c, '', `Não deu para ler agora (${String(e.message || e)}). Recarregue a página para tentar de novo.`);
          c.input.placeholder = 'não disponível';
        });
        carregado = '';
      }
    }

    if (campoCpf) {
      let t = null;
      const agendar = () => { clearTimeout(t); t = setTimeout(carregar, 400); };
      ['change', 'blur', 'input'].forEach((ev) => campoCpf.addEventListener(ev, agendar));
    }
    carregar();
  }

  // ======================= Grade de resultados: lotação embaixo do e-mail =======================
  // (cache e leitura da tela de detalhes: usados na grade e na tela de vínculos)
  // ---------- Cache ----------

  function lerCache() {
    try { return JSON.parse(sessionStorage.getItem(CHAVE_CACHE)) || {}; } catch (e) { return {}; }
  }

  function salvarCache(chave, dados) {
    try {
      const cache = lerCache();
      const limite = Date.now() - CACHE_MINUTOS * 60000;
      Object.keys(cache).forEach((k) => { if (cache[k].ts < limite) delete cache[k]; });
      cache[chave] = { ...dados, ts: Date.now() };
      sessionStorage.setItem(CHAVE_CACHE, JSON.stringify(cache));
    } catch (e) { /* ignora */ }
  }

  function doCache(chave) {
    const item = lerCache()[chave];
    return item && Date.now() - item.ts < CACHE_MINUTOS * 60000 ? item : null;
  }

  // ---------- Leitura da tela de detalhes ----------

  async function buscarLotacao(url) {
    const r = await fazerFetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);

    const buf = await r.arrayBuffer();
    const m = /charset=([\w-]+)/i.exec(r.headers.get('content-type') || '');
    let html;
    try { html = new TextDecoder(m ? m[1] : 'windows-1252').decode(buf); }
    catch (e) { html = new TextDecoder('windows-1252').decode(buf); }

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const valor = (id) => {
      const el = doc.getElementById(id);
      return el ? (el.getAttribute('value') || el.textContent || '').trim() : null;
    };

    const sentinela = valor('strLotacaoSentinela');
    if (sentinela === null) throw new Error('Tela de detalhes não carregou (sessão expirada?)');

    return {
      sentinela,
      data: valor('dtaCadastroLotacaoSentinela') || '',
      mentorh: valor('strLotacaoMentorh') || '',
      cargo: valor('strCargo') || '',
      magistrado: valor('bolMagistrado') || '',
    };
  }

  // ---------- "mostrar lotação" / "mostrar cargo" (ao lado do seletor de quantidade) ----------
  const PREF = { lot: 'sbuGradeMostrarLotacao', cargo: 'sbuGradeMostrarCargo' };
  const pref = (k) => { try { return localStorage.getItem(PREF[k]) !== 'nao'; } catch (e) { return true; } };
  const algumLigado = () => pref('lot') || pref('cargo');
  function aplicarPrefs() {
    document.documentElement.classList.toggle('sbu-sem-lotacao', !pref('lot'));
    document.documentElement.classList.toggle('sbu-sem-cargo', !pref('cargo'));
    document.documentElement.classList.toggle('sbu-sem-lot-cargo', !algumLigado());
  }
  aplicarPrefs();

  function colocarOpcoes() {
    const sel = document.querySelector('select[name="intRegistrosPagina"]');
    if (!sel || !document.querySelector('table.registros') || document.querySelector('.sbu-lot-opcoes')) return;
    const caixa = document.createElement('div');
    caixa.className = 'sbu-lot-opcoes';
    [['lot', 'mostrar lotação'], ['cargo', 'mostrar cargo']].forEach(([k, texto]) => {
      const label = document.createElement('label');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = pref(k);
      chk.addEventListener('change', () => {
        try { localStorage.setItem(PREF[k], chk.checked ? 'sim' : 'nao'); } catch (e) { /* ignora */ }
        aplicarPrefs();
        if (chk.checked) montarGrade(); // carrega o que faltar
      });
      label.append(chk, ' ', texto);
      caixa.appendChild(label);
    });
    // à esquerda do seletor "20": posição calculada a partir de onde o seletor está
    // (sem entrar na caixinha dele, que tem largura fixa)
    const num = sel.closest('.num_registros') || sel.closest('#uniform-intRegistrosPagina, .selector') || sel;
    const cab = sel.closest('.cabecalho_grid') || num.parentNode;
    caixa.classList.add('sbu-lot-opcoes-abs');
    cab.appendChild(caixa);
    function posicionar() {
      if (getComputedStyle(cab).position === 'static') cab.style.position = 'relative';
      const rc = cab.getBoundingClientRect();
      const alvo = sel.closest('#uniform-intRegistrosPagina, .selector') || sel;
      const rn = alvo.getBoundingClientRect();
      if (!rn.width) return;
      caixa.style.right = `${Math.round(rc.right - rn.left + 14)}px`;
      caixa.style.top = `${Math.round(rn.top - rc.top + (rn.height - caixa.offsetHeight) / 2)}px`;
    }
    posicionar();
    setTimeout(posicionar, 300); // o "uniform" do Sentinela pode redesenhar o seletor
    if (typeof ResizeObserver === 'function') new ResizeObserver(posicionar).observe(cab);
    window.addEventListener('resize', posicionar);
  }

  // Monta a lotação na grade (de novo quando a busca troca a grade sem recarregar)
  function montarGrade() {
    const tabela = document.querySelector('table.registros');
    if (!tabela) return;
    colocarOpcoes();
    if (!algumLigado()) return; // as duas desmarcadas: nem abre as telas de detalhe

    const ths = [...tabela.querySelectorAll('thead th')];
    // "Usuário" (tolerante a acento corrompido); se não achar, usa a coluna que tem o e-mail
    let idxUsuario = ths.findIndex((th) => /^\s*usu/i.test(th.textContent));
    if (idxUsuario < 0) {
      const td = tabela.querySelector('tbody td .subtexto');
      if (td) idxUsuario = [...td.closest('tr').children].indexOf(td.closest('td'));
    }
    if (idxUsuario < 0) return;

    const linhas = [...tabela.querySelectorAll('tbody tr')]
      .filter((tr) => tr.querySelector('a[href*="detalhesUsuario"]') && tr.children[idxUsuario]);
    if (!linhas.length) return;


    // ---------- Exibição ----------

    function caixa(tr) {
      let el = tr.querySelector('.sbu-lot');
      if (!el) {
        el = document.createElement('div');
        el.className = 'sbu-lot';
        tr.children[idxUsuario].appendChild(el);
      }
      return el;
    }

    function linkAcao(texto, aoClicar) {
      const a = document.createElement('a');
      a.href = '#';
      a.className = 'sbu-lot-link';
      a.textContent = texto;
      a.addEventListener('click', (e) => { e.preventDefault(); aoClicar(); });
      return a;
    }

    function mostrarBotao(tr) {
      const el = caixa(tr);
      el.className = 'sbu-lot';
      el.replaceChildren(linkAcao('ver lotação', () => enfileirar(tr)));
    }

    function mostrarCarregando(tr) {
      const el = caixa(tr);
      el.className = 'sbu-lot sbu-lot-carregando';
      el.textContent = 'carregando lotação…';
    }

    function mostrarErro(tr, erro) {
      const el = caixa(tr);
      el.className = 'sbu-lot sbu-lot-erro';
      el.title = String(erro && erro.message ? erro.message : erro);
      el.replaceChildren(
        document.createTextNode('Lotação: — '),
        linkAcao('tentar de novo', () => enfileirar(tr))
      );
    }

    function mostrarLotacao(tr, d) {
      const el = caixa(tr);
      el.className = 'sbu-lot';
      el.title = 'Lotação Sentinela' + (d.data ? ` · Data de lotação: ${d.data}` : '');
      el.replaceChildren();

      const linha1 = document.createElement('div');
      linha1.className = 'sbu-lot-sentinela';
      linha1.textContent = d.sentinela || 'lotação não informada';
      el.appendChild(linha1);

      if (d.mentorh && normalizar(d.mentorh) !== normalizar(d.sentinela)) {
        const linha2 = document.createElement('div');
        linha2.className = 'sbu-lot-mentorh';
        const r2 = document.createElement('b');
        r2.textContent = 'MentoRH: ';
        linha2.append(r2, d.mentorh);
        linha2.title = 'A lotação no MentoRH é diferente da Lotação Sentinela';
        el.appendChild(linha2);
      }

      // cargo/função (embaixo da lotação e do MentoRH)
      const magistrado = /^s/i.test(d.magistrado || '');
      if (d.cargo || magistrado) {
        const linha3 = document.createElement('div');
        linha3.className = 'sbu-lot-cargo';
        const r3 = document.createElement('b');
        r3.textContent = 'Cargo: ';
        linha3.append(r3, d.cargo || '—');
        if (magistrado) {
          const tag = document.createElement('span');
          tag.className = 'sbu-lot-mag';
          tag.textContent = 'magistrado';
          linha3.append(' ', tag);
        }
        linha3.title = 'Cargo/Função (MentoRH)';
        el.appendChild(linha3);
      }
    }

    // ---------- Fila de carregamento ----------

    const fila = [];
    let ativos = 0;

    function enfileirar(tr) {
      if (tr.dataset.sbuLot === 'fila') return;
      tr.dataset.sbuLot = 'fila';
      mostrarCarregando(tr);
      fila.push(tr);
      processar();
    }

    function processar() {
      while (ativos < PARALELO && fila.length) {
        const tr = fila.shift();
        ativos++;
        carregar(tr).finally(() => {
          ativos--;
          delete tr.dataset.sbuLot;
          processar();
        });
      }
    }

    async function carregar(tr) {
      const link = tr.querySelector('a[href*="detalhesUsuario"]');
      const url = new URL(link.getAttribute('href'), location.href);
      const chave = url.searchParams.get('strUsuarioId') || url.href;

      const cache = doCache(chave);
      if (cache && cache.cargo !== undefined) { mostrarLotacao(tr, cache); return; }

      try {
        const dados = await buscarLotacao(url.href);
        salvarCache(chave, dados);
        mostrarLotacao(tr, dados);
      } catch (e) {
        mostrarErro(tr, e);
      }
    }

    // ---------- Início ----------

    if (linhas.length <= AUTO_ATE) {
      linhas.forEach(enfileirar);
    } else {
      linhas.forEach((tr) => {
        const cache = doCache(new URL(tr.querySelector('a[href*="detalhesUsuario"]').getAttribute('href'), location.href)
          .searchParams.get('strUsuarioId'));
        if (cache) mostrarLotacao(tr, cache);
        else mostrarBotao(tr);
      });
      const th = ths[idxUsuario];
      if (th.querySelector('.sbu-lot-todos')) return;
      const todos = linkAcao('ver todas as lotações', () =>
        linhas.filter((tr) => !tr.querySelector('.sbu-lot-sentinela')).forEach(enfileirar));
      todos.classList.add('sbu-lot-todos');
      th.appendChild(document.createElement('br'));
      th.appendChild(todos);
    }
  }

  montarGrade();
  document.addEventListener('sbu-grade-nova', montarGrade);
})();

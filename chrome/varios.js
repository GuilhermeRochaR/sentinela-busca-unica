/*
 * Sentinela - Busca Única: "Atribuir a vários" (tela Consulta de Usuários)
 *  Atribui os mesmos sistemas/grupos a vários usuários de uma vez:
 *   1) pesquise e escolha os usuários (um ou vários de uma vez, separados por vírgula
 *      ou colando uma lista);
 *   2) escolha os sistemas e grupos (o mesmo painel "Vincular vários sistemas", com
 *      perfis, filtros e Documento);
 *   3) confira os usuários escolhidos e clique em Vincular.
 *  Cada vínculo é enviado como o Sentinela faria e conferido na tabela do usuário.
 *  No fim dá para baixar um relatório em PDF com tudo o que foi feito.
 *
 *  A lista de sistemas e o carregamento dos grupos vêm de uma tela de vínculos aberta
 *  por trás (iframe invisível), usando o próprio Sentinela.
 */
(() => {
  'use strict';

  const B = globalThis.__sbuBusca;     // pesquisa (content.js) — só existe na Consulta de Usuários
  const V = globalThis.__sbuVinculos;  // painel de sistemas (vinculos.js)
  const P = globalThis.__sbuPdf;       // PDF (pdf.js)
  const funcoes = document.getElementById('funcoes');
  if (!B || !V || !funcoes) return;
  const { el, comLimpar } = V;

  // ---------- botão no topo, à esquerda da data ----------
  const botaoAbrir = el('a', { href: '#', class: 'sbu-nav sbu-varios-abrir', text: 'Atribuir a vários',
    title: 'Atribuir os mesmos sistemas e grupos a vários usuários de uma vez' });
  const ulBotao = el('ul', { class: 'botao_lista sbu-nav-lista' }, el('li', {}, botaoAbrir));
  // O topo do Sentinela usa "float": a ordem na tela nem sempre é a ordem no código.
  // Testa as posições possíveis e fica com a que deixa o botão logo à esquerda da data.
  const data = document.getElementById('data');
  function posicionarBotao() {
    if (!data || data.parentNode !== funcoes) { funcoes.insertBefore(ulBotao, funcoes.firstChild); return; }
    const tentativas = [
      () => { ulBotao.style.float = ''; data.before(ulBotao); },
      () => { ulBotao.style.float = ''; data.after(ulBotao); },
      () => { ulBotao.style.float = 'right'; data.after(ulBotao); },
      () => { ulBotao.style.float = 'left'; data.before(ulBotao); },
      () => { ulBotao.style.float = 'right'; funcoes.appendChild(ulBotao); },
    ];
    for (const t of tentativas) {
      t();
      const rb = ulBotao.getBoundingClientRect();
      const rd = data.getBoundingClientRect();
      const mesmaLinha = rb.bottom > rd.top && rb.top < rd.bottom;
      if (mesmaLinha && rb.right <= rd.left + 2 && rd.left - rb.right < 40) return;
    }
    tentativas[0](); // não deu para medir: fica antes da data no código
  }
  posicionarBotao();

  let tela = null;
  botaoAbrir.addEventListener('click', (ev) => {
    ev.preventDefault();
    if (!tela) tela = montar();
    tela.mostrar();
  });

  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const hojeIso = () => V.isoDe(new Date());
  const expPadraoIso = () => {
    let p = '';
    try { p = localStorage.getItem('sbuExpiracaoPadrao') || ''; } catch (e) { p = ''; }
    return /^\d{4}-\d{2}-\d{2}$/.test(p) && p >= hojeIso() ? p : V.isoDe(V.somarAnos(V.ANOS_PADRAO));
  };
  const operador = () => ((document.querySelector('#usuario #nome') || {}).textContent || '').trim();

  function montar() {
    const selecionados = new Map(); // cpf -> usuário
    let painelApi = null;
    let rodando = false;
    let ultimoRelatorio = null;

    // ---------- janela ----------
    const fechar = el('button', { type: 'button', class: 'sbu-x sbu-x-acao sbu-varios-fechar', text: '×', title: 'Fechar (Esc)' });
    const busca = el('input', { type: 'text', class: 'sbu-varios-busca',
      placeholder: 'CPF, matrícula, nome, login ou e-mail — vários: separe por vírgula ou cole uma lista' });
    const statusBusca = el('span', { class: 'sbu-dica sbu-varios-status' });
    const resultados = el('div', { class: 'sbu-varios-resultados' });

    const inicio = el('input', { type: 'date', class: 'sbu-data', value: hojeIso() });
    const expiracao = el('input', { type: 'date', class: 'sbu-data', value: expPadraoIso() });
    const ativoSim = el('input', { type: 'radio', name: 'sbuVariosAtivo', value: 'S' });
    const ativoNao = el('input', { type: 'radio', name: 'sbuVariosAtivo', value: 'N' });
    ativoSim.checked = true;
    const destinoPainel = el('div', { class: 'sbu-varios-painel' }, el('div', { class: 'sbu-dica', text: 'Carregando a lista de sistemas…' }));

    const tituloSel = el('h3', { class: 'sbu-varios-h' });
    const listaSel = el('div', { class: 'sbu-varios-sel' });
    const linkLimparSel = el('a', { href: '#', class: 'sbu-link sbu-desmarcar', text: 'tirar todos',
      onclick: (ev) => { ev.preventDefault(); if (rodando) return; selecionados.clear(); desenharSelecionados(); desenharResultados(); } });
    const rodape = el('div', { class: 'sbu-varios-rodape' });
    const botaoPdf = el('button', { type: 'button', class: 'sbu-btn sbu-btn-claro sbu-oculto', text: 'Baixar relatório (PDF)',
      onclick: () => baixarRelatorio() });

    const janela = el('div', { class: 'sbu-varios', role: 'dialog', 'aria-label': 'Atribuir a vários usuários' },
      el('div', { class: 'sbu-varios-topo' }, el('h2', { text: 'Atribuir sistemas a vários usuários' }), fechar),
      el('div', { class: 'sbu-varios-sec' },
        el('h3', { class: 'sbu-varios-h', text: '1. Usuários' }),
        el('div', { class: 'sbu-varios-linha' }, comLimpar(busca, 'sbu-varios-busca-caixa'), statusBusca),
        resultados),
      el('div', { class: 'sbu-varios-sec' },
        el('h3', { class: 'sbu-varios-h', text: '2. Sistemas e grupos' }),
        el('div', { class: 'sbu-varios-linha sbu-varios-datas' },
          el('label', {}, 'Início ', inicio), el('label', {}, 'Expira ', expiracao),
          el('span', {}, 'Ativo: '), el('label', {}, ativoSim, ' Sim'), el('label', {}, ativoNao, ' Não')),
        destinoPainel),
      el('div', { class: 'sbu-varios-sec' },
        el('div', { class: 'sbu-varios-linha' }, tituloSel, linkLimparSel),
        listaSel,
        rodape,
        el('div', { class: 'sbu-varios-linha sbu-varios-pdf' }, botaoPdf)));
    const fundo = el('div', { class: 'sbu-varios-fundo sbu-oculto' }, janela);
    document.body.append(fundo);

    function mostrar() {
      fundo.classList.remove('sbu-oculto');
      document.documentElement.classList.add('sbu-varios-aberto');
      setTimeout(() => busca.focus(), 50);
    }
    function esconder() {
      if (rodando) { sbuDialogo.avisar('Aguarde terminar de vincular.'); return; }
      fundo.classList.add('sbu-oculto');
      document.documentElement.classList.remove('sbu-varios-aberto');
    }
    fechar.addEventListener('click', esconder);
    fundo.addEventListener('mousedown', (ev) => { if (ev.target === fundo) esconder(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !fundo.classList.contains('sbu-oculto')) esconder(); });
    [inicio, expiracao, ativoSim, ativoNao].forEach((c) => c.addEventListener('change', () => painelApi && painelApi.atualizar()));

    // ---------- 1) pesquisa de usuários ----------
    let resultadosAtuais = []; // [{ termo, usuarios, aviso }]
    let seq = 0;
    let timer = null;

    // colar uma lista (uma por linha): vira "a, b, c"
    busca.addEventListener('paste', (ev) => {
      const texto = (ev.clipboardData || window.clipboardData).getData('text');
      if (!/[\r\n]/.test(texto.trim())) return;
      ev.preventDefault();
      busca.value = texto.split(/[\r\n]+/).map((s) => s.trim()).filter(Boolean).join(', ');
      busca.dispatchEvent(new Event('input', { bubbles: true }));
      clearTimeout(timer);
      pesquisar();
    });
    busca.addEventListener('input', () => {
      clearTimeout(timer);
      if (!busca.value.trim()) { resultadosAtuais = []; statusBusca.textContent = ''; desenharResultados(); return; }
      timer = setTimeout(pesquisar, 700);
    });
    busca.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      clearTimeout(timer);
      pesquisar();
    });

    async function pesquisar() {
      const termos = busca.value.split(/[,;]+/).map((t) => t.trim()).filter(Boolean);
      if (!termos.length) return;
      const meu = ++seq;
      statusBusca.textContent = termos.length > 1 ? `buscando ${termos.length} usuários…` : 'buscando…';
      const achados = [];
      for (const termo of termos) {
        let r;
        try { r = await B.pesquisar(termo); } catch (e) { r = { det: null, usuarios: [], erro: e.message || String(e) }; }
        if (meu !== seq) return; // já pesquisou outra coisa
        const det = r.det;
        let aviso = r.erro || '';
        if (!aviso && (!det || !det.ok)) aviso = (det && det.aviso) || 'não reconheci esse valor';
        achados.push({ termo, usuarios: r.usuarios || [], aviso, tipo: det && det.tipo });
      }
      resultadosAtuais = achados;
      // vários termos: quem achou exatamente 1 usuário já entra na lista
      let auto = 0;
      if (termos.length > 1) {
        achados.forEach((a) => { if (a.usuarios.length === 1 && !selecionados.has(a.usuarios[0].cpf)) { selecionados.set(a.usuarios[0].cpf, a.usuarios[0]); auto++; } });
        if (auto) desenharSelecionados();
      }
      const total = achados.reduce((t, a) => t + a.usuarios.length, 0);
      statusBusca.textContent = `${plural(total, 'resultado', 'resultados')}` + (auto ? ` · ${plural(auto, 'usuário adicionado', 'usuários adicionados')} sozinho(s)` : '');
      desenharResultados();
    }

    function linhaUsuario(u, comCaixa) {
      const ja = selecionados.has(u.cpf);
      const chk = el('input', { type: 'checkbox' });
      chk.checked = ja;
      const status = u.status && u.status !== 'A' ? el('span', { class: 'sbu-varios-inativo', text: ` status ${u.status}` }) : '';
      const linha = el('label', { class: 'sbu-varios-usu' + (ja ? ' sbu-varios-usu-sel' : '') },
        comCaixa ? chk : '',
        el('b', { text: u.nome || '(sem nome)' }),
        el('span', { class: 'sbu-varios-det', text: ` CPF ${u.cpf}${u.matricula ? ` · Mat. ${u.matricula}` : ''}${u.login ? ` · login ${u.login}` : ''}${u.email ? ` · ${u.email}` : ''}` }),
        status);
      chk.addEventListener('change', () => {
        if (rodando) { chk.checked = !chk.checked; return; }
        if (chk.checked) selecionados.set(u.cpf, u); else selecionados.delete(u.cpf);
        desenharSelecionados();
        linha.classList.toggle('sbu-varios-usu-sel', chk.checked);
      });
      return linha;
    }

    function desenharResultados() {
      resultados.replaceChildren();
      resultadosAtuais.forEach((a) => {
        if (resultadosAtuais.length > 1) {
          resultados.append(el('div', { class: 'sbu-varios-termo', text: `“${a.termo}”${a.usuarios.length !== 1 ? ` — ${a.aviso || plural(a.usuarios.length, 'resultado', 'resultados')}` : ''}` }));
        } else if (!a.usuarios.length) {
          resultados.append(el('div', { class: 'sbu-dica', text: a.aviso || 'Nenhum usuário encontrado.' }));
        }
        a.usuarios.forEach((u) => resultados.append(linhaUsuario(u, true)));
      });
      if (resultadosAtuais.some((a) => a.usuarios.length > 1)) {
        resultados.append(el('a', { href: '#', class: 'sbu-link', text: 'adicionar todos os resultados',
          onclick: (ev) => {
            ev.preventDefault();
            if (rodando) return;
            resultadosAtuais.forEach((a) => a.usuarios.forEach((u) => selecionados.set(u.cpf, u)));
            desenharSelecionados(); desenharResultados();
          } }));
      }
    }

    // ---------- 3) usuários escolhidos ----------
    function desenharSelecionados() {
      tituloSel.textContent = `3. Usuários escolhidos (${selecionados.size})`;
      linkLimparSel.classList.toggle('sbu-oculto', !selecionados.size);
      listaSel.replaceChildren();
      if (!selecionados.size) listaSel.append(el('div', { class: 'sbu-dica', text: 'Pesquise acima e marque os usuários que vão receber os sistemas.' }));
      [...selecionados.values()].forEach((u) => {
        listaSel.append(el('div', { class: 'sbu-varios-usu sbu-varios-usu-sel' },
          el('b', { text: u.nome }),
          el('span', { class: 'sbu-varios-det', text: ` CPF ${u.cpf}${u.matricula ? ` · Mat. ${u.matricula}` : ''}` }),
          el('button', { type: 'button', class: 'sbu-x sbu-x-acao', text: '×', title: `Tirar ${u.nome}`,
            onclick: () => { if (rodando) return; selecionados.delete(u.cpf); desenharSelecionados(); desenharResultados(); } })));
      });
      if (painelApi) painelApi.atualizar();
    }
    desenharSelecionados();

    // ---------- 2) painel de sistemas (tela de vínculos aberta por trás) ----------
    const iframe = el('iframe', { class: 'sbu-varios-iframe', src: 'ComponenteGrupoAction.preInserir.mtw', tabindex: '-1', 'aria-hidden': 'true', title: 'apoio' });
    document.body.append(iframe);
    const erroPainel = (texto) => destinoPainel.replaceChildren(el('div', { class: 'sbu-sis-aviso', text: texto }));
    const limite = setTimeout(() => { if (!painelApi) erroPainel('Não deu para carregar a lista de sistemas (a tela de vínculos não abriu). Feche e abra de novo, ou recarregue a página.'); }, 20000);
    iframe.addEventListener('load', () => {
      let doc;
      try { doc = iframe.contentDocument; } catch (e) { doc = null; }
      const form = doc && doc.querySelector('form[action*="ComponenteGrupoAction.posInserir"]');
      if (!form) { clearTimeout(limite); erroPainel('Não deu para abrir a tela de vínculos por trás (sessão expirada?). Recarregue a página.'); return; }
      // espera o Sentinela terminar de carregar os grupos do 1º sistema (para não misturar)
      const selGrupo = form.querySelector('select[name="intGrupoUsuarioId"]');
      let quieto; let fim;
      const pronto = () => {
        if (painelApi) return;
        obs.disconnect(); clearTimeout(quieto); clearTimeout(fim); clearTimeout(limite);
        destinoPainel.replaceChildren();
        painelApi = V.montarInsercaoEmLote(form, {
          destino: destinoPainel,
          rodape,
          inicio,
          expiracao,
          ativo: () => (ativoNao.checked ? 'N' : 'S'),
          usuarios: () => [...selecionados.values()],
          aoInicio: () => { rodando = true; },
          aoTerminar: (relatorio) => {
            rodando = false;
            ultimoRelatorio = relatorio;
            botaoPdf.classList.remove('sbu-oculto');
          },
        });
        if (!painelApi) erroPainel('A tela de vínculos não tem a lista de sistemas.');
      };
      const obs = new MutationObserver(() => { clearTimeout(quieto); quieto = setTimeout(pronto, 700); });
      if (selGrupo) obs.observe(selGrupo, { childList: true });
      quieto = setTimeout(pronto, 1200);
      fim = setTimeout(pronto, 5000);
    });

    // ---------- relatório em PDF ----------
    function baixarRelatorio() {
      const r = ultimoRelatorio;
      if (!r || !P) return;
      const agora = r.geradoEm;
      const dataHora = `${agora.toLocaleDateString('pt-BR')} ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      const VERDE = [0.05, 0.45, 0.2]; const LARANJA = [0.6, 0.4, 0]; const VERMELHO = [0.7, 0.12, 0.1]; const CINZA = [0.4, 0.4, 0.4]; const AZUL = [0.1, 0.3, 0.65];
      const L = [];
      L.push({ texto: 'Sentinela — Relatório de atribuição a vários usuários', negrito: true, tamanho: 14 });
      L.push({ texto: `Gerado em ${dataHora}${operador() ? ` por ${operador()}` : ''} (extensão Sentinela - Busca Única)`, cor: CINZA, tamanho: 8.5, antes: 2 });
      L.push({ texto: 'Parâmetros', negrito: true, tamanho: 11, antes: 10 });
      L.push({ texto: `Início: ${r.inicio}    Expiração: ${r.expiracao}    Ativo: ${r.ativo === 'S' ? 'Sim' : 'Não'}` });
      L.push({ texto: `Grupos (${r.itens.length}):`, antes: 4 });
      r.itens.forEach((i) => L.push({ texto: `• ${i.sistemaNome} — ${i.grupoNome}${i.documento ? `  (Documento: ${i.documento})` : ''}`, recuo: 12 }));
      L.push({ texto: 'Resumo', negrito: true, tamanho: 11, antes: 10 });
      L.push({ texto: `${plural(r.usuarios.length, 'usuário', 'usuários')} · ${r.totais.ok} vínculo(s) criado(s) · ${r.totais.renovados || 0} renovado(s) · ${r.totais.ja} já existia(m) em dia · ${r.totais.falha} com problema` });
      L.push({ texto: 'Renovado = o usuário já tinha o grupo, vencido ou vencendo em até 90 dias; a expiração foi trocada pela data acima.', cor: CINZA, tamanho: 8 });
      L.push({ texto: 'Resultado por usuário', negrito: true, tamanho: 11, antes: 10 });
      r.usuarios.forEach((u) => {
        L.push({ texto: `${u.nome} — CPF ${u.cpf}${u.matricula ? ` — Matrícula ${u.matricula}` : ''}`, negrito: true, antes: 6 });
        u.resultados.forEach((res) => {
          const marca = { ok: '[CRIADO]', renovado: '[RENOVADO]', ja: '[JÁ TINHA]' }[res.status] || '[ERRO]';
          const cor = { ok: VERDE, renovado: AZUL, ja: LARANJA }[res.status] || VERMELHO;
          L.push({ texto: `${marca}  ${res.sistemaNome} — ${res.grupoNome}${res.detalhe ? `  (${res.detalhe})` : ''}`, cor, recuo: 12 });
        });
      });
      const nome = `atribuicao-varios-${V.isoDe(agora)}-${String(agora.getHours()).padStart(2, '0')}${String(agora.getMinutes()).padStart(2, '0')}.pdf`;
      P.baixar(L, nome, 'Sentinela — atribuição a vários usuários');
    }

    return { mostrar };
  }
})();

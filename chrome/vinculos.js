/*
 * Sentinela - Busca Única: Vínculos
 *  A) Expiração em lote: marque vínculos na tabela e uma barra aparece para trocar a data.
 *  B) Vincular vários sistemas: na tela "Vincular usuário a grupo", marque vários sistemas
 *     e, em cada um, os grupos desejados; tudo é inserido de uma vez.
 *  C) Tabela compacta de vínculos (agrupada por sistema).
 *
 * Segurança: pede confirmação com a lista do que será feito, envia um por vez igual ao
 * navegador (mesmos campos, mesma ordem, ISO-8859-1) e só marca ✓ depois de conferir na
 * tabela de vínculos que a mudança aconteceu.
 */
(() => {
  'use strict';

  const ANOS_PADRAO = 3;

  const fazerFetch =
    typeof content !== 'undefined' && content && typeof content.fetch === 'function'
      ? content.fetch.bind(content)
      : window.fetch.bind(window);

  // "hoje" à meia-noite, recalculado na hora de usar (a aba pode ficar aberta de um dia
  // para o outro; um vínculo que vence hoje tem que aparecer como "vence hoje")
  const hojeZero = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  let hoje = hojeZero();

  // ======================= utilidades =======================

  const norm = (s) => String(s || '').trim().toLowerCase();

  function paraData(s) {
    const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || '');
    return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
  }

  function formatar(d) {
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  const isoParaBr = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : '');
  const dataValida = (br) => {
    const d = paraData(br);
    return !!d && formatar(d) === br;
  };

  function somarAnos(anos) {
    const d = new Date(hoje);
    d.setFullYear(d.getFullYear() + anos);
    return d;
  }

  function isoDe(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function el(tag, attrs = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    filhos.flat().forEach((f) => f != null && e.append(f));
    return e;
  }

  // Envolve um campo de filtro com um "×" interno que limpa o campo
  function comLimpar(input, classeExtra) {
    const x = el('button', { type: 'button', class: 'sbu-x', title: 'Limpar', text: '×', tabindex: '-1' });
    const caixa = el('span', { class: 'sbu-limpavel' + (classeExtra ? ' ' + classeExtra : '') }, input, x);
    const mostrar = () => caixa.classList.toggle('sbu-tem-texto', input.value !== '');
    input.addEventListener('input', mostrar);
    x.addEventListener('mousedown', (e) => e.preventDefault()); // não tira o foco do campo
    x.addEventListener('click', (e) => {
      e.preventDefault();
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
    mostrar();
    return caixa;
  }

  // ---------- filtros com vários termos ("salus, tutor, digidoc") ----------
  const SEPARADOR = /[,;]+/;
  const simples = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const termosDe = (texto) => String(texto || '').split(SEPARADOR).map(simples).filter(Boolean);
  const casaAlgum = (alvo, termos) => !termos.length || termos.some((t) => simples(alvo).includes(t));

  // Seleciona sozinho o que um termo identifica sem dúvida: quando só um item contém
  // o termo (depois de uma pausa na digitação, com 3+ letras) ou, com o termo já
  // terminado (vírgula ou Enter), quando o nome é exatamente igual.
  // escolherPorTermo(termo, completo, jaFeitos) faz a seleção e devolve a chave do item.
  function autoSelecao(input, escolherPorTermo) {
    const feitos = new Set(); // não remarca o que a pessoa desmarcou de propósito
    let timer;
    const rodar = (final) => {
      const texto = input.value;
      if (!texto.trim()) { feitos.clear(); return; }
      const partes = texto.split(SEPARADOR);
      const fechou = /[,;]\s*$/.test(texto);
      partes.forEach((parte, i) => {
        const t = simples(parte);
        const completo = final || fechou || i < partes.length - 1;
        if (t.length < (completo ? 2 : 3)) return;
        escolherPorTermo(t, completo, feitos);
      });
    };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      if (!input.value.trim()) { feitos.clear(); return; }
      if (/[,;]/.test(input.value)) rodar(false);
      timer = setTimeout(() => rodar(false), 700);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      clearTimeout(timer);
      rodar(true);
    });
  }

  // escolhe 1 item entre candidatos [{chave, nome}] para um termo
  function unicoPara(termo, completo, candidatos) {
    if (completo) {
      const exatos = candidatos.filter((c) => simples(c.nome) === termo);
      if (exatos.length === 1) return exatos[0];
    }
    const contem = candidatos.filter((c) => simples(c.nome).includes(termo));
    return contem.length === 1 ? contem[0] : null;
  }

  // Codifica como o navegador faz num formulário de página ISO-8859-1
  function codificar(pares) {
    const enc = (s) => {
      let out = '';
      for (const ch of String(s)) {
        const c = ch.codePointAt(0);
        if (/[A-Za-z0-9*\-._]/.test(ch)) out += ch;
        else if (ch === ' ') out += '+';
        else if (c < 256) out += '%' + c.toString(16).toUpperCase().padStart(2, '0');
        else out += enc(`&#${c};`);
      }
      return out;
    };
    return pares.map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  }

  async function baixar(url, opcoes = {}) {
    const r = await fazerFetch(url, { credentials: 'include', ...opcoes });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = await r.arrayBuffer();
    const m = /charset=([\w-]+)/i.exec(r.headers.get('content-type') || '');
    let html;
    try { html = new TextDecoder(m ? m[1] : 'windows-1252').decode(buf); }
    catch (e) { html = new TextDecoder('windows-1252').decode(buf); }
    return new DOMParser().parseFromString(html, 'text/html');
  }

  function enviar(acao, pares) {
    return baixar(new URL(acao, location.href).href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: codificar(pares),
    });
  }

  // Lê os campos de um formulário na mesma ordem e regras do navegador
  function serializar(form) {
    const pares = [];
    for (const c of form.elements) {
      if (!c.name || c.disabled) continue;
      const tipo = (c.type || '').toLowerCase();
      if (['submit', 'button', 'reset', 'file', 'image'].includes(tipo)) continue;
      if ((tipo === 'radio' || tipo === 'checkbox') && !c.checked) continue;
      if (c.tagName === 'SELECT') {
        for (const o of c.options) if (o.selected) pares.push([c.name, o.value]);
        continue;
      }
      pares.push([c.name, c.value]);
    }
    return pares;
  }

  const valorDe = (pares, nome) => (pares.find(([k]) => k === nome) || [])[1];

  function definir(pares, nome, valor, depoisDe) {
    const i = pares.findIndex(([k]) => k === nome);
    if (i >= 0) { pares[i] = [nome, valor]; return; }
    const j = depoisDe ? pares.findIndex(([k]) => k === depoisDe) : -1;
    if (j >= 0) pares.splice(j + 1, 0, [nome, valor]);
    else pares.push([nome, valor]);
  }

  // Lê a tabela "Sistemas e Grupos" de um documento
  function lerVinculos(doc) {
    const primeiro = doc.querySelector('a[href*="ComponenteGrupoAction.preAlterar"]');
    const tabela = primeiro && primeiro.closest('table');
    if (!tabela) return [];
    const lista = [];
    let sistemaAtual = '';
    for (const tr of tabela.querySelectorAll('tr')) {
      const tds = tr.querySelectorAll(':scope > td');
      if (tds.length < 3) continue;
      const s = tds[0].textContent.trim();
      if (s) sistemaAtual = s;
      const a = tr.querySelector('a[href*="ComponenteGrupoAction.preAlterar"]');
      if (!a) continue;
      const u = new URL(a.getAttribute('href'), location.href);
      const sub = tds[2].querySelector('.subtexto');
      const primeiroTexto = tds[2].firstChild && tds[2].firstChild.nodeType === 3 ? tds[2].firstChild.textContent.trim() : '';
      lista.push({
        tr,
        tds,
        sistemaNome: sistemaAtual,
        grupoNome: tds[1].textContent.trim(),
        cpf: u.searchParams.get('strUsuarioId') || '',
        grupo: u.searchParams.get('intGrupoUsuarioId') || '',
        sistema: u.searchParams.get('strSistemaId') || '',
        urlEditar: u.href,
        inicio: primeiroTexto,
        expiracao: sub ? sub.textContent.trim() : '',
      });
    }
    return lista;
  }

  const acharVinculo = (doc, grupo, sistema) =>
    lerVinculos(doc).find((v) => v.grupo === String(grupo) && norm(v.sistema) === norm(sistema));

  // Tenta achar mensagens de erro/aviso do sistema numa resposta
  // Muda só a expiração de um vínculo existente (abre a tela do lápis por trás, mantém
  // início, Ativo e Documento, envia e confere na tabela). v: { urlEditar, sistema, grupo, cpf }.
  // Usado na expiração em lote e no "Atribuir a vários" (renovar quem já tem o grupo).
  async function alterarExpiracao(v, nova, { matricula = '', aoEstado = () => {} } = {}) {
    aoEstado('lendo o vínculo…');
    const doc = await baixar(v.urlEditar);
    const form = doc.querySelector('form[action*="posAlterar"]') || doc.getElementById('formCadastro');
    if (!form) throw new Error('a tela do vínculo não abriu (sessão expirada?)');

    const pares = serializar(form);
    if (!valorDe(pares, 'intGrupoUsuarioId')) {
      definir(pares, 'intGrupoUsuarioId', valorDe(pares, 'intGrupoId') || v.grupo, 'idSistema');
    }
    // Confere se a tela aberta é mesmo a do vínculo certo
    if (norm(valorDe(pares, 'strSistemaId')) !== norm(v.sistema) ||
        String(valorDe(pares, 'intGrupoUsuarioId')) !== String(v.grupo) ||
        String(valorDe(pares, 'strUsuarioId')) !== String(v.cpf)) {
      throw new Error('os dados da tela do vínculo não conferem com a linha da tabela; nada foi enviado');
    }
    if (!valorDe(pares, 'intMatriculaId') && matricula) definir(pares, 'intMatriculaId', matricula);
    const anterior = valorDe(pares, 'dtaExpiracaoGrupo');
    definir(pares, 'dtaExpiracaoGrupo', nova);

    // Documento: sistemas como o "App Portal do Servidor" exigem o Documento. Se o
    // vínculo foi criado sem ele, o Sentinela recusa a alteração. Nesse caso vai o
    // documento lembrado para esse grupo ou "*" (como o setor costuma preencher).
    const docSugerido = docParaExpiracao(v.sistema, v.grupo);
    let docPreenchido = false;
    const docVazio = () => !String(valorDe(pares, 'strDocumentoOficial') || '').trim();
    const preencherDoc = () => {
      definir(pares, 'strDocumentoOficial', docSugerido, 'indUsuarioAtivoGrupo');
      docPreenchido = true;
    };
    if (docVazio() && docObrigatorioConhecido(v.sistema) === 'S') preencherDoc();

    const acao = form.getAttribute('action') || 'ComponenteGrupoAction.posAlterar.mtw';
    const conferirTabela = async () => acharVinculo(await baixar(`UsuarioAction.preAlterar.mtw?strUsuarioId=${encodeURIComponent(v.cpf)}`), v.grupo, v.sistema);
    aoEstado('salvando…');
    let resp = await enviar(acao, pares);
    let achado = acharVinculo(resp, v.grupo, v.sistema);
    if (!achado || achado.expiracao !== nova) achado = await conferirTabela();
    // não gravou e o Documento estava vazio: tenta de novo com o Documento
    if ((!achado || achado.expiracao !== nova) && !docPreenchido && docVazio()) {
      preencherDoc();
      aoEstado('tentando de novo com o Documento…');
      resp = await enviar(acao, pares);
      achado = acharVinculo(resp, v.grupo, v.sistema);
      if (!achado || achado.expiracao !== nova) achado = await conferirTabela();
    }
    return { ok: !!achado && achado.expiracao === nova, achado, anterior, docPreenchido, docSugerido, resp };
  }

  // Documento para a expiração em lote: o lembrado para o grupo ou o padrão "*"
  function lerJSONGlobal(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function docParaExpiracao(sistema, grupo) {
    const lembrado = lerJSONGlobal('sbuDocPadrao')[`${norm(sistema)}|${grupo}`];
    return (lembrado && String(lembrado).trim()) || '*';
  }
  function docObrigatorioConhecido(sistema) {
    const c = lerJSONGlobal('sbuDocObrigatorio')[norm(sistema)];
    return c ? c.v : undefined;
  }

  function mensagensDoSistema(doc) {
    const textos = [];
    const re = /TINY\.box\.show\(\{\s*html\s*:\s*'((?:[^'\\]|\\.)*)'(?=\s*,)/g;
    doc.querySelectorAll('script').forEach((s) => {
      let m;
      while ((m = re.exec(s.textContent))) {
        const d = new DOMParser().parseFromString(m[1].replace(/<[^>]+>/g, ' '), 'text/html');
        const t = d.body.textContent.replace(/\s+/g, ' ').replace(/^Erro\s+/i, '').trim();
        if (t) textos.push(t);
      }
    });
    doc.querySelectorAll('.mensagem, .erro, .msg_erro, .msgErro, .alerta, .sucesso').forEach((e) => {
      const t = e.textContent.trim();
      if (t) textos.push(t);
    });
    return textos.join(' | ').replace(/\s+/g, ' ').slice(0, 300);
  }

  // ---------- Painel de registro (log) ----------

  function criarLog(destino) {
    destino.replaceChildren();
    // Tabela de duas colunas: nomes à esquerda; resultados todos começando no mesmo ponto
    const tabela = el('div', { class: 'sbu-log-tabela' });
    destino.append(tabela);
    return {
      linha(rotulo) {
        const status = el('span', { class: 'sbu-log-status', text: 'aguardando…' });
        const detalhe = el('div', { class: 'sbu-log-detalhe' });
        tabela.append(el('div', { class: 'sbu-log-linha' },
          el('span', { class: 'sbu-log-rotulo', text: rotulo }),
          el('span', { class: 'sbu-log-celula' }, status, detalhe)));
        return {
          estado(texto, classe) { status.textContent = texto; status.className = 'sbu-log-status ' + (classe || ''); },
          obs(texto) { detalhe.append(el('div', { class: 'sbu-log-obs', text: texto })); },
        };
      },
      resumo(texto, classe) { destino.append(el('div', { class: 'sbu-log-resumo ' + (classe || ''), text: texto })); },
      acao(texto, fn) { destino.append(el('button', { type: 'button', class: 'sbu-btn sbu-btn-claro', onclick: fn, text: texto })); },
    };
  }

  const matriculaDaPagina = () =>
    ((document.getElementById('intMatricula') || {}).value || (document.getElementById('intMatriculaId') || {}).value || '').trim();

  // ======================= A) EXPIRAÇÃO EM LOTE =======================
  // Barra discreta que só aparece quando há vínculos marcados na tabela.

  function montarExpiracaoEmLote(vinculos, visao) {
    const contagem = el('b', { class: 'sbu-barra-cont' });
    const link = (texto, fn) => el('a', { href: '#', class: 'sbu-link', text: texto, onclick: (e) => { e.preventDefault(); fn(); } });
    // Data padrão de expiração (guardada neste navegador). Se não houver, ou se já
    // tiver passado, sugere hoje + 3 anos.
    const CHAVE_DATA_PADRAO = 'sbuExpiracaoPadrao';
    const lerPadrao = () => { try { return localStorage.getItem(CHAVE_DATA_PADRAO) || ''; } catch (e) { return ''; } };
    const padraoValido = () => { const p = lerPadrao(); return /^\d{4}-\d{2}-\d{2}$/.test(p) && p >= isoDe(hoje) ? p : ''; };
    const data = el('input', { type: 'date', class: 'sbu-data', value: padraoValido() || isoDe(somarAnos(ANOS_PADRAO)) });
    const areaPadrao = el('span', { class: 'sbu-data-padrao' });
    function desenharPadrao() {
      areaPadrao.replaceChildren();
      const p = padraoValido();
      if (p && data.value === p) {
        areaPadrao.append(el('span', { class: 'sbu-data-padrao-ok', text: '★ data padrão' }), ' ',
          link('remover padrão', () => { try { localStorage.removeItem(CHAVE_DATA_PADRAO); } catch (e) { /* ignora */ } desenharPadrao(); }));
      } else if (data.value) {
        areaPadrao.append(link('definir como padrão', () => {
          try { localStorage.setItem(CHAVE_DATA_PADRAO, data.value); } catch (e) { /* ignora */ }
          desenharPadrao();
        }));
        if (p) areaPadrao.append(' · ', link(`usar padrão (${isoParaBr(p)})`, () => { data.value = p; desenharPadrao(); }));
      }
    }
    data.addEventListener('input', desenharPadrao);
    data.addEventListener('change', desenharPadrao);
    const botao = el('button', { type: 'button', class: 'sbu-btn', text: 'Aplicar', onclick: aplicar });
    const botaoRemover = el('button', { type: 'button', class: 'sbu-btn sbu-btn-perigo', onclick: removerSelecionados,
      title: 'Remove os vínculos selecionados (tira o acesso do usuário a esses grupos)' });
    const log = el('div', { class: 'sbu-log' });

    const barra = el('div', { class: 'sbu-barra' },
      contagem,
      el('span', { class: 'sbu-barra-rotulo', text: 'Nova expiração' }), data,
      areaPadrao,
      botao,
      el('span', { class: 'sbu-barra-sep' }),
      botaoRemover,
      el('span', { class: 'sbu-barra-fim' }, el('button', { type: 'button', class: 'sbu-x sbu-x-acao', text: '×', title: 'Limpar a seleção',
        onclick: () => { vinculos.forEach((v) => { v.chk.checked = false; }); atualizar(); } })));
    const painel = el('div', { class: 'sbu-lote sbu-lote-exp' }, barra, log);
    visao.inserirPainel(painel);
    desenharPadrao();

    let rodando = false;
    vinculos.forEach((v) => v.chk.addEventListener('change', atualizar));
    visao.aoRenderizar = atualizar;
    atualizar();

    function atualizar() {
      if (visao.sincronizar) visao.sincronizar();
      const n = vinculos.filter((v) => v.chk.checked).length;
      const ocultos = vinculos.filter((v) => v.chk.checked && !visao.visivel(v)).length;
      contagem.textContent = `${n} selecionado${n === 1 ? '' : 's'}`;
      contagem.title = ocultos ? `${ocultos} deles não aparece${ocultos > 1 ? 'm' : ''} com o filtro atual` : '';
      if (ocultos) contagem.append(el('span', { class: 'sbu-barra-ocultos', text: ` (${ocultos} fora do filtro)` }));
      barra.classList.toggle('sbu-oculto', n === 0 && !rodando);
      painel.classList.toggle('sbu-oculto', n === 0 && !rodando && !log.childNodes.length);
      botao.disabled = rodando;
      botaoRemover.disabled = rodando;
      botaoRemover.textContent = `Remover ${n === 1 ? 'selecionado' : 'selecionados'}`;
    }

    // ---------- remover vínculos selecionados (o mesmo que a lixeira faz) ----------
    async function removerSelecionados() {
      const sel = vinculos.filter((v) => v.chk.checked);
      if (!sel.length || rodando) return;
      const L = criarLog(log);
      const nome = ((document.getElementById('strUsuario') || document.getElementById('strNome') || {}).value || '').trim();
      const cpf = (sel.find((v) => v.excluir) || {}).excluir?.cpf || sel[0].cpf;
      const lista = sel.map((v) => `• ${v.sistemaNome} — ${v.grupoNome}`).join('\n');
      if (!await sbuDialogo.confirmar(`REMOVER ${sel.length} vínculo(s)${nome ? ` de ${nome}` : ''}?\nO usuário perde o acesso a esses grupos.\n\n${lista}`, { ok: 'Remover', perigo: true })) return;

      rodando = true;
      atualizar();
      const linhas = new Map();
      sel.forEach((v) => linhas.set(v, L.linha(`${v.sistemaNome} — ${v.grupoNome}`)));
      const url = new URL('ComponenteGrupoAction.ajaxRemoveCompGrupo.mtw', location.href).href;
      const pedir = (v, metodo) => {
        const corpo = codificar([['strSistemaId', v.excluir.sistema], ['intGrupoUsuarioId', v.excluir.grupo], ['strUsuarioId', v.excluir.cpf]]);
        return metodo === 'GET'
          ? fazerFetch(`${url}?${corpo}`, { credentials: 'include', headers: { isAjaxRequest: 'true' } })
          : fazerFetch(url, { method: 'POST', credentials: 'include', body: corpo,
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', isAjaxRequest: 'true', 'mentaAjax-version': '2.6.1' } });
      };
      // confere numa cópia nova da tela do usuário quais vínculos ainda existem
      const conferir = async () => {
        const doc = await baixar(`UsuarioAction.preAlterar.mtw?strUsuarioId=${encodeURIComponent(cpf)}`);
        const campo = doc.querySelector('input[name="strUsuarioId"]');
        if (!campo || campo.value.replace(/\D/g, '') !== String(cpf).replace(/\D/g, '')) throw new Error('não deu para conferir (sessão expirada?)');
        return doc;
      };

      const pendentes = [];
      for (const v of sel) {
        const linha = linhas.get(v);
        if (!v.excluir) { linha.estado('✗ esta linha não tem lixeira no Sentinela', 'erro'); continue; }
        linha.estado('removendo…', 'andamento');
        try {
          const r = await pedir(v, 'POST');
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          pendentes.push(v);
        } catch (e) { linha.estado('✗ erro', 'erro'); linha.obs(e.message || String(e)); }
      }

      let ok = 0; let falha = sel.length - pendentes.length;
      try {
        let doc = pendentes.length ? await conferir() : null;
        let ainda = pendentes.filter((v) => acharVinculo(doc, v.grupo, v.sistema));
        if (ainda.length) { // segunda tentativa, do outro jeito
          for (const v of ainda) { try { await pedir(v, 'GET'); } catch (e) { /* confere abaixo */ } }
          doc = await conferir();
        }
        pendentes.forEach((v) => {
          const linha = linhas.get(v);
          if (acharVinculo(doc, v.grupo, v.sistema)) {
            falha++;
            linha.estado('✗ continua vinculado', 'erro');
          } else {
            ok++;
            linha.estado('✓ removido', 'ok');
            v.removido = true;
            v.chk.checked = false;
          }
        });
      } catch (e) {
        pendentes.forEach((v) => { linhas.get(v).estado('? enviado, mas não conferido', 'aviso'); });
        falha += pendentes.length;
        L.resumo(e.message || String(e), 'erro');
      }

      rodando = false;
      visao.atualizar();
      L.resumo(`Concluído: ${ok} removido(s)${falha ? `, ${falha} com problema` : ''}.`, falha ? 'erro' : 'ok');
      L.acao('Recarregar a página', () => location.reload());
      L.acao('Fechar', () => { log.replaceChildren(); atualizar(); });
      atualizar();
    }

    async function aplicar() {
      const sel = vinculos.filter((v) => v.chk.checked);
      const nova = isoParaBr(data.value);
      const L = criarLog(log);

      if (!sel.length) return;
      if (!dataValida(nova)) { L.resumo('Escolha uma data válida.', 'erro'); return; }
      hoje = hojeZero();
      if (paraData(nova) < hoje && !await sbuDialogo.confirmar(`A data ${nova} já passou. Esses sistemas ficarão VENCIDOS. Continuar mesmo assim?`)) return;

      const lista = sel.map((v) => `• ${v.sistemaNome} — ${v.grupoNome} (hoje: ${v.expiracao || '?'})`).join('\n');
      if (!await sbuDialogo.confirmar(`Alterar a expiração de ${sel.length} vínculo(s) para ${nova}?\n\n${lista}`)) return;

      rodando = true;
      atualizar();
      let ok = 0; let falha = 0;
      const matricula = matriculaDaPagina();

      for (const v of sel) {
        const linha = L.linha(`${v.sistemaNome} — ${v.grupoNome}`);
        try {
          const r = await alterarExpiracao(v, nova, { matricula, aoEstado: (t) => linha.estado(t, 'andamento') });
          const { achado, anterior, docPreenchido, docSugerido, resp } = r;
          if (achado && achado.expiracao === nova) {
            ok++;
            linha.estado(`✓ ${anterior} → ${nova}`, 'ok');
            if (docPreenchido) linha.obs(`O Documento estava vazio; foi enviado "${docSugerido}".`);
            v.expiracao = nova;
            v.chk.checked = false;
          } else {
            falha++;
            linha.estado('✗ não confirmado', 'erro');
            const msg = mensagensDoSistema(resp);
            linha.obs(`A tabela não mostra a data nova${achado ? ` (continua ${achado.expiracao})` : ''}.${msg ? ' Sistema disse: ' + msg : ''}`);
          }
        } catch (e) {
          falha++;
          linha.estado('✗ erro', 'erro');
          linha.obs(e.message || String(e));
        }
      }

      rodando = false;
      visao.atualizar();
      L.resumo(`Concluído: ${ok} alterado(s)${falha ? `, ${falha} com problema` : ''}.`, falha ? 'erro' : 'ok');
      L.acao('Recarregar a página', () => location.reload());
      L.acao('Fechar', () => { log.replaceChildren(); atualizar(); });
      atualizar();
    }
  }

  // ======================= B) VINCULAR VÁRIOS SISTEMAS =======================
  // Marca vários sistemas; para cada um, a extensão carrega os grupos (usando o
  // próprio campo "Sistema" da tela, que fica escondido) e você marca os grupos.
  // Também: grupos padrão, Documento por grupo, filtro de grupos e modo lista.

  const DOC_PADRAO_INICIAL = '*';

  // multi (opcional): modo "Atribuir a vários" (tela de consulta). O formulário vem de
  // uma tela de vínculos aberta por trás (iframe), só para listar sistemas e carregar
  // grupos. { destino, rodape, inicio, expiracao, ativo(), usuarios(), aoTerminar(relatorio) }
  function montarInsercaoEmLote(form, multi) {
    const docForm = form.ownerDocument || document;
    const selSistema = form.querySelector('select[name="strSistemaId"]');
    const selGrupo = form.querySelector('select[name="intGrupoUsuarioId"]');
    if (!selSistema || !selGrupo) return;

    const sistemas = [...selSistema.options]
      .filter((o) => o.value.trim() !== '')
      .map((o) => ({ valor: o.value, nome: o.textContent.trim() }));
    const escolhidos = new Map();   // valor do sistema -> estado do bloco
    const cacheGrupos = new Map();
    let docReferencia = document;   // tabela de vínculos mais recente (atualizada após inserir)
    let rodando = false;
    const jaVinculado = (sistema, grupo) => !multi && !!acharVinculo(docReferencia, grupo, sistema);
    const semAcento = (t) => norm(t).normalize('NFD').replace(/[̀-ͯ]/g, '');
    const lerJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
    const gravarJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignora */ } };

    // ---------- campos/botões nativos que o painel substitui ----------
    const nativos = multi ? [] : [
      selSistema.closest('.campo'),
      selGrupo.closest('.campo'),
      ...['link_submit', 'link_submit_inferior'].map((id) => { const a = document.getElementById(id); return a && (a.closest('.box_botoes_inferior') || a.closest('li') || a); }),
    ].filter(Boolean);

    // ---------- interface ----------
    const busca = el('input', { type: 'text', class: 'sbu-tab-busca', placeholder: 'Filtrar sistemas' });
    const buscaGrupos = el('input', { type: 'text', class: 'sbu-tab-busca', placeholder: 'Filtrar grupos' });
    const linkModo = el('a', { href: '#', class: 'sbu-link sbu-ins-modo' });
    const listaSistemas = el('div', { class: 'sbu-sis-lista' });
    const blocos = el('div', { class: 'sbu-sis-blocos' });
    const resumoDatas = el('span', { class: 'sbu-dica' });
    const botao = el('button', { type: 'button', class: 'sbu-btn', onclick: inserir });
    const log = el('div', { class: 'sbu-log' });

    busca.placeholder = 'Filtrar sistemas';
    buscaGrupos.placeholder = 'Filtrar grupos';
    busca.title = 'Separe por vírgula para procurar vários: salus, tutor, digidoc. Quando só um sistema combina, ele é marcado sozinho.';
    buscaGrupos.title = 'Separe por vírgula para procurar vários grupos. Quando só um grupo de um sistema combina, ele é marcado sozinho.';
    const ICONE_SALVAR = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 1.5h9l2.5 2.5v10.5h-11.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><rect x="5" y="1.5" width="5.5" height="4" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="4.5" y="9" width="7" height="5.5" rx="0.5" fill="currentColor"/></svg>';
    const botaoSalvarPerfil = el('button', { type: 'button', class: 'sbu-mini-btn sbu-perfil-salvar' });
    botaoSalvarPerfil.append(document.importNode(new DOMParser().parseFromString(ICONE_SALVAR.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement, true), ' Salvar');
    const barraPerfis = el('div', { class: 'sbu-perfis' }); // só para os avisos
    const seletorPerfil = el('select', { class: 'sbu-perfil-select', title: 'Perfil de sistemas padrão' });
    function desmarcarTodos() {
      [...escolhidos.keys()].forEach((v) => { const c = caixasSistema.get(v); if (c) c.chk.checked = false; });
      escolhidos.clear();
      desenhar();
    }
    const linkDesmarcar = el('a', { href: '#', class: 'sbu-link sbu-desmarcar', text: 'desmarcar todos',
      title: 'Tirar todos os sistemas escolhidos',
      onclick: (ev) => { ev.preventDefault(); desmarcarTodos(); } });
    const painel = el('div', { class: 'sbu-lote sbu-ins' },
      el('div', { class: 'sbu-ins-topo' }, el('b', { text: 'Vincular vários sistemas' }),
        el('span', { class: 'sbu-ins-filtro1 sbu-perfil-botoes' }, seletorPerfil, botaoSalvarPerfil),
        comLimpar(busca), comLimpar(buscaGrupos), linkModo),
      barraPerfis,
      listaSistemas,
      blocos,
      multi ? '' : el('div', { class: 'sbu-ins-rodape' }, resumoDatas, linkDesmarcar, botao),
      multi ? '' : log);

    // alternar entre o painel e a tela original do Sentinela
    let telaOriginal = false;
    const linkOriginal = el('a', { href: '#', class: 'sbu-link sbu-tab-original', text: 'mostrar tela original',
      onclick: (ev) => { ev.preventDefault(); telaOriginal = !telaOriginal; aplicarTela(); } });
    function aplicarTela() {
      nativos.forEach((n) => n.classList.toggle('sbu-oculto', !telaOriginal));
      painel.classList.toggle('sbu-oculto', telaOriginal);
      linkOriginal.textContent = telaOriginal ? 'voltar para "Vincular vários sistemas"' : 'mostrar tela original';
    }
    if (multi) {
      multi.destino.append(painel);
      multi.rodape.append(el('div', { class: 'sbu-ins-rodape' }, resumoDatas, linkDesmarcar, botao), log);
    } else {
      const topo = el('div', { class: 'sbu-tab-topo' }, linkOriginal);
      form.parentNode.insertBefore(topo, form.nextSibling);
      topo.after(painel);
      aplicarTela();
    }

    // modo lista (um embaixo do outro, em janelinha) x grade
    const CHAVE_MODO = 'sbuVincModoLista';
    let modoLista = (() => { try { return localStorage.getItem(CHAVE_MODO) === 'sim'; } catch (e) { return false; } })();
    function aplicarModo() {
      painel.classList.toggle('sbu-modo-lista', modoLista);
      linkModo.textContent = modoLista ? 'ver em grade' : 'ver em lista';
    }
    linkModo.addEventListener('click', (ev) => {
      ev.preventDefault();
      modoLista = !modoLista;
      try { localStorage.setItem(CHAVE_MODO, modoLista ? 'sim' : 'nao'); } catch (e) { /* ignora */ }
      aplicarModo();
    });
    aplicarModo();

    const caixasSistema = new Map();
    sistemas.forEach((s) => {
      const chk = el('input', { type: 'checkbox' });
      chk.addEventListener('change', () => (chk.checked ? escolher(s) : remover(s.valor)));
      const tag = el('span', { class: 'sbu-doc-tag sbu-oculto', text: 'doc', title: 'Este sistema exige o campo Documento' });
      const rotulo = el('label', { class: 'sbu-sis-item', title: s.nome }, chk, ' ', s.nome, ' ', tag);
      caixasSistema.set(s.valor, { chk, rotulo, s, tag });
      listaSistemas.append(rotulo);
    });

    const marcarSistema = (valor) => {
      const c = caixasSistema.get(valor);
      if (c && !c.chk.checked) { c.chk.checked = true; escolher(c.s); }
    };
    busca.addEventListener('input', () => {
      const termos = termosDe(busca.value);
      caixasSistema.forEach(({ rotulo, s }) => rotulo.classList.toggle('sbu-oculto', !casaAlgum(s.nome, termos)));
    });
    autoSelecao(busca, (termo, completo, feitos) => {
      const achado = unicoPara(termo, completo, sistemas.map((s) => ({ chave: s.valor, nome: s.nome })));
      if (!achado || feitos.has(achado.chave)) return;
      feitos.add(achado.chave);
      marcarSistema(achado.chave);
    });
    buscaGrupos.addEventListener('input', () => desenhar());
    autoSelecao(buscaGrupos, (termo, completo, feitos) => {
      let mudou = false;
      escolhidos.forEach((e) => {
        if (e.estado !== 'ok') return;
        const achado = unicoPara(termo, completo, e.grupos.map((g) => ({ chave: g.valor, nome: g.nome })));
        const chave = achado && `${e.valor}|${achado.chave}`;
        if (!achado || feitos.has(chave)) return;
        feitos.add(chave);
        if (!e.marcados.has(achado.chave)) { e.marcados.add(achado.chave); mudou = true; }
      });
      if (mudou) desenhar();
    });

    // ---------- datas e "Ativo" vêm do formulário do sistema ----------
    const lerCampo = (nome) => {
      if (multi) {
        if (nome === 'dtaInicioGrupo') return isoParaBr(multi.inicio.value);
        if (nome === 'dtaExpiracaoGrupo') return isoParaBr(multi.expiracao.value);
        return '';
      }
      const c = form.querySelector(`[name="${nome}"]`); return c ? c.value.trim() : '';
    };
    const ativoDoForm = () => (multi ? multi.ativo() : (form.querySelector('input[name="indUsuarioAtivoGrupo"]:checked') || {}).value || 'S');
    function atualizarResumo() {
      resumoDatas.textContent = `Início ${lerCampo('dtaInicioGrupo') || '?'} · Expira ${lerCampo('dtaExpiracaoGrupo') || '?'} · Ativo: ${ativoDoForm() === 'S' ? 'Sim' : 'Não'}` + (multi ? '' : ' — do formulário acima');
    }
    if (!multi) {
      form.addEventListener('input', atualizarResumo);
      form.addEventListener('change', atualizarResumo);
    }

    // ======================= Documento =======================
    // O Sentinela diz, por sistema, se o Documento é obrigatório (SistemaAction.ajaxObrigaDocumento).
    const CHAVE_DOC_OBRIGA = 'sbuDocObrigatorio';   // { sistema: { v: 'S'|'N', ts } }
    const CHAVE_DOC_VALOR = 'sbuDocPadrao';         // { "sistema|grupo": "valor lembrado" }
    const VALIDADE_DOC_MS = 7 * 24 * 3600 * 1000;
    const exigeDoc = (valor) => { const c = lerJSON(CHAVE_DOC_OBRIGA)[norm(valor)]; return c ? c.v : undefined; };
    function marcarExige(valor, v) {
      const todos = lerJSON(CHAVE_DOC_OBRIGA);
      todos[norm(valor)] = { v, ts: Date.now() };
      gravarJSON(CHAVE_DOC_OBRIGA, todos);
      const c = caixasSistema.get(valor);
      if (c) c.tag.classList.toggle('sbu-oculto', v !== 'S');
    }
    const docLembrado = (sis, grupo) => lerJSON(CHAVE_DOC_VALOR)[`${norm(sis)}|${grupo}`];
    function lembrarDoc(sis, grupo, valor) {
      const todos = lerJSON(CHAVE_DOC_VALOR);
      todos[`${norm(sis)}|${grupo}`] = valor;
      gravarJSON(CHAVE_DOC_VALOR, todos);
    }

    function lerRespostaSN(texto) {
      const t = String(texto || '');
      const m = /value[^A-Za-z0-9]{0,8}([SN])(?![A-Za-z0-9])/.exec(t) || /^\s*["']?([SN])["']?\s*$/.exec(t);
      return m ? m[1] : undefined;
    }

    async function consultarDoc(valor) {
      const cache = lerJSON(CHAVE_DOC_OBRIGA)[norm(valor)];
      if (cache && Date.now() - cache.ts < VALIDADE_DOC_MS) return cache.v;
      try {
        const r = await fazerFetch(new URL('SistemaAction.ajaxObrigaDocumento.mtw', location.href).href, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', isAjaxRequest: 'true', 'mentaAjax-version': '2.6.1' },
          body: codificar([['strSistemaId', valor]]),
        });
        if (!r.ok) return undefined;
        const v = lerRespostaSN(await r.text());
        if (v) marcarExige(valor, v);
        return v;
      } catch (e) { return undefined; }
    }

    // mostra as marcas "doc" já conhecidas e consulta, aos poucos, as que faltam
    caixasSistema.forEach(({ s, tag }) => tag.classList.toggle('sbu-oculto', exigeDoc(s.valor) !== 'S'));
    (async () => {
      const faltam = sistemas.filter((s) => {
        const c = lerJSON(CHAVE_DOC_OBRIGA)[norm(s.valor)];
        return !c || Date.now() - c.ts >= VALIDADE_DOC_MS;
      });
      const trabalhar = async () => { while (faltam.length) await consultarDoc(faltam.shift().valor); };
      await Promise.all([trabalhar(), trabalhar()]);
      if (escolhidos.size) desenhar();
    })();

    // ---------- carregamento dos grupos de um sistema ----------
    let filaCarga = Promise.resolve();
    function carregarGrupos(valor) {
      if (cacheGrupos.has(valor)) return Promise.resolve(cacheGrupos.get(valor));
      const p = filaCarga.then(() => trocarSistemaEEsperar(valor));
      filaCarga = p.catch(() => {});
      return p.then((g) => { cacheGrupos.set(valor, g); return g; });
    }

    function trocarSistemaEEsperar(valor) {
      return new Promise((resolve) => {
        let limite; let quieto;
        const ler = () => [...selGrupo.options].filter((o) => o.value !== '').map((o) => ({ valor: o.value, nome: o.textContent.trim() }));
        const terminar = () => { obs.disconnect(); clearTimeout(limite); clearTimeout(quieto); resolve(ler()); };
        const obs = new MutationObserver(() => { clearTimeout(quieto); quieto = setTimeout(terminar, 250); });
        obs.observe(selGrupo, { childList: true });
        limite = setTimeout(terminar, 8000);
        selSistema.value = valor;
        const span = docForm.querySelector('#uniform-strSistemaId > span');
        const opt = selSistema.options[selSistema.selectedIndex];
        if (span && opt) span.textContent = opt.textContent;
        selSistema.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    // ---------- grupos padrão por sistema (guardados neste navegador) ----------
    const CHAVE_PADROES = 'sbuGruposPadrao';
    const padraoDe = (valor) => lerJSON(CHAVE_PADROES)[norm(valor)] || [];
    function gravarPadrao(valor, ids) {
      const todos = lerJSON(CHAVE_PADROES);
      if (ids.length) todos[norm(valor)] = ids; else delete todos[norm(valor)];
      gravarJSON(CHAVE_PADROES, todos);
    }

    // gruposForcados (opcional): ids a marcar no lugar dos grupos padrão (usado pelos "sistemas padrão")
    function escolher(s, gruposForcados) {
      const marcarForcados = (e) => {
        e.grupos.forEach((g) => { if (gruposForcados.includes(g.valor)) e.marcados.add(g.valor); });
      };
      if (escolhidos.has(s.valor)) {
        const e = escolhidos.get(s.valor);
        return (e.carga || Promise.resolve()).then(() => { if (gruposForcados) marcarForcados(e); return e; });
      }
      const e = { ...s, estado: 'carregando', grupos: [], marcados: new Set(), expandido: false, aviso: '', docs: new Map(), docManual: false };
      escolhidos.set(s.valor, e);
      desenhar();
      consultarDoc(s.valor).then(() => { if (escolhidos.has(s.valor)) desenhar(); });
      e.carga = carregarGrupos(s.valor).then((grupos) => {
        if (!escolhidos.has(s.valor)) return e;
        e.grupos = grupos;
        e.estado = grupos.length ? 'ok' : 'vazio';
        const padrao = padraoDe(e.valor);
        if (gruposForcados) marcarForcados(e);
        else grupos.forEach((g) => { if (padrao.includes(g.valor)) e.marcados.add(g.valor); });
        e.expandido = !padrao.some((id) => grupos.some((g) => g.valor === id));
        desenhar();
        return e;
      });
      return e.carga;
    }

    function remover(valor) {
      escolhidos.delete(valor);
      const c = caixasSistema.get(valor);
      if (c) c.chk.checked = false;
      desenhar();
    }

    function avisar(e, texto) {
      e.aviso = texto;
      desenhar();
      setTimeout(() => { e.aviso = ''; desenhar(); }, 2500);
    }

    function salvarComoPadrao(e) {
      const anterior = padraoDe(e.valor);
      const jaTinha = anterior.filter((id) => jaVinculado(e.valor, id)); // mantém os que o usuário atual já tem
      const ids = [...new Set([...e.marcados, ...jaTinha])];
      gravarPadrao(e.valor, ids);
      e.expandido = !ids.length;
      avisar(e, ids.length ? `padrão salvo (${ids.length} grupo${ids.length > 1 ? 's' : ''})` : 'padrão removido');
    }

    function limparPadrao(e) {
      gravarPadrao(e.valor, []);
      e.expandido = true;
      avisar(e, 'padrão removido');
    }

    const precisaDoc = (e) => exigeDoc(e.valor) === 'S' || e.docManual;
    const docDoGrupo = (e, gv) => (e.docs.has(gv) ? e.docs.get(gv) : (docLembrado(e.valor, gv) ?? DOC_PADRAO_INICIAL));

    // ---------- desenho dos blocos (um por sistema escolhido) ----------
    function desenhar() {
      // guarda a rolagem de cada lista de grupos (e da página) para não voltar ao topo
      const rolagens = new Map();
      blocos.querySelectorAll('.sbu-sis-bloco').forEach((b) => {
        const g = b.querySelector('.sbu-grupos');
        if (g) rolagens.set(b.dataset.sis, g.scrollTop);
      });
      const yPagina = window.scrollY;
      blocos.replaceChildren();
      const termosG = termosDe(buscaGrupos.value);
      const filtroG = termosG.length > 0;
      escolhidos.forEach((e) => {
        const status = e.estado === 'carregando' ? 'carregando grupos…'
          : e.estado === 'vazio' ? 'nenhum grupo encontrado' : '';
        const padrao = padraoDe(e.valor).filter((id) => e.grupos.some((g) => g.valor === id));
        const temPadrao = padrao.length > 0;
        const comDoc = precisaDoc(e);
        const grupos = el('div', { class: 'sbu-grupos' });
        let mostrados = 0;
        e.grupos.forEach((g) => {
          const ja = jaVinculado(e.valor, g.valor);
          const ehPadrao = padrao.includes(g.valor);
          const marcado = e.marcados.has(g.valor);
          if (filtroG) {
            if (!casaAlgum(g.nome, termosG) && !marcado) return;
          } else if (temPadrao && !e.expandido && !ehPadrao && !marcado) {
            return;
          }
          mostrados++;
          const chk = el('input', { type: 'checkbox' });
          chk.checked = marcado;
          chk.disabled = rodando;
          chk.addEventListener('change', () => {
            if (chk.checked) e.marcados.add(g.valor); else e.marcados.delete(g.valor);
            desenhar();
          });
          const rotulo = el('label', { class: 'sbu-grupo' + (ja ? ' sbu-grupo-ja' : '') + (ehPadrao ? ' sbu-grupo-padrao' : ''),
            title: g.nome + (ja ? ' — o usuário já tem este grupo: pode marcar (para salvar no perfil), mas ele é pulado ao vincular' : ehPadrao ? ' — grupo padrão deste sistema' : '') },
            chk, ' ', ehPadrao ? el('span', { class: 'sbu-estrela', text: '★ ' }) : '', g.nome, ja ? el('span', { class: 'sbu-ja-tag', text: ' já vinculado' }) : '');
          const item = el('span', { class: 'sbu-grupo-item' }, rotulo);
          if (comDoc && marcado) {
            const doc = el('input', { type: 'text', class: 'sbu-doc-input', placeholder: 'Documento', title: 'Documento deste grupo (fica lembrado para as próximas vezes)' });
            doc.value = docDoGrupo(e, g.valor);
            doc.disabled = rodando;
            doc.addEventListener('input', () => { e.docs.set(g.valor, doc.value); lembrarDoc(e.valor, g.valor, doc.value.trim()); atualizarBotao(); });
            item.append(el('span', { class: 'sbu-doc-rotulo', text: 'Doc.:' }), doc);
          }
          grupos.append(item);
        });
        if (filtroG && !mostrados && e.estado === 'ok') grupos.append(el('span', { class: 'sbu-dica', text: 'nenhum grupo com esse filtro' }));
        if (temPadrao && !filtroG) {
          grupos.append(el('a', { href: '#', class: 'sbu-link sbu-ver-todos',
            text: e.expandido ? 'mostrar só os padrão' : `mostrar todos (${e.grupos.length})`,
            onclick: (ev) => { ev.preventDefault(); e.expandido = !e.expandido; desenhar(); } }));
        }

        // ações do bloco
        const acoes = el('span', { class: 'sbu-sis-acoes' });
        if (e.aviso) acoes.append(el('span', { class: 'sbu-sis-aviso', text: `✓ ${e.aviso}` }));
        if (e.estado === 'ok') {
          const marcadosOrd = [...e.marcados].sort().join(',');
          if (e.marcados.size && marcadosOrd !== [...padrao].sort().join(',')) {
            acoes.append(el('a', { href: '#', class: 'sbu-link', text: temPadrao ? 'atualizar padrão' : 'salvar como padrão',
              title: 'Da próxima vez, os grupos marcados agora já virão marcados',
              onclick: (ev) => { ev.preventDefault(); salvarComoPadrao(e); } }));
          }
          if (temPadrao) acoes.append(el('a', { href: '#', class: 'sbu-link', text: 'limpar padrão', onclick: (ev) => { ev.preventDefault(); limparPadrao(e); } }));
          if (exigeDoc(e.valor) !== 'S') {
            acoes.append(el('a', { href: '#', class: 'sbu-link', text: e.docManual ? 'sem documento' : 'informar documento',
              title: 'Mostrar/ocultar o campo Documento nos grupos marcados deste sistema',
              onclick: (ev) => { ev.preventDefault(); e.docManual = !e.docManual; desenhar(); } }));
          }
        }
        acoes.append(el('button', { type: 'button', class: 'sbu-x sbu-x-acao', text: '×', title: `Tirar ${e.nome} da seleção`,
          onclick: (ev) => { ev.preventDefault(); remover(e.valor); } }));

        if (e.marcados.size) e.semGrupoAviso = false;
        blocos.append(el('div', { class: 'sbu-sis-bloco' + (e.semGrupoAviso ? ' sbu-bloco-sem-grupo' : ''), 'data-sis': e.valor },
          el('div', { class: 'sbu-sis-bloco-tit' },
            el('b', { text: e.nome }),
            temPadrao ? el('span', { class: 'sbu-bd sbu-bd-padrao', text: 'com padrão' }) : '',
            exigeDoc(e.valor) === 'S' ? el('span', { class: 'sbu-bd sbu-bd-doc', text: 'exige Documento', title: 'O Sentinela exige o campo Documento para este sistema' }) : '',
            status ? el('span', { class: 'sbu-dica', text: ` ${status}` }) : '',
            acoes),
          grupos));
      });
      blocos.querySelectorAll('.sbu-sis-bloco').forEach((b) => {
        const g = b.querySelector('.sbu-grupos');
        const y = rolagens.get(b.dataset.sis);
        if (g && y) g.scrollTop = y;
      });
      if (Math.abs(window.scrollY - yPagina) > 1) window.scrollTo(window.scrollX, yPagina);
      atualizarBotao();
      desenharPerfis();
    }

    // ======================= Perfis de sistemas padrão =======================
    // Cada perfil (Servidor, Magistrado...) guarda sistemas + grupos neste navegador.
    // "★ Marcar" marca os do perfil escolhido; "Salvar" grava a seleção atual nele.
    const CHAVE_PERFIS = 'sbuPerfis';   // { ativo: id, lista: [{ id, nome, itens: [{ s, n, g: [{ v, n }] }] }] }
    const novoId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    function lerPerfis() {
      let dados = null;
      try { dados = JSON.parse(localStorage.getItem(CHAVE_PERFIS)); } catch (e) { dados = null; }
      if (!dados || !Array.isArray(dados.lista)) {
        dados = { ativo: '', lista: [] };
        // traz o "sistemas padrão" da versão anterior, se houver
        let antigo = [];
        try { antigo = JSON.parse(localStorage.getItem('sbuPacotePadrao')) || []; } catch (e) { antigo = []; }
        if (Array.isArray(antigo) && antigo.length) dados.lista.push({ id: novoId(), nome: 'Padrão', itens: antigo });
        dados.lista.push({ id: novoId(), nome: 'Servidor', itens: [] }, { id: novoId(), nome: 'Magistrado', itens: [] });
        dados.ativo = dados.lista[0].id;
        gravarPerfis(dados);
        try { localStorage.removeItem('sbuPacotePadrao'); } catch (e) { /* ignora */ }
      }
      if (!dados.lista.some((p) => p.id === dados.ativo) && dados.lista.length) dados.ativo = dados.lista[0].id;
      return dados;
    }
    function gravarPerfis(dados) { try { localStorage.setItem(CHAVE_PERFIS, JSON.stringify(dados)); } catch (e) { /* ignora */ } }
    // perfil escolhido na lista (começa em "Selecionar vários", sem perfil)
    let perfilEscolhido = '';
    const perfilAtivo = (dados) => dados.lista.find((p) => p.id === perfilEscolhido) || null;
    const contarGrupos = (itens) => itens.reduce((t, i) => t + i.g.length, 0);
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    let perfilAviso = '';
    let perfilTimer;
    function avisoPerfil(texto) {
      perfilAviso = texto;
      desenharPerfis();
      clearTimeout(perfilTimer);
      perfilTimer = setTimeout(() => { perfilAviso = ''; desenharPerfis(); }, 3500);
    }

    function selecaoAtual() {
      const itens = [];
      escolhidos.forEach((e) => {
        if (!e.marcados.size) return;
        itens.push({ s: e.valor, n: e.nome, g: [...e.marcados].map((v) => ({ v, n: (e.grupos.find((g) => g.valor === v) || {}).nome || v })) });
      });
      return itens;
    }

    botaoSalvarPerfil.addEventListener('click', async () => {
      if (!escolhidos.size || rodando) return;
      // sistemas escolhidos sem nenhum grupo marcado: avisa e destaca, sem desfazer nada
      const carregando = [...escolhidos.values()].filter((e) => e.estado === 'carregando');
      if (carregando.length) { sbuDialogo.avisar(`Aguarde carregar os grupos de: ${carregando.map((e) => e.nome).join(', ')}.`); return; }
      const semGrupo = [...escolhidos.values()].filter((e) => !e.marcados.size);
      if (semGrupo.length) {
        semGrupo.forEach((e) => { e.semGrupoAviso = true; e.expandido = true; });
        desenhar();
        sbuDialogo.avisar(`Você precisa selecionar os grupos dos sistemas que deseja salvar no perfil.\n\nSem grupo marcado: ${semGrupo.map((e) => e.nome).join(', ')}.\n\nMarque os grupos (os blocos estão destacados) ou clique no "×" do sistema que não quiser, e depois clique em Salvar de novo.`);
        const primeiro = blocos.querySelector('.sbu-bloco-sem-grupo');
        if (primeiro) primeiro.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      const selecao = selecaoAtual();
      if (!selecao.length) return;
      const resumo = (itens) => `${plural(itens.length, 'sistema', 'sistemas')} · ${plural(contarGrupos(itens), 'grupo', 'grupos')}`;
      const dados = lerPerfis();
      let perfil = perfilAtivo(dados);
      if (!perfil) {
        // nenhum perfil escolhido: salva num perfil novo
        const nome = (await sbuDialogo.perguntar(`Salvar esta seleção (${resumo(selecao)}) como um perfil novo.\nNome do perfil (ex.: Servidor, Magistrado):`) || '').trim();
        if (!nome) return;
        perfil = { id: novoId(), nome, itens: [] };
        dados.lista.push(perfil);
        perfilEscolhido = perfil.id;
      } else if (perfil.itens.length && !await sbuDialogo.confirmar(`Substituir o perfil "${perfil.nome}" (${resumo(perfil.itens)}) pela seleção atual (${resumo(selecao)})?`)) {
        return;
      }
      perfil.itens = selecao;
      gravarPerfis(dados);
      avisoPerfil(`✓ perfil "${perfil.nome}" salvo (${resumo(selecao)})`);
    });

    // escolher um perfil na lista já marca os sistemas e grupos dele (no lugar da seleção atual)
    async function marcarPerfil(perfil) {
      desmarcarTodos();
      if (!perfil.itens.length) {
        avisoPerfil(`o perfil "${perfil.nome}" está vazio: marque sistemas e grupos e clique em Salvar`);
        return;
      }
      const ausentes = [];
      const tarefas = [];
      perfil.itens.forEach((item) => {
        const sis = sistemas.find((x) => norm(x.valor) === norm(item.s));
        if (!sis) { ausentes.push(item.n || item.s); return; }
        const c = caixasSistema.get(sis.valor);
        if (c) c.chk.checked = true;
        tarefas.push(escolher(sis, item.g.map((g) => g.v)));
      });
      avisoPerfil(`carregando os grupos de "${perfil.nome}"…`);
      await Promise.all(tarefas);
      if (perfilEscolhido !== perfil.id) return; // trocou de perfil no meio
      desenhar();
      const faltando = [];
      perfil.itens.forEach((item) => {
        const e = [...escolhidos.values()].find((x) => norm(x.valor) === norm(item.s));
        if (e) item.g.forEach((g) => { if (!e.grupos.some((x) => x.valor === g.v)) faltando.push(`${item.n} — ${g.n}`); });
      });
      const problemas = [];
      if (ausentes.length) problemas.push(`sistema não encontrado: ${ausentes.join(', ')}`);
      if (faltando.length) problemas.push(`grupo não encontrado: ${faltando.join(', ')}`);
      avisoPerfil(problemas.length ? `⚠ ${problemas.join('; ')}` : `✓ "${perfil.nome}" marcado: confira e clique em Vincular`);
    }

    seletorPerfil.addEventListener('change', async () => {
      const v = seletorPerfil.value;
      const d = lerPerfis();
      const ativo = perfilAtivo(d);
      if (rodando) { desenharPerfis(); return; }
      if (v === '__novo') {
        const nome = (await sbuDialogo.perguntar('Nome do novo perfil (ex.: Estagiário, Terceirizado):') || '').trim();
        if (nome) {
          const id = novoId();
          d.lista.push({ id, nome, itens: [] });
          gravarPerfis(d);
          perfilEscolhido = id;
          avisoPerfil(`perfil "${nome}" criado: marque os sistemas e grupos e clique em Salvar`);
          return;
        }
      } else if (v === '__renomear' && ativo) {
        const nome = (await sbuDialogo.perguntar('Novo nome do perfil:', ativo.nome) || '').trim();
        if (nome) { ativo.nome = nome; gravarPerfis(d); }
      } else if (v === '__excluir' && ativo) {
        if (await sbuDialogo.confirmar(`Excluir o perfil "${ativo.nome}"?`)) {
          d.lista = d.lista.filter((p) => p.id !== ativo.id);
          gravarPerfis(d);
          perfilEscolhido = '';
        }
      } else if (v === '') {
        perfilEscolhido = '';
        desmarcarTodos();
        avisoPerfil('');
      } else if (!v.startsWith('__')) {
        perfilEscolhido = v;
        const perfil = perfilAtivo(d);
        if (perfil) { marcarPerfil(perfil); return; }
      }
      desenharPerfis();
    });

    function desenharPerfis() {
      const dados = lerPerfis();
      const ativo = perfilAtivo(dados);
      if (!ativo) perfilEscolhido = '';
      const selecao = selecaoAtual();
      botaoSalvarPerfil.classList.toggle('sbu-oculto', !escolhidos.size);
      botaoSalvarPerfil.title = ativo
        ? `Salvar a seleção atual no perfil "${ativo.nome}"`
        : `Salvar a seleção atual (${plural(contarGrupos(selecao), 'grupo', 'grupos')}) como um perfil novo`;

      // lista suspensa: "Selecionar vários" (neutro), os perfis e, no fim, as ações
      seletorPerfil.replaceChildren();
      seletorPerfil.append(el('option', { value: '', text: 'Selecionar vários' }));
      const grupoPerfis = el('optgroup', { label: 'Perfis' });
      dados.lista.forEach((p) => {
        const n = p.itens.length;
        const op = el('option', { value: p.id, text: `${p.nome}${n ? ` (${n})` : ' (vazio)'}` });
        op.title = n ? p.itens.map((i) => `${i.n}: ${i.g.map((g) => g.n).join(', ')}`).join('\n') : 'Perfil vazio';
        grupoPerfis.append(op);
      });
      const grupoAcoes = el('optgroup', { label: 'Ações' },
        el('option', { value: '__novo', text: '+ Novo perfil…' }),
        ativo ? el('option', { value: '__renomear', text: `✎ Renomear "${ativo.nome}"…` }) : '',
        ativo ? el('option', { value: '__excluir', text: `✕ Excluir "${ativo.nome}"…` }) : '');
      if (dados.lista.length) seletorPerfil.append(grupoPerfis);
      seletorPerfil.append(grupoAcoes);
      seletorPerfil.value = perfilEscolhido;
      seletorPerfil.classList.toggle('sbu-perfil-neutro', !ativo);
      seletorPerfil.disabled = rodando;
      seletorPerfil.title = ativo
        ? `Perfil "${ativo.nome}"` + (ativo.itens.length ? ':\n' + ativo.itens.map((i) => `• ${i.n}: ${i.g.map((g) => g.n).join(', ')}`).join('\n') : ' (vazio)')
        : 'Escolha um perfil para marcar os sistemas e grupos dele';
      barraPerfis.replaceChildren();
      if (perfilAviso) barraPerfis.append(el('span', { class: 'sbu-sis-aviso', text: perfilAviso }));
      barraPerfis.classList.toggle('sbu-oculto', !perfilAviso);
    }

    function itensMarcados() {
      const itens = [];
      escolhidos.forEach((e) => e.marcados.forEach((gv) => {
        if (jaVinculado(e.valor, gv)) return; // já tem: é pulado
        const g = e.grupos.find((x) => x.valor === gv);
        itens.push({
          sistemaValor: e.valor, sistemaNome: e.nome, grupo: gv, grupoNome: g ? g.nome : gv,
          documento: precisaDoc(e) ? String(docDoGrupo(e, gv)).trim() : lerCampo('strDocumentoOficial'),
          exige: exigeDoc(e.valor) === 'S',
        });
      }));
      return itens;
    }

    function atualizarBotao() {
      const itens = itensMarcados();
      if (multi) {
        const nUsu = multi.usuarios().length;
        const nSis = new Set(itens.map((i) => i.sistemaValor)).size;
        botao.textContent = itens.length && nUsu
          ? `Vincular ${plural(itens.length, 'grupo', 'grupos')}${nSis > 1 ? ` (${nSis} sistemas)` : ''} para ${plural(nUsu, 'usuário', 'usuários')}`
          : !nUsu ? 'Vincular (escolha os usuários)' : 'Vincular (escolha os grupos)';
        botao.title = '';
        linkDesmarcar.classList.toggle('sbu-oculto', !escolhidos.size || rodando);
        botao.disabled = rodando || !itens.length || !nUsu;
        painel.classList.toggle('sbu-ins-com-escolha', escolhidos.size > 0);
        atualizarResumo();
        return;
      }
      const nSis = new Set(itens.map((i) => i.sistemaValor)).size;
      let jaTem = 0;
      escolhidos.forEach((e) => e.marcados.forEach((gv) => { if (jaVinculado(e.valor, gv)) jaTem++; }));
      botao.textContent = itens.length
        ? `Vincular ${itens.length} grupo${itens.length > 1 ? 's' : ''}${nSis > 1 ? ` em ${nSis} sistemas` : ''}`
        : 'Vincular';
      botao.title = jaTem ? `${plural(jaTem, 'grupo marcado já está vinculado e será pulado', 'grupos marcados já estão vinculados e serão pulados')}` : '';
      linkDesmarcar.classList.toggle('sbu-oculto', !escolhidos.size || rodando);
      botao.disabled = rodando || !itens.length;
      painel.classList.toggle('sbu-ins-com-escolha', escolhidos.size > 0);
      atualizarResumo();
    }

    // ---------- envio (vários usuários) ----------
    async function inserirVarios() {
      const itens = itensMarcados();
      const usuarios = multi.usuarios();
      const L = criarLog(log);
      const inicio = lerCampo('dtaInicioGrupo');
      const expiracao = lerCampo('dtaExpiracaoGrupo');
      const ativo = ativoDoForm();
      if (!itens.length || !usuarios.length) return;
      if (!dataValida(inicio) || !dataValida(expiracao)) { L.resumo('Confira as datas de início e expiração.', 'erro'); return; }
      const semDoc = itens.filter((i) => i.exige && !i.documento);
      if (semDoc.length) { L.resumo(`Preencha o Documento de: ${semDoc.map((i) => `${i.sistemaNome} — ${i.grupoNome}`).join('; ')}.`, 'erro'); return; }

      const corta = (lista, n) => (lista.length > n ? [...lista.slice(0, n), `… e mais ${lista.length - n}`] : lista);
      const listaG = corta(itens.map((i) => `• ${i.sistemaNome} — ${i.grupoNome}${i.documento ? `  (Documento: ${i.documento})` : ''}`), 15).join('\n');
      const listaU = corta(usuarios.map((u) => `• ${u.nome} (CPF ${u.cpf})`), 15).join('\n');
      if (!await sbuDialogo.confirmar(`Vincular ${plural(usuarios.length, 'usuário', 'usuários')} a ${plural(itens.length, 'grupo', 'grupos')} (${usuarios.length * itens.length} vínculos)?\n\nInício ${inicio} · Expira ${expiracao} · Ativo: ${ativo === 'S' ? 'Sim' : 'Não'}\n\nGRUPOS:\n${listaG}\n\nUSUÁRIOS:\n${listaU}`)) return;

      rodando = true;
      if (multi.aoInicio) multi.aoInicio();
      desenhar();
      const relatorio = { inicio, expiracao, ativo, geradoEm: new Date(), itens: itens.map((i) => ({ ...i })), usuarios: [] };
      let ok = 0; let ja = 0; let falha = 0; let renovados = 0;

      for (const u of usuarios) {
        const reg = { ...u, resultados: [] };
        relatorio.usuarios.push(reg);
        const linhas = itens.map((it) => L.linha(`${u.nome} — ${it.sistemaNome} — ${it.grupoNome}`));
        let docU; let formU;
        try {
          docU = await baixar(`ComponenteGrupoAction.preInserir.mtw?strUsuarioId=${encodeURIComponent(u.cpf)}`);
          formU = docU.querySelector('form[action*="ComponenteGrupoAction.posInserir"]');
          if (!formU) throw new Error('a tela de vínculos não abriu (sessão expirada?)');
        } catch (e) {
          itens.forEach((it, i) => {
            falha++;
            linhas[i].estado('✗ erro', 'erro'); linhas[i].obs(e.message || String(e));
            reg.resultados.push({ ...it, status: 'erro', detalhe: e.message || String(e) });
          });
          continue;
        }
        let docAtual = docU;
        for (let i = 0; i < itens.length; i++) {
          const it = itens[i]; const linha = linhas[i];
          try {
            const existente = acharVinculo(docAtual, it.grupo, it.sistemaValor);
            if (existente) {
              // Já tem o grupo. Se está vencido ou vence em até 90 dias (e a data
              // escolhida é mais longa), renova a expiração; senão, pula.
              const dExist = paraData(existente.expiracao);
              const dNova = paraData(expiracao);
              const dias = dExist ? Math.round((dExist - hojeZero()) / 86400000) : null;
              const precisa = dExist && dNova && dias <= DIAS_AVISO && dNova > dExist;
              if (!precisa) {
                ja++;
                linha.estado(`já tinha — pulado${existente.expiracao ? ` (expira ${existente.expiracao})` : ''}`, 'aviso');
                reg.resultados.push({ ...it, status: 'ja', detalhe: `já estava vinculado${existente.expiracao ? `, expira ${existente.expiracao}` : ''}` });
                continue;
              }
              const r = await alterarExpiracao(existente, expiracao, { matricula: /^\d+$/.test(u.matricula || '') ? u.matricula : '', aoEstado: (t) => linha.estado(`já tinha (${dias < 0 ? 'vencido' : 'vencendo'}) — ${t}`, 'andamento') });
              if (r.ok) {
                renovados++;
                linha.estado(`✓ renovado: ${r.anterior || existente.expiracao} → ${expiracao}`, 'ok');
                if (r.docPreenchido) linha.obs(`O Documento estava vazio; foi enviado "${r.docSugerido}".`);
                reg.resultados.push({ ...it, status: 'renovado', detalhe: `já tinha (${dias < 0 ? 'vencido' : 'vencendo'}); expiração ${r.anterior || existente.expiracao} → ${expiracao}` });
              } else {
                falha++;
                const msg = mensagensDoSistema(r.resp);
                linha.estado('✗ renovação não confirmada', 'erro');
                linha.obs(`A tabela não mostra a data nova${r.achado ? ` (continua ${r.achado.expiracao})` : ''}.${msg ? ' Sistema disse: ' + msg : ''}`);
                reg.resultados.push({ ...it, status: 'erro', detalhe: `renovação não confirmada${msg ? ' — ' + msg : ''}` });
              }
              continue;
            }
            const pares = serializar(formU);
            definir(pares, 'strUsuarioId', u.cpf);
            definir(pares, 'strNome', u.nome, 'strUsuarioId');
            if (u.matricula && /^\d+$/.test(u.matricula)) definir(pares, 'intMatriculaId', u.matricula);
            definir(pares, 'strSistemaId', it.sistemaValor);
            definir(pares, 'intGrupoUsuarioId', it.grupo, 'idSistema');
            definir(pares, 'dtaInicioGrupo', inicio);
            definir(pares, 'dtaExpiracaoGrupo', expiracao);
            definir(pares, 'indUsuarioAtivoGrupo', ativo, 'dtaExpiracaoGrupo');
            definir(pares, 'strDocumentoOficial', it.documento, 'indUsuarioAtivoGrupo');
            linha.estado('salvando…', 'andamento');
            const resp = await enviar(formU.getAttribute('action') || 'ComponenteGrupoAction.posInserir.mtw', pares);
            let achado = acharVinculo(resp, it.grupo, it.sistemaValor);
            if (achado) docAtual = resp;
            else {
              const conferir = await baixar(`ComponenteGrupoAction.preInserir.mtw?strUsuarioId=${encodeURIComponent(u.cpf)}`);
              achado = acharVinculo(conferir, it.grupo, it.sistemaValor);
              if (achado) docAtual = conferir;
            }
            if (achado) {
              ok++;
              linha.estado(`✓ vinculado (expira ${achado.expiracao || expiracao})`, 'ok');
              reg.resultados.push({ ...it, status: 'ok', detalhe: `expira ${achado.expiracao || expiracao}` });
            } else {
              falha++;
              const msg = mensagensDoSistema(resp);
              linha.estado('✗ não confirmado', 'erro');
              linha.obs(`O vínculo não apareceu na tabela.${msg ? ' Sistema disse: ' + msg : ''}`);
              reg.resultados.push({ ...it, status: 'erro', detalhe: `não confirmado${msg ? ' — ' + msg : ''}` });
            }
          } catch (e) {
            falha++;
            linha.estado('✗ erro', 'erro');
            linha.obs(e.message || String(e));
            reg.resultados.push({ ...it, status: 'erro', detalhe: e.message || String(e) });
          }
        }
      }

      rodando = false;
      relatorio.totais = { ok, ja, falha, renovados };
      desenhar();
      L.resumo(`Concluído: ${ok} vínculo(s) criado(s)${renovados ? `, ${renovados} renovado(s)` : ''}${ja ? `, ${ja} já existia(m) em dia` : ''}${falha ? `, ${falha} com problema` : ''}.`, falha ? 'erro' : 'ok');
      if (multi.aoTerminar) multi.aoTerminar(relatorio, L);
    }

    // ---------- envio ----------
    async function inserir() {
      if (multi) { inserirVarios(); return; }
      const itens = itensMarcados();
      const L = criarLog(log);
      const cpf = lerCampo('strUsuarioId');
      const inicio = lerCampo('dtaInicioGrupo');
      const expiracao = lerCampo('dtaExpiracaoGrupo');
      const ativo = ativoDoForm();

      if (!itens.length) return;
      if (!/^\d{11}$/.test(cpf)) { L.resumo('O CPF do usuário no formulário está vazio ou inválido.', 'erro'); return; }
      if (!lerCampo('strNome')) { L.resumo('O nome do usuário ainda não carregou no formulário. Aguarde um instante e tente de novo.', 'erro'); return; }
      if (!dataValida(inicio) || !dataValida(expiracao)) { L.resumo('Confira as datas de início e expiração no formulário (dd/mm/aaaa).', 'erro'); return; }
      const semDoc = itens.filter((i) => i.exige && !i.documento);
      if (semDoc.length) { L.resumo(`Preencha o Documento de: ${semDoc.map((i) => `${i.sistemaNome} — ${i.grupoNome}`).join('; ')}.`, 'erro'); return; }

      const lista = itens.map((i) => `• ${i.sistemaNome} — ${i.grupoNome}${i.documento ? `  (Documento: ${i.documento})` : ''}`).join('\n');
      if (!await sbuDialogo.confirmar(`Vincular ${lerCampo('strNome')} (CPF ${cpf}) a ${itens.length} grupo(s)?\n\nInício ${inicio} · Expira ${expiracao} · Ativo: ${ativo === 'S' ? 'Sim' : 'Não'}\n\n${lista}`)) return;

      rodando = true;
      desenhar();
      let ok = 0; let falha = 0;
      let docAtual = docReferencia;

      for (const it of itens) {
        const linha = L.linha(`${it.sistemaNome} — ${it.grupoNome}`);
        const escolhido = escolhidos.get(it.sistemaValor);
        try {
          if (acharVinculo(docAtual, it.grupo, it.sistemaValor)) {
            linha.estado('já estava vinculado — pulado', 'aviso');
            if (escolhido) escolhido.marcados.delete(it.grupo);
            continue;
          }
          const pares = serializar(form);
          definir(pares, 'strSistemaId', it.sistemaValor);
          definir(pares, 'intGrupoUsuarioId', it.grupo, 'idSistema');
          definir(pares, 'dtaInicioGrupo', inicio);
          definir(pares, 'dtaExpiracaoGrupo', expiracao);
          definir(pares, 'indUsuarioAtivoGrupo', ativo, 'dtaExpiracaoGrupo');
          definir(pares, 'strDocumentoOficial', it.documento, 'indUsuarioAtivoGrupo');

          linha.estado('salvando…', 'andamento');
          const resp = await enviar(form.getAttribute('action') || 'ComponenteGrupoAction.posInserir.mtw', pares);
          let achado = acharVinculo(resp, it.grupo, it.sistemaValor);
          if (achado) docAtual = resp;
          else {
            const conferir = await baixar(`ComponenteGrupoAction.preInserir.mtw?strUsuarioId=${encodeURIComponent(cpf)}`);
            achado = acharVinculo(conferir, it.grupo, it.sistemaValor);
            if (achado) docAtual = conferir;
          }
          if (achado) {
            ok++;
            if (escolhido) escolhido.marcados.delete(it.grupo);
            linha.estado(`✓ vinculado (expira ${achado.expiracao || expiracao})`, 'ok');
          } else {
            falha++;
            linha.estado('✗ não confirmado', 'erro');
            const msg = mensagensDoSistema(resp);
            if (/document/i.test(msg) && !it.documento) {
              marcarExige(it.sistemaValor, 'S');
              linha.obs('Este sistema exige Documento: o campo apareceu no bloco dele; preencha e tente de novo.');
            }
            linha.obs(`O vínculo não apareceu na tabela.${msg ? ' Sistema disse: ' + msg : ''}`);
          }
        } catch (e) {
          falha++;
          linha.estado('✗ erro', 'erro');
          linha.obs(e.message || String(e));
        }
      }

      rodando = false;
      docReferencia = docAtual;
      desenhar();
      L.resumo(`Concluído: ${ok} vínculo(s) criado(s)${falha ? `, ${falha} com problema (continuam marcados)` : ''}.`, falha ? 'erro' : 'ok');
      L.acao('Recarregar a página', () => location.reload());
    }

    desenhar();
    return { atualizar: () => desenhar() };
  }

  // ======================= C) TABELA COMPACTA DE VÍNCULOS =======================
  // Substitui a visualização da tabela "Sistemas e Grupos" por uma versão compacta:
  // sistema e grupo na mesma linha, expiração com etiqueta de situação, objetos
  // recolhidos, filtros e ordenação. A tabela original fica escondida (e acessível).

  const CHAVE_VENCIDOS_PRIMEIRO = 'sbuVencidosPrimeiro';
  const DIAS_AVISO = 90; // "vence em breve" = até 90 dias

  function montarTabelaCompacta(tabelaOriginal) {
    const ths = [...tabelaOriginal.querySelectorAll('thead th')];
    const coluna = (re, padrao) => { const i = ths.findIndex((th) => re.test(th.textContent)); return i >= 0 ? i : padrao; };
    const iS = coluna(/^\s*sistema/i, 0);
    const iG = coluna(/^\s*grupo/i, 1);
    const iD = coluna(/cadastro|expira/i, 2);
    const iO = coluna(/^\s*objeto/i, 3);
    const iA = ths.length - 1;

    const texto = (td) => (td ? td.textContent.replace(/\s+/g, ' ').trim() : '');
    const vazio = (t) => t === '' || t === '-';
    const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    // ---------- leitura da tabela original ----------
    const vinculos = [];
    let sistemaAtual = '';
    let atual = null;
    for (const tr of tabelaOriginal.querySelectorAll('tr')) {
      const tds = tr.querySelectorAll(':scope > td');
      if (tds.length <= iO) continue;
      const s = texto(tds[iS]);
      const g = texto(tds[iG]);
      const o = texto(tds[iO]);
      if (s) sistemaAtual = s;
      if (g) {
        const a = tr.querySelector('a[href*="ComponenteGrupoAction.preAlterar"]');
        const u = a ? new URL(a.getAttribute('href'), location.href) : null;
        // parâmetros da lixeira: deletarRegistroGrupo('sistema','grupo','cpf')
        const lix = tr.querySelector('a[onclick*="deletarRegistroGrupo"]');
        const mDel = lix && /deletarRegistroGrupo\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'/.exec(lix.getAttribute('onclick'));
        const sub = tds[iD].querySelector('.subtexto');
        const primeiro = tds[iD].firstChild && tds[iD].firstChild.nodeType === 3 ? tds[iD].firstChild.textContent.trim() : '';
        atual = {
          indice: vinculos.length,
          sistemaNome: sistemaAtual,
          grupoNome: g,
          cadastro: primeiro,
          expiracao: sub ? sub.textContent.trim() : '',
          objetos: vazio(o) ? [] : [o],
          acoes: tds[iA] || null,
          cpf: u ? u.searchParams.get('strUsuarioId') || '' : '',
          grupo: u ? u.searchParams.get('intGrupoUsuarioId') || '' : '',
          sistema: u ? u.searchParams.get('strSistemaId') || '' : '',
          urlEditar: u ? u.href : '',
          excluir: mDel ? { sistema: mDel[1], grupo: mDel[2], cpf: mDel[3] } : null,
        };
        vinculos.push(atual);
      } else if (!s && !vazio(o) && atual) {
        atual.objetos.push(o);
      }
    }
    if (!vinculos.length) return { vinculos, inserirPainel() {}, visivel: () => false, atualizar() {} };

    // ---------- situação da expiração ----------
    function situacao(v) {
      const d = paraData(v.expiracao);
      if (!d) return { cod: 'sem', rank: 3, rotulo: 'sem data' };
      hoje = hojeZero();
      // conta em dias de calendário (sem horas), então quem vence hoje dá 0 = "vence hoje"
      const dias = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86400000);
      if (dias < 0) return { cod: 'vencido', rank: 0, rotulo: 'vencido' };
      if (dias <= DIAS_AVISO) return { cod: 'avencer', rank: 1, rotulo: dias === 0 ? 'vence hoje' : `vence em ${dias} dia${dias > 1 ? 's' : ''}` };
      return { cod: 'ativo', rank: 2, rotulo: 'ativo' };
    }

    function formatarObjeto(t) {
      const m = /^(.*?)\s+-\s+(.*)$/.exec(t);
      if (!m) return { nome: t, perms: '' };
      const perms = m[2].split(';').map((p) => p.trim()).filter(Boolean).map((p) => p[0].toUpperCase()).join(' ');
      return { nome: m[1].trim(), perms };
    }

    function cliqueNaLinha(tr, chk) {
      tr.classList.add('sbu-linha-clicavel');
      tr.addEventListener('click', (e) => {
        if (e.target === chk || e.target.closest('a, button, input, label, select')) return;
        if (String(window.getSelection && window.getSelection()).trim()) return; // estava selecionando texto
        chk.checked = !chk.checked;
        chk.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    // ---------- montagem da tabela nova ----------
    const corpo = el('tbody');
    const chkTodos = el('input', { type: 'checkbox', class: 'sbu-chk', title: 'Marcar todos os vínculos visíveis' });
    chkTodos.addEventListener('change', () => {
      vinculos.forEach((v) => { if (v.chk && v.visivel) v.chk.checked = chkTodos.checked; });
      sincronizarSistemas();
      if (api.aoRenderizar) api.aoRenderizar();
    });
    let todosAbertos = false;
    const linkAbrirTodos = el('a', { href: '#', class: 'sbu-link sbu-tab-th-link', text: 'abrir todos',
      onclick: (e) => { e.preventDefault(); todosAbertos = !todosAbertos; vinculos.forEach((v) => { v.aberto = todosAbertos && v.objetos.length > 0; }); linkAbrirTodos.textContent = todosAbertos ? 'fechar todos' : 'abrir todos'; renderizar(); } });

    const tabelaNova = el('table', { class: 'sbu-tab' },
      el('thead', {}, el('tr', {},
        el('th', { class: 'sbu-tab-chk' }, chkTodos),
        el('th', { text: 'Sistema / grupo' }),
        el('th', { text: 'Expira em' }),
        el('th', {}, 'Objetos ', linkAbrirTodos))),
      corpo);

    vinculos.forEach((v) => {
      v.chk = v.urlEditar ? el('input', { type: 'checkbox', class: 'sbu-chk', title: 'Selecionar (para mudar a expiração ou remover)' }) : null;
      if (v.chk) v.chk.addEventListener('change', sincronizarSistemas);
      v.tdExp = el('td', { class: 'sbu-tab-exp' });
      v.aberto = false;

      const tdObj = el('td', { class: 'sbu-tab-obj' });
      if (v.objetos.length) {
        v.botaoObj = el('a', { href: '#', class: 'sbu-link', onclick: (e) => { e.preventDefault(); v.aberto = !v.aberto; renderizar(); } });
        tdObj.append(v.botaoObj);
      } else {
        tdObj.append(el('span', { class: 'sbu-tab-nada', text: '—' }));
      }

      v.tr = el('tr', { class: 'sbu-tab-linha' },
        el('td', { class: 'sbu-tab-chk' }, v.chk || ''),
        el('td', { class: 'sbu-tab-grupo' }, el('span', { class: 'sbu-tab-ramo', text: '└' }), v.grupoNome),
        v.tdExp, tdObj);
      // clicar em qualquer lugar da linha marca/desmarca o grupo
      if (v.chk) cliqueNaLinha(v.tr, v.chk);

      v.trObjetos = el('tr', { class: 'sbu-tab-objs' },
        el('td'),
        el('td'), el('td'),
        // os objetos ficam na coluna "Objetos", um embaixo do outro (nome | permissões)
        el('td', { class: 'sbu-tab-objs-cel' }, el('div', { class: 'sbu-tab-objs-lista' }, v.objetos.map((o) => {
          const f = formatarObjeto(o);
          return [el('span', { class: 'sbu-tab-objnome', title: o, text: f.nome }), el('span', { class: 'sbu-tab-perm', title: o, text: f.perms })];
        }).flat())));
    });

    // ---------- linhas de título de cada sistema ----------
    const sistemas = new Map();
    vinculos.forEach((v) => {
      if (!sistemas.has(v.sistemaNome)) {
        const s = { nome: v.sistemaNome, vinculos: [], resumo: el('span', { class: 'sbu-tab-sis-resumo' }) };
        sistemas.set(v.sistemaNome, s);
      }
      sistemas.get(v.sistemaNome).vinculos.push(v);
    });
    sistemas.forEach((s) => {
      if (s.vinculos.some((v) => v.chk)) {
        s.chk = el('input', { type: 'checkbox', class: 'sbu-chk', title: `Selecionar todos os grupos de ${s.nome}` });
        s.chk.addEventListener('change', () => {
          s.vinculos.forEach((v) => { if (v.chk && v.visivel) v.chk.checked = s.chk.checked; });
          sincronizarSistemas();
          if (api.aoRenderizar) api.aoRenderizar();
        });
      }
      s.tr = el('tr', { class: 'sbu-tab-sistema' },
        el('td', { class: 'sbu-tab-chk' }, s.chk || ''),
        el('td', { colspan: '3' }, el('span', { class: 'sbu-tab-sis-nome', text: s.nome }), s.resumo));
      if (s.chk) cliqueNaLinha(s.tr, s.chk);
    });

    function sincronizarSistemas() {
      const visiveis = vinculos.filter((v) => v.chk && v.visivel);
      const nMarc = visiveis.filter((v) => v.chk.checked).length;
      chkTodos.checked = visiveis.length > 0 && nMarc === visiveis.length;
      chkTodos.indeterminate = nMarc > 0 && nMarc < visiveis.length;
      chkTodos.disabled = !visiveis.length;
      sistemas.forEach((s) => {
        if (!s.chk) return;
        const vis = s.vinculos.filter((v) => v.chk && v.visivel);
        const marcados = vis.filter((v) => v.chk.checked).length;
        s.chk.checked = vis.length > 0 && marcados === vis.length;
        s.chk.indeterminate = marcados > 0 && marcados < vis.length;
      });
    }

    // ---------- barra de filtros ----------
    let filtroTermos = [];
    let filtroSituacao = 'todos';
    let vencidosPrimeiro = (() => { try { return localStorage.getItem(CHAVE_VENCIDOS_PRIMEIRO) === 'sim'; } catch (e) { return false; } })();

    const busca = el('input', { type: 'text', class: 'sbu-tab-busca', placeholder: 'Filtrar sistema ou grupo (vírgula: vários)',
      title: 'Separe por vírgula para procurar vários: salus, tutor. Quando só um sistema (ou grupo) combina, ele é marcado sozinho.' });
    busca.addEventListener('input', () => { filtroTermos = termosDe(busca.value); renderizar(); });
    autoSelecao(busca, (termo, completo, feitos) => {
      const marcar = (lista) => {
        lista.forEach((v) => { if (v.chk) v.chk.checked = true; });
        sincronizarSistemas();
        if (api.aoRenderizar) api.aoRenderizar();
      };
      const sisCand = [...sistemas.values()].filter((x) => x.chk).map((x) => ({ chave: `s:${x.nome}`, nome: x.nome, x }));
      const algumSistema = sisCand.some((c) => simples(c.nome).includes(termo));
      if (algumSistema) {
        const achado = unicoPara(termo, completo, sisCand);
        if (!achado || feitos.has(achado.chave)) return;
        feitos.add(achado.chave);
        marcar(achado.x.vinculos);
        return;
      }
      const grpCand = vinculos.filter((v) => v.chk).map((v) => ({ chave: `g:${v.indice}`, nome: v.grupoNome, v }));
      const achado = unicoPara(termo, completo, grpCand);
      if (!achado || feitos.has(achado.chave)) return;
      feitos.add(achado.chave);
      marcar([achado.v]);
    });

    const chips = {};
    const chip = (cod, rotulo) => {
      chips[cod] = el('button', { type: 'button', class: 'sbu-chip', 'data-rotulo': rotulo,
        onclick: () => { filtroSituacao = cod; renderizar(); } });
      return chips[cod];
    };

    const chkOrdem = el('input', { type: 'checkbox' });
    chkOrdem.checked = vencidosPrimeiro;
    chkOrdem.addEventListener('change', () => {
      vencidosPrimeiro = chkOrdem.checked;
      try { localStorage.setItem(CHAVE_VENCIDOS_PRIMEIRO, vencidosPrimeiro ? 'sim' : 'nao'); } catch (e) { /* ignora */ }
      renderizar();
    });

    const areaNova = el('div', { class: 'sbu-tab-area' });
    const slotPainel = el('div');
    const linkOriginal = el('a', { href: '#', class: 'sbu-link sbu-tab-original', text: 'mostrar tabela original',
      onclick: (e) => {
        e.preventDefault();
        const mostrando = !tabelaOriginal.classList.contains('sbu-oculto');
        tabelaOriginal.classList.toggle('sbu-oculto', mostrando);
        areaNova.classList.toggle('sbu-oculto', !mostrando);
        linkOriginal.textContent = mostrando ? 'mostrar tabela original' : 'voltar para a tabela compacta';
      } });

    const barra = el('div', { class: 'sbu-tab-barra' },
      comLimpar(busca), chip('todos', 'Todos'), chip('vencidos', 'Vencidos'), chip('avencer', `Vencem em ${DIAS_AVISO} dias`),
      el('label', { class: 'sbu-tab-ordem' }, chkOrdem, ' Vencidos primeiro'));

    areaNova.append(barra, slotPainel, tabelaNova);
    const container = el('div', { class: 'sbu-vinc' }, el('div', { class: 'sbu-tab-topo' }, linkOriginal), areaNova);
    tabelaOriginal.parentNode.insertBefore(container, tabelaOriginal);
    tabelaOriginal.classList.add('sbu-oculto');

    // ---------- desenho ----------
    function desenharExpiracao(v) {
      const sit = situacao(v);
      v.situacao = sit;
      v.tdExp.replaceChildren(
        el('span', { class: 'sbu-tab-data', text: v.expiracao || '—' }), ' ',
        el('span', { class: `sbu-bd sbu-bd-${sit.cod}`, text: sit.rotulo }),
        v.cadastro ? el('div', { class: 'sbu-tab-cad', text: `cadastro ${v.cadastro}` }) : '');
    }

    function passaFiltro(v) {
      if (v.removido) return false;
      if (filtroSituacao === 'vencidos' && v.situacao.cod !== 'vencido') return false;
      if (filtroSituacao === 'avencer' && v.situacao.cod !== 'avencer') return false;
      if (filtroTermos.length && !casaAlgum(`${v.sistemaNome} ${v.grupoNome}`, filtroTermos)) return false;
      return true;
    }

    function renderizar() {
      vinculos.forEach(desenharExpiracao);

      const presentes = vinculos.filter((v) => !v.removido);
      const contagem = { todos: presentes.length, vencidos: 0, avencer: 0 };
      presentes.forEach((v) => {
        if (v.situacao.cod === 'vencido') contagem.vencidos++;
        if (v.situacao.cod === 'avencer') contagem.avencer++;
      });
      Object.entries(chips).forEach(([cod, b]) => {
        b.textContent = `${b.dataset.rotulo} ${contagem[cod]}`;
        b.classList.toggle('ativo', cod === filtroSituacao);
        b.classList.toggle('sbu-chip-alerta', cod === 'vencidos' && contagem.vencidos > 0 && cod !== filtroSituacao);
      });

      let lista = vinculos.filter(passaFiltro);
      if (vencidosPrimeiro) lista = [...lista].sort((a, b) => (a.situacao.rank - b.situacao.rank) || (a.indice - b.indice));

      // a seleção é mantida mesmo quando o filtro esconde a linha (dá para juntar
      // vínculos de buscas diferentes); a barra avisa quantos estão fora do filtro
      vinculos.forEach((v) => { v.visivel = lista.includes(v); });

      // agrupa por sistema, mantendo a ordem (com "vencidos primeiro", o sistema
      // com o grupo mais urgente sobe junto com todos os seus grupos visíveis)
      const blocos = new Map();
      lista.forEach((v) => {
        if (!blocos.has(v.sistemaNome)) blocos.set(v.sistemaNome, []);
        blocos.get(v.sistemaNome).push(v);
      });

      corpo.replaceChildren();
      blocos.forEach((grupos, nome) => {
        const s = sistemas.get(nome);
        const venc = grupos.filter((v) => v.situacao.cod === 'vencido').length;
        const aVencer = grupos.filter((v) => v.situacao.cod === 'avencer').length;
        s.resumo.replaceChildren(`${grupos.length} grupo${grupos.length > 1 ? 's' : ''}`,
          venc ? el('span', { class: 'sbu-tab-resumo-venc', text: ` · ${venc} vencido${venc > 1 ? 's' : ''}` }) : '',
          aVencer ? el('span', { class: 'sbu-tab-resumo-aviso', text: ` · ${aVencer} a vencer` }) : '');
        corpo.append(s.tr);
        grupos.forEach((v) => {
          if (v.botaoObj) v.botaoObj.textContent = `${v.objetos.length} ${v.aberto ? '▴' : '▾'}`;
          v.tr.classList.toggle('sbu-tab-aberto', !!v.aberto);
          corpo.append(v.tr);
          if (v.aberto) corpo.append(v.trObjetos);
        });
      });
      if (!lista.length) {
        corpo.append(el('tr', {}, el('td', { colspan: '4', class: 'sbu-tab-vazio', text: 'Nenhum vínculo com esse filtro.' })));
      }
      sincronizarSistemas();
      if (api.aoRenderizar) api.aoRenderizar();
    }

    const api = {
      vinculos,
      inserirPainel(painel) { slotPainel.append(painel); },
      visivel: (v) => !!v.visivel,
      atualizar: () => renderizar(),
      sincronizar: () => sincronizarSistemas(),
      aoRenderizar: null,
    };
    renderizar();
    // virou o dia com a aba aberta: refaz as etiquetas (vence hoje / vencido)
    let diaDesenhado = hojeZero().getTime();
    const conferirDia = () => {
      const agora = hojeZero().getTime();
      if (agora !== diaDesenhado) { diaDesenhado = agora; renderizar(); }
    };
    setInterval(conferirDia, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirDia(); });
    return api;
  }

  // para o "Atribuir a vários" (varios.js)
  globalThis.__sbuVinculos = { montarInsercaoEmLote, el, comLimpar, isoDe, isoParaBr, somarAnos, ANOS_PADRAO };

  // ======================= início =======================

  const tabelaOriginal = [...document.querySelectorAll('table')].find((t) => {
    const h = t.querySelector('thead');
    return h && /sistema/i.test(h.textContent) && /grupo/i.test(h.textContent) && /objeto/i.test(h.textContent);
  });
  if (tabelaOriginal) {
    const visao = montarTabelaCompacta(tabelaOriginal);
    const editaveis = visao.vinculos.filter((v) => v.urlEditar);
    if (editaveis.length) montarExpiracaoEmLote(editaveis, visao);
  }

  const formInserir = document.querySelector('form[action*="ComponenteGrupoAction.posInserir"]');
  if (formInserir) montarInsercaoEmLote(formInserir);
})();

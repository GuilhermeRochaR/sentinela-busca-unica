/*
 * Sentinela - Busca Única: atalhos
 *  - Na coluna Ações, troca o menu "mais" (que só tem "Vincular usuário a grupo")
 *    por um botão "+" que vai direto para essa tela.
 *  - No menu superior, adiciona "USUÁRIOS" antes de "CADASTROS", levando direto à
 *    Consulta de Usuários.
 */
(() => {
  'use strict';

  // ---------- "+" no lugar do "mais" ----------
  // O "+" é uma CÓPIA do ícone do lápis da mesma linha (mesmo <li>, mesmas classes),
  // só com o desenho e o link trocados: assim herda exatamente o tamanho, as margens e
  // o separador dos outros ícones, seja qual for o estilo do Sentinela.
  const NS = 'http://www.w3.org/2000/svg';
  function desenhoMais() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'sbu-mais-svg');
    const circulo = document.createElementNS(NS, 'circle');
    circulo.setAttribute('cx', '8'); circulo.setAttribute('cy', '8'); circulo.setAttribute('r', '7.5');
    circulo.setAttribute('fill', 'currentColor');
    const cruz = document.createElementNS(NS, 'path');
    cruz.setAttribute('d', 'M8 4.2v7.6M4.2 8h7.6');
    cruz.setAttribute('stroke', '#ffffff'); cruz.setAttribute('stroke-width', '2'); cruz.setAttribute('stroke-linecap', 'round');
    svg.append(circulo, cruz);
    return svg;
  }

  // Deixa o desenho com o mesmo tamanho/posição da imagem do ícone de referência
  function igualarAoIcone(svg, img) {
    if (!img) { svg.style.width = '16px'; svg.style.height = '16px'; return; }
    const r = img.getBoundingClientRect();
    const cs = getComputedStyle(img);
    const w = r.width || img.width || 16;
    const h = r.height || img.height || 16;
    svg.style.width = `${w}px`;
    svg.style.height = `${h}px`;
    ['display', 'verticalAlign', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'position', 'top', 'left', 'float']
      .forEach((p) => { svg.style[p] = cs[p]; });
  }

  function trocarMais() {
    document.querySelectorAll('a[data-showmenu]').forEach((gatilho) => {
      const menu = document.getElementById(gatilho.dataset.showmenu);
      if (!menu) return;
      const links = [...menu.querySelectorAll('a[href]')].filter((a) => a.getAttribute('href') !== '#');
      if (links.length !== 1) return; // só troca quando o menu tem uma única opção
      const destino = links[0];
      const titulo = destino.textContent.trim() || 'Vincular usuário a grupo';
      const liMais = gatilho.closest('li');
      if (!liMais || liMais.classList.contains('sbu-oculto')) return; // já trocado

      // ícone de referência: o lápis (ou, na falta dele, o último ícone com imagem)
      const irmaos = [...liMais.parentNode.children].filter((x) => x !== liMais && x.querySelector('a img'));
      const modelo = irmaos.find((x) => /editar/i.test(x.innerHTML)) || irmaos[irmaos.length - 1];

      let novoLi; let link; let img = null;
      if (modelo) {
        novoLi = modelo.cloneNode(true);
        link = novoLi.querySelector('a');
        img = modelo.querySelector('img');
        [...link.attributes].forEach((at) => { if (!['href', 'class', 'style'].includes(at.name)) link.removeAttribute(at.name); });
        link.replaceChildren();
      } else {
        novoLi = document.createElement('li');
        novoLi.className = 'imagem';
        link = document.createElement('a');
        novoLi.appendChild(link);
      }
      novoLi.classList.add('sbu-mais-li');
      link.classList.add('sbu-mais');
      link.href = destino.getAttribute('href');
      link.title = titulo;
      link.setAttribute('aria-label', titulo);
      const svg = desenhoMais();
      link.appendChild(svg);

      // entra DEPOIS do "mais" escondido, para ser o último ícone (sem separador sobrando)
      liMais.classList.add('sbu-oculto');
      liMais.after(novoLi);
      igualarAoIcone(svg, img);
      if (img && !img.complete) img.addEventListener('load', () => igualarAoIcone(svg, img), { once: true });
    });
  }
  trocarMais();

  // ---------- "USUÁRIOS" no menu superior ----------
  const cadastros = document.querySelector('#menu li.cadastros');
  if (cadastros && !document.querySelector('#menu li.sbu-menu-usuarios')) {
    const li = document.createElement('li');
    li.className = 'sbu-menu-usuarios';
    const a = document.createElement('a');
    a.href = '/sentinela/UsuarioAction.preConsultar.mtw';
    a.textContent = 'usuários';
    a.title = 'Consulta de Usuários';
    li.appendChild(a);
    cadastros.parentNode.insertBefore(li, cadastros);

    if (/UsuarioAction\.(preConsultar|posConsultar)\.mtw/.test(location.pathname)) {
      cadastros.classList.remove('ativo');
      li.classList.add('ativo');
    }

    // O menu do Sentinela, no hover, transforma o item numa "aba" branca maior (feita para
    // emendar com o painel suspenso). Como USUÁRIOS não tem painel, fixamos o formato que
    // ele tem parado e, no hover, só o fundo do próprio botão fica branco.
    const PROPS = ['background-color', 'background-image', 'color',
      'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
      'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
      'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
      'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
      'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
      'height', 'line-height', 'box-shadow', 'top', 'position'];
    const fixar = (elemento) => {
      const cs = getComputedStyle(elemento);
      const valores = {};
      PROPS.forEach((prop) => { valores[prop] = cs.getPropertyValue(prop); });
      PROPS.forEach((prop) => elemento.style.setProperty(prop, valores[prop], 'important'));
      return valores;
    };
    const normalLi = fixar(li);
    const normalA = fixar(a);

    const raio = normalA['border-top-left-radius'] !== '0px' ? normalA['border-top-left-radius'] : '4px';
    li.addEventListener('mouseenter', () => {
      a.style.setProperty('background-color', '#ffffff', 'important');
      a.style.setProperty('background-image', 'none', 'important');
      a.style.setProperty('color', '#1b4a50', 'important');
      a.style.setProperty('border-top-left-radius', raio, 'important');
      a.style.setProperty('border-top-right-radius', raio, 'important');
      a.style.setProperty('border-bottom-left-radius', raio, 'important');
      a.style.setProperty('border-bottom-right-radius', raio, 'important');
    });
    li.addEventListener('mouseleave', () => {
      ['background-color', 'background-image', 'color', 'border-top-left-radius', 'border-top-right-radius',
        'border-bottom-left-radius', 'border-bottom-right-radius']
        .forEach((prop) => a.style.setProperty(prop, normalA[prop], 'important'));
    });
    void normalLi;
  }
  // ---------- botão de copiar ao lado dos campos ----------
  const CAMPOS_COPIAVEIS = [
    'intMatricula', 'intMatriculaId', 'strUsuarioId', 'strNome', 'strUsuario', 'strLogin',
    'strEmailUsuarioAltera', 'strCargo', 'strLotacaoSentinela', 'strLotacaoMentorh',
  ];
  const naConsulta = (input) => !!input.closest('form[action*="posConsultar"]');

  function iconeCopiar() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const tras = document.createElementNS(NS, 'rect');
    tras.setAttribute('x', '5.5'); tras.setAttribute('y', '1.5'); tras.setAttribute('width', '9'); tras.setAttribute('height', '10'); tras.setAttribute('rx', '1.5');
    const frente = document.createElementNS(NS, 'rect');
    frente.setAttribute('x', '1.5'); frente.setAttribute('y', '4.5'); frente.setAttribute('width', '9'); frente.setAttribute('height', '10'); frente.setAttribute('rx', '1.5');
    [tras, frente].forEach((r) => { r.setAttribute('fill', '#fff'); r.setAttribute('stroke', 'currentColor'); r.setAttribute('stroke-width', '1.4'); });
    svg.append(tras, frente);
    return svg;
  }

  async function copiarTexto(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch (e) { /* tenta o modo antigo */ }
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function adicionarCopiar(input) {
    if (!input || input.dataset.sbuCopiavel || input.type === 'hidden' || naConsulta(input)) return;
    input.dataset.sbuCopiavel = '1';
    const caixa = input.parentNode;
    caixa.classList.add('sbu-copiavel');
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'sbu-copiar';
    botao.title = 'Copiar';
    botao.tabIndex = -1;
    botao.appendChild(iconeCopiar());
    botao.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const valor = (input.dataset.sbuCopiar !== undefined ? input.dataset.sbuCopiar : input.value).trim();
      if (!valor) { botao.title = 'Campo vazio'; return; }
      const ok = await copiarTexto(valor);
      botao.classList.add(ok ? 'sbu-copiado' : 'sbu-copiar-erro');
      botao.title = ok ? `Copiado: ${valor}` : 'Não foi possível copiar';
      setTimeout(() => { botao.classList.remove('sbu-copiado', 'sbu-copiar-erro'); botao.title = 'Copiar'; }, 1400);
    });
    input.after(botao);

    // Posiciona sobre a borda direita do PRÓPRIO campo (sem mudar o tamanho dele)
    function posicionar() {
      const w = input.offsetWidth;
      const h = input.offsetHeight;
      if (!w || !h) return;
      const cs = getComputedStyle(input);
      const bordaDir = parseFloat(cs.borderRightWidth) || 0;
      const tam = Math.max(14, Math.min(18, h - 6));
      botao.style.width = `${tam}px`;
      botao.style.height = `${tam}px`;
      botao.style.left = `${input.offsetLeft + w - bordaDir - tam - 3}px`;
      botao.style.top = `${input.offsetTop + (h - tam) / 2}px`;
      // mesmo fundo do campo, para o texto comprido não aparecer por baixo do ícone
      const fundo = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : '#fff';
      botao.style.setProperty('--sbu-fundo-campo', fundo);
    }
    posicionar();
    if (typeof ResizeObserver === 'function') new ResizeObserver(posicionar).observe(input);
    window.addEventListener('resize', posicionar);
    window.addEventListener('load', posicionar);
  }

  CAMPOS_COPIAVEIS.forEach((nome) => document.querySelectorAll(`input[name="${nome}"]`).forEach(adicionarCopiar));
  // campos de cargo/lotação criados pela extensão na tela de vínculos
  document.querySelectorAll('.sbu-info-input').forEach(adicionarCopiar);
  new MutationObserver((mutacoes) => {
    for (const m of mutacoes) {
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches('.sbu-info-input')) adicionarCopiar(n);
        if (n.querySelectorAll) n.querySelectorAll('.sbu-info-input').forEach(adicionarCopiar);
      });
    }
  }).observe(document.body, { childList: true, subtree: true });

  // ---------- botãozinho de copiar na grade de resultados da consulta ----------
  // CPF, Matrícula, Nome, E-mail e Lotação (a lotação chega depois, pelo lotacao.js)
  function botaoCopiarInline(obterValor, titulo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sbu-copiar-inline';
    b.title = titulo || 'Copiar';
    b.tabIndex = -1;
    b.appendChild(iconeCopiar());
    b.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const valor = String(obterValor() || '').trim();
      if (!valor) return;
      const ok = await copiarTexto(valor);
      b.classList.add(ok ? 'sbu-copiado' : 'sbu-copiar-erro');
      const antes = b.title;
      b.title = ok ? `Copiado: ${valor}` : 'Não foi possível copiar';
      setTimeout(() => { b.classList.remove('sbu-copiado', 'sbu-copiar-erro'); b.title = antes; }, 1400);
    });
    return b;
  }

  function prepararGrade() {
    const gradeResultados = document.querySelector('table.registros');
    if (gradeResultados) {
      const ths = [...gradeResultados.querySelectorAll('thead th')];
      const col = (re) => ths.findIndex((th) => re.test(th.textContent.trim()));
      const iCpf = col(/^CPF/i);
      const iMat = col(/^Matr/i);
      const iUsu = col(/^Usu/i);
      gradeResultados.querySelectorAll('tbody tr').forEach((tr) => {
        const tds = tr.querySelectorAll(':scope > td');
        [[iCpf, 'Copiar CPF'], [iMat, 'Copiar matrícula']].forEach(([i, titulo]) => {
          const td = tds[i];
          if (!td || td.querySelector('.sbu-copiar-inline')) return;
          const valor = td.textContent.trim();
          if (!valor) return;
          td.classList.add('sbu-td-copiavel'); // valor e botão na mesma linha
          td.appendChild(botaoCopiarInline(() => valor, titulo));
        });
        const tdUsu = tds[iUsu];
        if (tdUsu && !tdUsu.querySelector('.sbu-nome')) {
          // nome: primeiro texto da célula (antes do <br> e do e-mail)
          const noNome = [...tdUsu.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
          if (noNome) {
            const span = document.createElement('span');
            span.className = 'sbu-nome';
            span.textContent = noNome.textContent.trim();
            noNome.replaceWith(span);
            span.after(botaoCopiarInline(() => span.textContent, 'Copiar nome'));
          }
          const email = tdUsu.querySelector('.subtexto');
          if (email && email.textContent.trim()) email.after(botaoCopiarInline(() => email.textContent, 'Copiar e-mail'));
        }
      });

      // lotação (e MentoRH, quando diferente) aparecem depois: põe o botão quando chegarem
      const colocarNaLotacao = (raiz) => {
        raiz.querySelectorAll('.sbu-lot-sentinela, .sbu-lot-mentorh, .sbu-lot-cargo').forEach((linha) => {
          if (linha.querySelector('.sbu-copiar-inline')) return;
          const valor = () => [...linha.childNodes].filter((n) => !(n.nodeType === 1 && (n.tagName === 'B' || n.classList.contains('sbu-copiar-inline') || n.classList.contains('sbu-lot-mag'))))
            .map((n) => n.textContent).join('').trim();
          if (!valor() || valor() === '—' || /não informada/i.test(valor())) return;
          const titulo = linha.classList.contains('sbu-lot-mentorh') ? 'Copiar lotação MentoRH' : linha.classList.contains('sbu-lot-cargo') ? 'Copiar cargo' : 'Copiar lotação';
          linha.appendChild(botaoCopiarInline(valor, titulo));
        });
      };
      colocarNaLotacao(gradeResultados);
      new MutationObserver(() => colocarNaLotacao(gradeResultados)).observe(gradeResultados, { childList: true, subtree: true });
    }
  }
  prepararGrade();
  // a busca troca a grade sem recarregar a página: refaz o "+" e os botões de copiar
  document.addEventListener('sbu-grade-nova', () => { trocarMais(); prepararGrade(); });

  // ---------- layout da tela de cadastro do usuário (lápis) ----------
  // Status ocupava 33% e o "Bloqueado" quebrava a linha, sobrando espaço à direita;
  // o e-mail ficava cortado em 15%.
  const larguraCampo = (seletor, largura) => {
    const c = document.querySelector(seletor);
    const campo = c && c.closest('.campo');
    if (campo) campo.style.setProperty('width', largura, 'important');
  };
  if (document.querySelector('input[name="indStatusUsuario"]') && document.querySelector('input[name="ind2AFObrigatorio"]')) {
    // Servidor, Status e "Autenticação de Múltiplos Fatores" na mesma linha
    larguraCampo('input[name="indServidor"]', 'auto');
    larguraCampo('input[name="indStatusUsuario"]', 'auto');
    larguraCampo('input[name="ind2AFObrigatorio"]', 'auto');
    larguraCampo('input[name="strEmailUsuarioAltera"]', '35%');
    ['indServidor', 'indStatusUsuario', 'ind2AFObrigatorio'].forEach((nome) => {
      const r = document.querySelector(`input[name="${nome}"]`);
      const campo = r && r.closest('.campo');
      if (campo) campo.classList.add('sbu-campo-linha');
      document.querySelectorAll(`input[name="${nome}"]`).forEach((x) => {
        const box = x.closest('.container_check_radio');
        if (box) { box.style.setProperty('width', 'auto', 'important'); box.style.setProperty('white-space', 'nowrap', 'important'); }
        const col = x.closest('.coluna');
        if (col) col.style.setProperty('width', 'auto', 'important');
      });
    });

  }

  // ---------- botão de baixo ("Alterar"/"Inserir") dentro da caixa ----------
  // A faixa escura de baixo (box_botoes_inferior) entra no fim do formulário, dentro
  // da caixa, com o botão no canto inferior direito. Fica no fluxo normal (sem
  // posição absoluta), então não depende da altura que o Sentinela dá à caixa.
  document.querySelectorAll('.box_botoes_inferior').forEach((caixaBotoes) => {
    if (!caixaBotoes.querySelector('a')) return;
    let ant = caixaBotoes.previousElementSibling;
    while (ant && !ant.classList.contains('painel')) ant = ant.previousElementSibling;
    const form = ant && ant.querySelector('form');
    if (!form || /posConsultar/.test(form.getAttribute('action') || '')) return;
    caixaBotoes.classList.add('sbu-botoes-dentro');
    form.appendChild(caixaBotoes);
  });

  // ---------- botão para ir entre "Cadastro de Usuários" e "Vínculos" ----------
  (function navegacao() {
    const funcoes = document.getElementById('funcoes');
    if (!funcoes || document.querySelector('.sbu-nav')) return;
    const campoCpf = document.querySelector('input[name="strUsuarioId"]');
    const cpf = ((campoCpf && campoCpf.value) || new URLSearchParams(location.search).get('strUsuarioId') || '').replace(/\D/g, '');
    if (!cpf) return;
    const telaUsuario = !!document.querySelector('form[action*="UsuarioAction.posAlterar"] input[name="indStatusUsuario"]');
    const telaVinculos = !!document.querySelector('form[action*="ComponenteGrupoAction.pos"]');
    let destino; let texto; let titulo;
    if (telaUsuario) {
      destino = `/sentinela/ComponenteGrupoAction.preInserir.mtw?strUsuarioId=${cpf}`;
      texto = 'Atribuir sistemas ›';
      titulo = 'Ir para Cadastro de Vínculos de Usuários e Grupos deste usuário';
    } else if (telaVinculos) {
      destino = `/sentinela/UsuarioAction.preAlterar.mtw?strUsuarioId=${cpf}`;
      texto = '‹ Cadastro do usuário';
      titulo = 'Ir para Cadastro de Usuários (dados deste usuário)';
    } else return;
    const ul = document.createElement('ul');
    ul.className = 'botao_lista sbu-nav-lista';
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.className = 'sbu-nav';
    a.href = destino;
    a.textContent = texto;
    a.title = titulo;
    li.appendChild(a);
    ul.appendChild(li);
    const acoes = [...funcoes.querySelectorAll(':scope > ul.botao_lista')].find((u) => u.querySelector('a'));
    if (acoes) funcoes.insertBefore(ul, acoes); else funcoes.appendChild(ul);
  })();
})();

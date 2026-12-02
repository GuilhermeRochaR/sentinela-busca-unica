/*
 * Sentinela - Busca Única: visual (cantos arredondados) + página que se adapta à janela
 *  - Liga a classe "sbu-tema" no <html> o mais cedo possível: cantos arredondados e
 *    realce do campo em foco (tema.css). Fica sempre ligado.
 *  - Página flexível: o Sentinela tem larguras fixas grandes (largura mínima da página,
 *    das caixas etc.). Quando a janela fica mais estreita que isso, a tela era cortada
 *    e aparecia rolagem para o lado. Agora essas larguras viram "no máximo o espaço
 *    que há": a página se ajusta à largura da janela, com a MESMA fonte (nada encolhe;
 *    os campos descem para a linha de baixo quando não cabem lado a lado).
 */
(() => {
  'use strict';

  // ======================= cantos arredondados (sempre) =======================
  const ligarTema = () => {
    const html = document.documentElement;
    if (!html) return false;
    html.classList.add('sbu-tema', 'sbu-flex');
    return true;
  };
  if (!ligarTema()) {
    const obs = new MutationObserver(() => { if (ligarTema()) obs.disconnect(); });
    obs.observe(document, { childList: true, subtree: true });
  }

  // limpa o que versões anteriores guardavam (zoom manual / botão do visual)
  try { localStorage.removeItem('sbuEscalaTexto'); localStorage.removeItem('sbuTemaLigado'); } catch (e) { /* ignora */ }

  // ======================= página flexível =======================
  // Larguras fixas grandes (>= 400px) deixam de forçar a largura da página:
  //   width: 960px      ->  width: min(960px, 100%)   (igual quando cabe; encolhe quando não cabe)
  //   min-width: 980px  ->  min-width: 0
  // Coisas pequenas (campos, botões, ícones) não são tocadas.
  const PROPS = ['width', 'min-width', 'max-width'];
  const LIMITE = 400;
  const PX = /^(\d+(?:\.\d+)?)px$/;
  // width -> no máximo a janela; min-width -> desligada; max-width -> a maior de todas
  const novoValor = (prop, px) => (prop === 'width' ? `min(${px}px, 100%)` : prop === 'max-width' ? `${px}px` : '0');
  let estilo = null;

  function flexibilizar() {
    if (!document.body) return;
    if (!estilo) {
      estilo = document.createElement('style');
      estilo.id = 'sbu-larguras';
      (document.head || document.documentElement).appendChild(estilo);
    }
    // Junta todas as larguras grandes de cada seletor, inclusive as de @media (o
    // Sentinela usa uma largura para cada tamanho de tela). Fica a MAIOR delas, só que
    // nunca mais larga que a janela: com a janela larga, a página fica igual à
    // original; mais estreita, a interface ocupa a janela toda (sem faixas vazias
    // nos lados e sem rolagem para o lado).
    const maiores = new Map(); // seletor -> { width: n, 'min-width': n }
    const percorrer = (lista) => {
      for (const r of lista) {
        if (r.cssRules && !r.selectorText) {
          if (r.media || r.conditionText) percorrer(r.cssRules); // @media / @supports
          continue;
        }
        if (!r.style || !r.selectorText) continue;
        PROPS.forEach((prop) => {
          const m = PX.exec(r.style.getPropertyValue(prop).trim());
          if (!m || Number(m[1]) < LIMITE) return;
          const atual = maiores.get(r.selectorText) || {};
          atual[prop] = Math.max(atual[prop] || 0, Number(m[1]));
          maiores.set(r.selectorText, atual);
        });
      }
    };
    for (const folha of document.styleSheets) {
      if (folha.ownerNode === estilo) continue;
      try { percorrer(folha.cssRules); } catch (e) { /* folha de outro site: ignora */ }
    }
    const regras = [...maiores].map(([sel, v]) =>
      `${sel}{${Object.entries(v).map(([prop, n]) => `${prop}:${novoValor(prop, n)} !important`).join(';')}}`);
    estilo.textContent = regras.join('\n');

    // larguras escritas direto no elemento: width="960" ou style="width:960px"
    document.querySelectorAll('[width]').forEach((e) => {
      if (e.tagName === 'IMG' || e.tagName === 'CANVAS') return;
      const n = Number(e.getAttribute('width'));
      if (n >= LIMITE) e.style.setProperty('width', `min(${n}px, 100%)`, 'important');
    });
    document.querySelectorAll('[style*="width"]').forEach((e) => {
      ['width', 'min-width'].forEach((prop) => {
        const m = PX.exec(e.style.getPropertyValue(prop).trim());
        if (m && Number(m[1]) >= LIMITE) e.style.setProperty(prop, novoValor(prop, m[1]), 'important');
      });
    });
  }

  function aoCarregar() {
    // Tela de login (body.entrada): o Sentinela já desenha certinho; não mexe no layout
    if (document.body && document.body.classList.contains('entrada')) {
      document.documentElement.classList.remove('sbu-flex');
      return;
    }
    flexibilizar();
    // folhas de estilo que terminam de carregar depois
    window.addEventListener('load', flexibilizar);
    // tira os controles antigos do rodapé, se algum ficou
    const velho = document.getElementById('sbu-rodape-ctl');
    if (velho) velho.remove();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aoCarregar);
  else aoCarregar();
})();

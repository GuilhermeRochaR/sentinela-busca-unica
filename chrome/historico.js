/*
 * Sentinela - Busca Única: seção "Histórico do Usuário" minimizável
 * Clique no título (ou no botão ao lado) para minimizar/expandir.
 * A última escolha fica guardada e vale para as próximas telas.
 */
(() => {
  'use strict';

  const CHAVE = 'sbuHistoricoAberto';

  const titulo = [...document.querySelectorAll('[id="tela"]')]
    .find((e) => /hist.rico do usu.rio/i.test(e.textContent));
  if (!titulo) return;

  const secao = titulo.closest('.conteudo');
  const barra = titulo.closest('#barra_titulo') || titulo.parentElement;
  if (!secao || !barra) return;

  // Tudo da seção que vem depois da barra de título é o "corpo"
  const corpo = [...secao.children].filter((filho) => filho !== barra && !filho.contains(barra) &&
    (barra.compareDocumentPosition(filho) & Node.DOCUMENT_POSITION_FOLLOWING));
  if (!corpo.length) return;

  const linhas = secao.querySelectorAll('table tbody tr').length;
  const nav = secao.querySelector('.navegacao_grid');
  const total = nav ? (nav.textContent.match(/de\s+(\d+)/) || [])[1] : null;
  const contagem = total || linhas;

  const botao = document.createElement('a');
  botao.href = '#';
  botao.className = 'sbu-hist-botao';
  titulo.classList.add('sbu-hist-titulo');
  titulo.after(botao);
  // título e botão sempre na mesma linha
  if (titulo.parentElement) titulo.parentElement.classList.add('sbu-hist-linha');

  let aberto = (() => { try { return localStorage.getItem(CHAVE) === 'sim'; } catch (e) { return false; } })();

  function aplicar() {
    corpo.forEach((el) => el.classList.toggle('sbu-oculto', !aberto));
    botao.textContent = aberto
      ? '▾ minimizar'
      : `▸ expandir${contagem ? ` (${contagem} registro${Number(contagem) === 1 ? '' : 's'})` : ''}`;
    titulo.title = aberto ? 'Clique para minimizar' : 'Clique para expandir';
  }

  function alternar(e) {
    e.preventDefault();
    aberto = !aberto;
    try { localStorage.setItem(CHAVE, aberto ? 'sim' : 'nao'); } catch (err) { /* ignora */ }
    aplicar();
  }

  botao.addEventListener('click', alternar);
  titulo.addEventListener('click', alternar);
  aplicar();
})();

/*
 * Sentinela - Busca Única: bloqueio do alerta "notInMentawai"
 * (substitui o script "Bloquear Erro Mentawai TJMA" do Tampermonkey)
 *
 * Roda no início do carregamento, antes dos scripts do sistema.
 *  - Chrome/Edge: roda no mundo da página ("world": "MAIN") e troca window.alert direto.
 *  - Firefox: coloca o mesmo código DENTRO da página (um <script>), igual ao Tampermonkey;
 *    se a página não permitir, usa exportFunction como reserva.
 * Também bloqueia o aviso "Error / Code: 0 / URL: ...mtw" do MentaAjax: código 0
 * quer dizer que a consulta foi interrompida (ex.: você clicou para ir a outra tela
 * antes de ela terminar). Não é erro de verdade; o Firefox mostrava isso toda hora.
 * Qualquer outro alerta do sistema continua aparecendo normalmente.
 */
(() => {
  'use strict';

  // Código que roda no mundo da página (o mesmo do script do Tampermonkey)
  function instalarNaPagina() {
    if (window.__sbuAlertaInstalado) return;
    const alertaOriginal = window.alert;
    window.alert = function (mensagem) {
      if (typeof mensagem === 'string' && mensagem.includes('notInMentawai')) {
        console.log('[Sentinela - Busca Única] Alerta de erro do Mentawai bloqueado silenciosamente.');
        return undefined;
      }
      if (typeof mensagem === 'string' && /Error[\s\S]*Code:\s*0\b/.test(mensagem)) {
        console.log('[Sentinela - Busca Única] Aviso de consulta interrompida (Code: 0) bloqueado:', mensagem);
        return undefined;
      }
      return alertaOriginal.apply(this, arguments);
    };
    window.__sbuAlertaInstalado = true;
  }

  const ehFirefox = typeof exportFunction === 'function' && !!window.wrappedJSObject;

  // Chrome/Edge: este arquivo já roda no mundo da página
  if (!ehFirefox) {
    instalarNaPagina();
    return;
  }

  // Firefox, caminho 1: injeta o código como <script> na própria página
  function injetar() {
    const destino = document.head || document.documentElement;
    if (!destino) return false;
    try {
      const s = document.createElement('script');
      s.textContent = `(${instalarNaPagina.toString()})();`;
      destino.appendChild(s);
      s.remove();
    } catch (e) { /* segue para a reserva */ }
    return true;
  }
  if (!injetar()) {
    // <html> ainda não existe: injeta assim que ele aparecer (antes dos scripts da página)
    const obs = new MutationObserver(() => { if (injetar()) { obs.disconnect(); reserva(); } });
    obs.observe(document, { childList: true, subtree: true });
  } else {
    reserva();
  }

  // Firefox, caminho 2 (reserva): se o <script> não rodou (bloqueado pela página),
  // troca o alert da página com exportFunction
  function reserva() {
  if (!window.wrappedJSObject.__sbuAlertaInstalado) {
    const alertaOriginal = window.alert.bind(window);
    exportFunction(function (mensagem) {
      if (typeof mensagem === 'string' && mensagem.includes('notInMentawai')) {
        console.log('[Sentinela - Busca Única] Alerta de erro do Mentawai bloqueado silenciosamente.');
        return;
      }
      if (typeof mensagem === 'string' && /Error[\s\S]*Code:\s*0\b/.test(mensagem)) {
        console.log('[Sentinela - Busca Única] Aviso de consulta interrompida (Code: 0) bloqueado.');
        return;
      }
      alertaOriginal(mensagem);
    }, window.wrappedJSObject, { defineAs: 'alert' });
    window.wrappedJSObject.__sbuAlertaInstalado = true;
  }
  }
})();

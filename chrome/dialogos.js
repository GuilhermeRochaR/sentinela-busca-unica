/*
 * Sentinela - Busca Única: janelas de confirmação/pergunta/aviso da própria extensão.
 *
 * A extensão não usa mais confirm()/prompt()/alert() do navegador: no Firefox, se a
 * pessoa marcar "Não permitir que sistemas.tjma.jus.br mostre mensagens assim
 * novamente", essas janelas param de aparecer (confirm passa a responder "não" e
 * prompt "nada") e botões como Salvar perfil / Novo perfil deixavam de funcionar.
 *
 * sbuDialogo.confirmar(texto, { ok, cancelar, perigo })  -> Promise<boolean>
 * sbuDialogo.perguntar(texto, valorInicial)               -> Promise<string|null>
 * sbuDialogo.avisar(texto)                                -> Promise<void>
 */
(() => {
  'use strict';

  function abrir({ texto, comCampo, valor, ok = 'OK', cancelar = 'Cancelar', semCancelar, perigo }) {
    return new Promise((resolver) => {
      const anterior = document.activeElement;
      const fundo = document.createElement('div');
      fundo.className = 'sbu-dlg-fundo';
      const caixa = document.createElement('div');
      caixa.className = 'sbu-dlg';
      caixa.setAttribute('role', 'dialog');
      caixa.setAttribute('aria-modal', 'true');

      const msg = document.createElement('div');
      msg.className = 'sbu-dlg-texto';
      msg.textContent = texto;
      caixa.appendChild(msg);

      let campo = null;
      if (comCampo) {
        campo = document.createElement('input');
        campo.type = 'text';
        campo.className = 'sbu-dlg-campo';
        campo.value = valor || '';
        caixa.appendChild(campo);
      }

      const botoes = document.createElement('div');
      botoes.className = 'sbu-dlg-botoes';
      const bCancelar = document.createElement('button');
      bCancelar.type = 'button';
      bCancelar.className = 'sbu-dlg-cancelar';
      bCancelar.textContent = cancelar;
      const bOk = document.createElement('button');
      bOk.type = 'button';
      bOk.className = 'sbu-dlg-ok' + (perigo ? ' sbu-dlg-perigo' : '');
      bOk.textContent = ok;
      if (!semCancelar) botoes.appendChild(bCancelar);
      botoes.appendChild(bOk);
      caixa.appendChild(botoes);
      fundo.appendChild(caixa);

      const fechar = (resposta) => {
        document.removeEventListener('keydown', teclas, true);
        fundo.remove();
        if (anterior && anterior.focus) { try { anterior.focus(); } catch (e) { /* ignora */ } }
        resolver(resposta);
      };
      const confirmarResposta = () => fechar(comCampo ? campo.value : true);
      const cancelarResposta = () => fechar(comCampo ? null : (semCancelar ? true : false));
      function teclas(ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancelarResposta(); }
        else if (ev.key === 'Enter' && (document.activeElement === campo || document.activeElement === bOk || !caixa.contains(document.activeElement))) {
          ev.preventDefault(); ev.stopPropagation(); confirmarResposta();
        }
      }
      bOk.addEventListener('click', confirmarResposta);
      bCancelar.addEventListener('click', cancelarResposta);
      document.addEventListener('keydown', teclas, true);

      (document.body || document.documentElement).appendChild(fundo);
      setTimeout(() => { if (campo) { campo.focus(); campo.select(); } else bOk.focus(); }, 0);
    });
  }

  globalThis.sbuDialogo = {
    confirmar: (texto, op = {}) => abrir({ texto, ...op }),
    perguntar: (texto, valor) => abrir({ texto, comCampo: true, valor }),
    avisar: (texto) => abrir({ texto, semCancelar: true }),
  };
})();

/*
 * Sentinela - Busca Única: gerador de PDF simples (só texto), sem bibliotecas.
 * Usado no relatório do "Atribuir a vários".
 *
 * __sbuPdf.baixar(linhas, nomeArquivo, titulo)
 *   linhas: [{ texto, negrito, tamanho, cor: [r,g,b] (0-1), recuo, antes }]
 *   - quebra as linhas longas e cria páginas A4 conforme precisa
 *   - rodapé com "Página X de Y"
 */
(() => {
  'use strict';

  const LARG = 595.28;
  const ALT = 841.89;
  const MARGEM = 42;
  const UTIL = LARG - 2 * MARGEM;

  // Helvetica: larguras aproximadas (em milésimos de em) por tipo de caractere
  function larguraChar(c, negrito) {
    if (c === ' ') return 278;
    if (/[il.,:;'|!]/.test(c)) return 240;
    if (/[fjrt()\-\[\]]/.test(c)) return 340;
    if (/[mwMW]/.test(c)) return 850;
    if (/[A-Z]/.test(c) || /[ÀÁÂÃÉÊÍÓÔÕÚÇ]/.test(c)) return negrito ? 722 : 680;
    if (/[0-9]/.test(c)) return 556;
    return negrito ? 590 : 540;
  }
  const largura = (t, tam, negrito) => [...t].reduce((s, c) => s + larguraChar(c, negrito), 0) * tam / 1000;

  function quebrar(texto, tam, negrito, maximo) {
    const saida = [];
    String(texto).split('\n').forEach((paragrafo) => {
      let linha = '';
      paragrafo.split(' ').forEach((palavra) => {
        const tentativa = linha ? `${linha} ${palavra}` : palavra;
        if (largura(tentativa, tam, negrito) <= maximo || !linha) linha = tentativa;
        else { saida.push(linha); linha = palavra; }
      });
      saida.push(linha);
    });
    return saida;
  }

  // Texto -> bytes WinAnsi (o PDF usa a codificação padrão do Windows para Helvetica)
  const ESPECIAIS = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };
  function winAnsi(t) {
    let s = '';
    for (const c of String(t)) {
      let code = ESPECIAIS[c] !== undefined ? ESPECIAIS[c] : c.codePointAt(0);
      if (code > 255 || (code >= 128 && code < 160 && ESPECIAIS[c] === undefined)) code = 63; // "?"
      const ch = String.fromCharCode(code);
      s += ch === '\\' || ch === '(' || ch === ')' ? `\\${ch}` : ch;
    }
    return s;
  }

  function baixar(linhas, nomeArquivo, titulo) {
    // 1) distribui as linhas em páginas
    const paginas = [[]];
    let y = ALT - MARGEM;
    linhas.forEach((l) => {
      const tam = l.tamanho || 9;
      const alt = tam * 1.35;
      const recuo = l.recuo || 0;
      y -= l.antes || 0;
      quebrar(l.texto || '', tam, l.negrito, UTIL - recuo).forEach((parte, i) => {
        if (y - alt < MARGEM + 18) { paginas.push([]); y = ALT - MARGEM; }
        y -= alt;
        paginas[paginas.length - 1].push({ ...l, texto: parte, x: MARGEM + recuo + (i ? 10 : 0), y, tam });
      });
    });

    // 2) monta o PDF
    const objetos = [];
    const novoObj = (conteudo) => { objetos.push(conteudo); return objetos.length; };
    const idCatalogo = novoObj(null);
    const idPaginas = novoObj(null);
    const idF1 = novoObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const idF2 = novoObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const idsPagina = [];
    paginas.forEach((itens, n) => {
      let ops = '';
      itens.forEach((it) => {
        const [r, g, b] = it.cor || [0.1, 0.1, 0.1];
        ops += `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg BT /${it.negrito ? 'F2' : 'F1'} ${it.tam} Tf ${it.x.toFixed(2)} ${it.y.toFixed(2)} Td (${winAnsi(it.texto)}) Tj ET\n`;
      });
      const rodape = `${titulo || ''}   —   Página ${n + 1} de ${paginas.length}`;
      ops += `0.45 0.45 0.45 rg BT /F1 7.5 Tf ${MARGEM} ${MARGEM - 8} Td (${winAnsi(rodape)}) Tj ET\n`;
      ops += `0.8 0.8 0.8 RG 0.5 w ${MARGEM} ${MARGEM + 4} m ${LARG - MARGEM} ${MARGEM + 4} l S\n`;
      const idConteudo = novoObj(`<< /Length ${ops.length} >>\nstream\n${ops}endstream`);
      idsPagina.push(novoObj(`<< /Type /Page /Parent ${idPaginas} 0 R /MediaBox [0 0 ${LARG} ${ALT}] /Resources << /Font << /F1 ${idF1} 0 R /F2 ${idF2} 0 R >> >> /Contents ${idConteudo} 0 R >>`));
    });
    objetos[idCatalogo - 1] = `<< /Type /Catalog /Pages ${idPaginas} 0 R >>`;
    objetos[idPaginas - 1] = `<< /Type /Pages /Kids [${idsPagina.map((i) => `${i} 0 R`).join(' ')}] /Count ${idsPagina.length} >>`;

    let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [];
    objetos.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const inicioXref = pdf.length;
    pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((o) => { pdf += `${String(o).padStart(10, '0')} 00000 n \n`; });
    pdf += `trailer\n<< /Size ${objetos.length + 1} /Root ${idCatalogo} 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nomeArquivo || 'relatorio.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return bytes;
  }

  globalThis.__sbuPdf = { baixar };
})();

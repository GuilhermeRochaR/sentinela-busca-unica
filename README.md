# Sentinela - Busca Única

Extensão de navegador para o Sentinela (TJMA): campo único de busca, lotação e cargo na
consulta, vínculos em lote (expiração, inserção, remoção), "Atribuir a vários" com
relatório em PDF, entre outras melhorias. Detalhes de uso em `firefox/LEIA-ME.txt`.

---

## Para quem usa

### Firefox (atualiza sozinho)
1. Abra **[a última versão](../../releases/latest)**.
2. Clique no arquivo `sentinela-busca-unica-firefox-X.Y.Z.xpi`.
3. O Firefox pergunta se quer adicionar a extensão: clique em **Adicionar**.

Pronto. Quando sair versão nova, o Firefox atualiza sozinho (ele verifica mais ou menos
uma vez por dia). Para buscar na hora: `about:addons` → engrenagem → **Procurar
atualizações**.

> Se você tinha a extensão carregada pelo `about:debugging` (temporária), remova-a antes.

### Chrome / Edge (sem atualização automática)
1. Em **[a última versão](../../releases/latest)**, baixe `sentinela-busca-unica-chrome-X.Y.Z.zip`
   e descompacte numa pasta fixa.
2. Abra `chrome://extensions` (ou `edge://extensions`), ligue o **Modo do desenvolvedor**,
   clique em **Carregar sem compactação** e escolha a pasta.
3. Para atualizar: descompacte a versão nova **por cima da mesma pasta** e clique em
   recarregar na página de extensões.

---

## Para publicar (mantenedor)

### Uma vez só
1. **Conta na Mozilla**: entre em <https://addons.mozilla.org/developers/> (conta grátis)
   e aceite o contrato de desenvolvedor.
2. **Chaves da API**: <https://addons.mozilla.org/developers/addon/api/key/> → gerar
   credenciais. Copie o **Emissor JWT** (`user:12345:67`) e o **Segredo JWT**.
3. **Segredos no GitHub**: neste repositório, *Settings → Secrets and variables →
   Actions → New repository secret*:
   - `AMO_JWT_ISSUER` = Emissor JWT
   - `AMO_JWT_SECRET` = Segredo JWT
4. O repositório precisa ser **público** (o Firefox dos colegas baixa as atualizações
   direto daqui, sem login). O código não tem senha nem dado pessoal.

### A cada atualização
1. Troque o conteúdo das pastas `firefox/` e `chrome/` pelos arquivos novos (o número
   da versão em `firefox/manifest.json` tem que ser **maior** que o anterior).
2. Faça o commit na branch `main`.
3. A aba **Actions** roda sozinha (uns 2 a 10 minutos): assina na Mozilla e cria a
   versão nova em **Releases**. Os Firefox dos colegas se atualizam nos próximos dias
   (ou na hora, com "Procurar atualizações").

Se a versão já existir, o Actions só avisa e não faz nada. Para publicar de novo
manualmente: aba **Actions → Publicar versão → Run workflow**.

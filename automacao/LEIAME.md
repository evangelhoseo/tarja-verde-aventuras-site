# Automação dos pedidos do Zeca

```
Planilha (Zeca ou o Claude dele escreve o pedido, Status = novo)
   └─ Apps Script (vigia a cada 1 min)  ──►  branch pedido-N + mídias do Drive  ──►  GitHub Actions
                                                                                        │ Claude Code (regras do CLAUDE.md)
                                                                                        │ trava de arquivos proibidos
                                                                                        ▼
Planilha: "aguardando OK" + link do preview  ◄──  Cloudflare Pages (preview do branch)  + PR aberto
   └─ Zeca muda Status para "aprovado" ──► workflow publicar ──► merge no main ──► GitHub Pages ──► "publicado"
   └─ Zeca escreve o que quer mudar em "Pergunta ou observação" e Status = "ajustar" ──► roda de novo no mesmo branch
```

Nada vai ao ar sem o OK do Zeca. Pedido que toca área travada, ou que dá erro, volta como
"precisa do Flávio" ou "erro" com e-mail para o Flávio.

## O que precisa configurar (uma vez)

**GitHub (Settings do repositório)**
1. Actions > General > Workflow permissions: *Read and write* e marcar *Allow GitHub Actions to create and approve pull requests*.
2. Branches: regra para `main` exigindo pull request (0 aprovações).
3. Secrets: `ANTHROPIC_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `APPS_SCRIPT_URL` (URL do app da web), `APPS_SCRIPT_SEGREDO`.
4. Variables (opcional): `CF_PROJECT` (padrão `tarja-verde-preview`).
5. Token fine-grained para o Apps Script: só este repositório, Contents: escrita, Actions: escrita (Metadata: leitura).

**Cloudflare Pages**: criar o projeto vazio (`npx wrangler pages project create tarja-verde-preview --production-branch=preview-main`).
O link do preview fica `https://pedido-N.tarja-verde-preview.pages.dev/`.

**Planilha > Extensões > Apps Script**
1. Colar `automacao/Codigo.gs`.
2. Configurações do projeto > Propriedades do script: `GH_TOKEN`, `GH_REPO`, `SEGREDO` (o mesmo de `APPS_SCRIPT_SEGREDO`), `PASTAS`, `EMAIL_FLAVIO`, `EMAIL_ZECA`.
3. Implantar > Nova implantação > App da web > Executar como: eu; Quem tem acesso: qualquer pessoa. Copiar a URL para o secret `APPS_SCRIPT_URL`.
4. Executar `instalar` uma vez (autoriza e cria o gatilho de 1 minuto).

## Limites conhecidos
- Um pedido por vez (o GitHub descarta execuções pendentes demais). Fila de pedidos é atendida na ordem: aprovados, ajustes, novos.
- Pedido preso mais de 30 min vira "erro".
- A trava de layout/SEO/scripts é feita por regra no `CLAUDE.md` e por bloqueio de arquivos (`_ds/`, `support.js` etc.). Como o conteúdo e o layout dividem o mesmo HTML, um pedido que mexe em layout dentro de `index.html` depende do Claude classificar certo: por isso o PR fica aberto para o Flávio conferir.
- O Claude só tem ferramentas de leitura, edição e ffmpeg/imagemagick; não tem rede nem o token do GitHub.

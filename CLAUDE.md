# Tarja Verde Aventuras: regras para quem altera o site

Site estático (HTML/CSS/JS, sem build), publicado pelo GitHub Pages a partir do `main`.
Dono do conteúdo: **Zeca Blak** (guia). Ele pede alterações por uma planilha; a automação do repositório
chama o Claude, que altera o site **sempre num branch `pedido-N`**, nunca no `main`.
Quem decide o que vai ao ar é o Zeca, olhando o preview. Idioma de tudo: português do Brasil.

## Livre (pode fazer)
- Textos, fotos, vídeos, preços, links, ordem dos cards.
- Criar, editar ou ocultar roteiro.
- **Roteiro novo** exige: nome, região, duração, nível, texto curto e pelo menos uma foto ou um vídeo.
  Use `roteiros/_template` como base. Se faltar qualquer item, não invente: status `pergunta`.

## Travado (não execute: status `precisa_flavio`)
- Layout, menu, cores, fontes, design system (`_ds/`).
- Domínio, SEO técnico (meta tags, schema, canonical, sitemap, robots), scripts, `support.js`, `image-slot.js`.
- Qualquer coisa que use marca ou selo de terceiros (ex.: selo Marco Broto).
- `.github/`, `automacao/`, `CLAUDE.md`, `.nojekyll`, `og/`.
Se o pedido misturar livre e travado, não faça nada e responda `precisa_flavio` explicando qual parte trava.

## Regras de execução
- **Nada é apagado.** Para ocultar um roteiro, tire-o da lista/grade e deixe o arquivo e o conteúdo no repositório.
- **Não invente fatos** (preço, distância, duração, nível, horário). Falta dado = `pergunta`.
- Foto ou vídeo citado no pedido que não chegou em `assets/incoming/pedido-N/` = `pergunta`, listando o que falta.
  Mídia que o Zeca disse que "ainda vai subir" também é `pergunta`.
- Pedido ambíguo (não dá pra saber qual página, qual foto, qual frase) = `pergunta`, nunca chute.
- Pedido sobre página ou roteiro que não existe no site = `pergunta` (ou `precisa_flavio` se for criar do zero sem os dados exigidos).
- Cada pedido é uma publicação separada e reversível: altere só o que o pedido diz, nada de "aproveitar pra arrumar".

## Mídia
- As mídias chegam em `assets/incoming/pedido-N/`. Mova-as para `assets/` (fotos) ou `assets/media/` (vídeos)
  com nome minúsculo, sem acento nem espaço (`atalaia-ruinas.jpg`). Deixe a pasta `incoming` vazia.
- Fotos: JPG qualidade ~80, no máximo 1600 px de largura (`convert in.jpg -auto-orient -resize 1600x -quality 80 out.jpg`).
- Vídeos: até ~20 s, sem áudio, comprimidos (`ffmpeg -i in.mp4 -an -vf scale=-2:720 -c:v libx264 -crf 28 -preset veryfast -movflags +faststart out.mp4`)
  e com `*-poster.jpg` do primeiro quadro, seguindo o padrão de `assets/media/`. Vídeo muito maior que isso = `pergunta`.
- Não use fotos de pessoas além das enviadas pelo Zeca.

## Saída obrigatória
Ao terminar, escreva `.pedido-resultado.json` na raiz (esse arquivo não vai pro Git):

```json
{
  "status": "pronto | pergunta | precisa_flavio",
  "mensagem": "texto curto para o Zeca, em linguagem simples, sem jargão",
  "arquivos_tocados": ["roteiros/..."],
  "toca_area_travada": false
}
```
- `pronto`: a mensagem diz, em 1 ou 2 frases, o que mudou e onde olhar no preview.
- `pergunta`: a mensagem diz exatamente o que falta ou o que não ficou claro.
- `precisa_flavio`: a mensagem diz que o Flávio vai olhar essa parte; não detalhe termos técnicos.

## Verificação antes de terminar
- Todo `src`/`href` relativo que você criou ou mexeu aponta para um arquivo que existe.
- O HTML continua com as tags balanceadas nas partes que você editou.
- Não deixou arquivos temporários na raiz.

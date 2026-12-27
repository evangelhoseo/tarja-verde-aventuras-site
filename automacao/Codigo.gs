/**
 * Vigia da planilha "Pedidos Tarja Verde".
 * Roda a cada 1 minuto, vê o Status de cada pedido e dispara o GitHub.
 * Também recebe o retorno do GitHub (doPost) e escreve preview e status na planilha.
 *
 * Status: novo > processando > aguardando OK > aprovado | ajustar > publicando > publicado
 *         (desvios: pergunta, precisa do Flávio, erro)
 * Colunas: A Nº | B Data | C Pedido | D Roteiro ou página | E Arquivos de mídia | F Status |
 *          G Link do preview | H Pergunta ou observação (o Zeca escreve aqui o ajuste) |
 *          I Publicado em | J Resposta do sistema
 *
 * Propriedades do script (Configurações do projeto > Propriedades do script):
 *   GH_TOKEN    token fine-grained do GitHub (só este repositório: Contents e Actions = escrita)
 *   GH_REPO     evangelhoseo/tarja-verde-aventuras-site
 *   SEGREDO     texto longo aleatório, igual ao segredo APPS_SCRIPT_SEGREDO do GitHub
 *   PASTAS      ids das pastas de mídia do Drive, separados por vírgula
 *   EMAIL_FLAVIO, EMAIL_ZECA   (EMAIL_ZECA vazio = não avisa o Zeca por e-mail)
 */
var C = { N: 1, PEDIDO: 3, PAGINA: 4, MIDIA: 5, STATUS: 6, PREVIEW: 7, OBS: 8, PUB: 9, SIS: 10 };
var STATUS = ['novo', 'processando', 'aguardando OK', 'aprovado', 'ajustar', 'publicando',
              'publicado', 'pergunta', 'precisa do Flávio', 'erro'];
var LIMITE_MIN = 30;        // pedido preso em processando/publicando por mais que isso vira erro
var MAX_MB = 25;            // mídia maior que isso não sobe pelo script

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function aba_() { return SpreadsheetApp.getActive().getSheets()[0]; }

/** Rode uma vez à mão: cria o gatilho de 1 minuto, o cabeçalho da coluna J e a lista de status. */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('vigiar').timeBased().everyMinutes(1).create();
  var s = aba_();
  s.getRange(1, C.SIS).setValue('Resposta do sistema');
  var regra = SpreadsheetApp.newDataValidation().requireValueInList(STATUS, true).setAllowInvalid(true).build();
  s.getRange(2, C.STATUS, Math.max(s.getMaxRows() - 1, 1), 1).setDataValidation(regra);
}

function vigiar() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var s = aba_();
    var ult = s.getLastRow();
    if (ult < 2) return;
    var v = s.getRange(2, 1, ult - 1, C.SIS).getValues();
    var agora = Date.now(), ocupado = false, fila = { aprovado: [], ajustar: [], novo: [] };

    v.forEach(function (r, i) {
      var linha = i + 2, n = String(r[C.N - 1]).trim(), st = String(r[C.STATUS - 1]).trim().toLowerCase();
      if (!n) return;
      if (st === 'processando' || st === 'publicando') {
        var ini = Number(prop_('inicio_' + n)) || agora;
        if (agora - ini > LIMITE_MIN * 60000) {
          marcar_(linha, 'erro', 'O pedido ficou preso e foi interrompido. O Flávio foi avisado.');
          avisarFlavio_('Pedido ' + n + ' preso', 'Ficou mais de ' + LIMITE_MIN + ' min em "' + st + '".');
        } else ocupado = true;
      } else if (fila[st]) fila[st].push(linha);
    });
    if (ocupado) return; // um pedido por vez (o GitHub descarta execuções pendentes demais)

    var linha = fila.aprovado[0] || fila.ajustar[0] || fila.novo[0];
    if (!linha) return;
    var r = s.getRange(linha, 1, 1, C.SIS).getValues()[0];
    var st = String(r[C.STATUS - 1]).trim().toLowerCase();
    try {
      if (st === 'aprovado') publicar_(linha, r);
      else executar_(linha, r, st === 'ajustar' ? 'ajuste' : 'novo');
    } catch (e) {
      marcar_(linha, 'erro', 'Não consegui iniciar o pedido. O Flávio foi avisado.');
      avisarFlavio_('Erro ao iniciar o pedido ' + r[C.N - 1], String(e));
    }
  } finally { lock.releaseLock(); }
}

function executar_(linha, r, tipo) {
  var n = String(r[C.N - 1]).trim();
  marcar_(linha, 'processando', 'Recebi o pedido, estou preparando o preview.');
  PropertiesService.getScriptProperties().setProperty('inicio_' + n, String(Date.now()));

  criarBranch_(n);
  var res = subirMidias_(n, String(r[C.MIDIA - 1]));
  var midia = String(r[C.MIDIA - 1]);
  if (res.faltando.length) midia += ' | NÃO ENCONTRADOS NO DRIVE: ' + res.faltando.join('; ');

  gh_('post', '/dispatches', {
    event_type: tipo === 'ajuste' ? 'pedido-ajuste' : 'pedido-novo',
    client_payload: {
      numero: n, tipo: tipo,
      pedido: String(r[C.PEDIDO - 1]).slice(0, 2000),
      pagina: String(r[C.PAGINA - 1]).slice(0, 300),
      midia: midia.slice(0, 1500),
      obs: String(r[C.OBS - 1]).slice(0, 2000)
    }
  });
}

function publicar_(linha, r) {
  var n = String(r[C.N - 1]).trim();
  marcar_(linha, 'publicando', 'Aprovado, estou publicando.');
  PropertiesService.getScriptProperties().setProperty('inicio_' + n, String(Date.now()));
  gh_('post', '/dispatches', { event_type: 'pedido-publicar', client_payload: { numero: n } });
}

/** Retorno do GitHub. Só aceita com o SEGREDO certo. */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var d = JSON.parse(e.postData.contents);
    if (!prop_('SEGREDO') || d.segredo !== prop_('SEGREDO')) return saida_('negado');
    var s = aba_(), ult = s.getLastRow();
    var ns = s.getRange(2, C.N, Math.max(ult - 1, 1), 1).getValues();
    var linha = 0;
    ns.forEach(function (x, i) { if (String(x[0]).trim() === String(d.numero)) linha = i + 2; });
    if (!linha) return saida_('pedido nao encontrado');

    if (d.preview) s.getRange(linha, C.PREVIEW).setValue(d.preview);
    if (d.status === 'publicado')
      s.getRange(linha, C.PUB).setValue(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy'));
    marcar_(linha, d.status, d.obs || '');
    PropertiesService.getScriptProperties().deleteProperty('inicio_' + d.numero);

    var tit = 'Pedido ' + d.numero;
    if (d.status === 'aguardando OK')
      avisarZeca_(tit + ': preview pronto', 'Seu pedido ' + d.numero + ' está pronto para você olhar:\n' + d.preview +
        '\n\nSe estiver certo, troque o Status para "aprovado" na planilha. Se quiser mudar algo, escreva na coluna "Pergunta ou observação" e troque o Status para "ajustar".\n\n' + (d.obs || ''));
    else if (d.status === 'pergunta')
      avisarZeca_(tit + ': preciso de uma informação', (d.obs || '') + '\n\nResponda na coluna "Pergunta ou observação" e troque o Status para "novo".');
    else if (d.status === 'publicado')
      avisarZeca_(tit + ': publicado', 'Seu pedido ' + d.numero + ' foi publicado. Pode demorar alguns minutos para aparecer no site.');
    else if (d.status === 'precisa do Flávio' || d.status === 'erro')
      avisarFlavio_(tit + ': ' + d.status, (d.obs || '') + '\n\nPlanilha: ' + SpreadsheetApp.getActive().getUrl());
    return saida_('ok');
  } catch (err) {
    return saida_('erro: ' + err);
  } finally { lock.releaseLock(); }
}

// ---------- GitHub ----------
function gh_(metodo, caminho, corpo) {
  var res = UrlFetchApp.fetch('https://api.github.com/repos/' + prop_('GH_REPO') + caminho, {
    method: metodo, muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('GH_TOKEN'), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: corpo ? JSON.stringify(corpo) : undefined
  });
  var cod = res.getResponseCode();
  if (cod >= 300 && cod !== 404 && cod !== 422) throw new Error('GitHub ' + cod + ': ' + res.getContentText().slice(0, 200));
  return { cod: cod, json: cod < 300 ? JSON.parse(res.getContentText() || '{}') : null };
}

function criarBranch_(n) {
  if (gh_('get', '/git/ref/heads/pedido-' + n).cod === 200) return;
  var main = gh_('get', '/git/ref/heads/main').json.object.sha;
  gh_('post', '/git/refs', { ref: 'refs/heads/pedido-' + n, sha: main });
}

function subirMidias_(n, texto) {
  var faltando = [], enviados = [];
  texto.split(/[;\n]+/).map(function (t) { return t.trim(); }).filter(String).forEach(function (nome) {
    var f = achar_(nome);
    if (!f) { faltando.push(nome); return; }
    if (f.getSize() > MAX_MB * 1048576) { faltando.push(nome + ' (maior que ' + MAX_MB + ' MB)'); return; }
    var seguro = f.getName().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]+/g, '-');
    var caminho = 'assets/incoming/pedido-' + n + '/' + seguro;
    var existente = gh_('get', '/contents/' + caminho + '?ref=pedido-' + n);
    var corpo = { message: 'pedido ' + n + ': mídia ' + seguro, branch: 'pedido-' + n,
                  content: Utilities.base64Encode(f.getBlob().getBytes()) };
    if (existente.cod === 200) corpo.sha = existente.json.sha;
    gh_('put', '/contents/' + caminho, corpo);
    enviados.push(seguro);
  });
  return { faltando: faltando, enviados: enviados };
}

function achar_(nomeOuLink) {
  var m = nomeOuLink.match(/[-\w]{25,}/);
  if (/^https?:/.test(nomeOuLink) && m) { try { return DriveApp.getFileById(m[0]); } catch (e) { return null; } }
  var pastas = prop_('PASTAS').split(',').map(function (x) { return x.trim(); }).filter(String);
  for (var i = 0; i < pastas.length; i++) {
    var it = DriveApp.getFolderById(pastas[i]).getFilesByName(nomeOuLink);
    if (it.hasNext()) return it.next();
  }
  return null;
}

// ---------- utilidades ----------
function marcar_(linha, status, msg) {
  var s = aba_();
  s.getRange(linha, C.STATUS).setValue(status);
  if (msg !== undefined) s.getRange(linha, C.SIS).setValue(msg);
}
function saida_(t) { return ContentService.createTextOutput(t); }
function avisarFlavio_(assunto, corpo) {
  if (prop_('EMAIL_FLAVIO')) MailApp.sendEmail(prop_('EMAIL_FLAVIO'), '[Tarja Verde] ' + assunto, corpo);
}
function avisarZeca_(assunto, corpo) {
  if (prop_('EMAIL_ZECA')) MailApp.sendEmail(prop_('EMAIL_ZECA'), '[Tarja Verde] ' + assunto, corpo);
}

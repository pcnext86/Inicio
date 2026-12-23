// Climatização: interface. O cálculo está em projeto.js e cargas.js; a fusão com o casa.json em casa.js.
import { analisar, casaVazia, novasAlteracoes, haAlteracoes, aplicar, impressaoMinha, prepararGravacao } from './casa.js';
import { APP, recalcular, parametros, entradaDiv, efetiva, eMeu, NA_PAREDE, FORA } from './projeto.js';
import { divisaoDe, canto, valida, paredes, dentro, centro, distParede, azimute, nomeAzimute } from './geometria.js';
import { ISOLAMENTO, JANELAS, SOMBRA, TETO, CHAO } from './cargas.js';
import { NOMES_TIPO, SISTEMAS, USOS } from './equipamentos.js';
import { orcamento, csv } from './material.js';
import { novidades, mostrarAviso, marcarVisto, responder, disjuntorPara } from './ligacoes.js';
import { abrirDestino, escolherCaminho, escolherFicheiro, plataforma, exportar } from './ficheiros.js';
import * as HA from './ha.js';

export const VERSAO = '0.1.0';
const $ = (s, e = document) => e.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (x, d = 1) => (x == null || !Number.isFinite(+x) ? '—' : (+x).toLocaleString('pt-PT', { maximumFractionDigits: d }));
const eur = (x) => (x == null ? '—' : (+x).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }));
// O Electron junta "Error invoking remote method …" aos erros; o utilizador só precisa do texto.
const texErro = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '');
const clone = (o) => JSON.parse(JSON.stringify(o));
const PLAT = plataforma();
const COR = { split_interior: '#1971c2', split_exterior: '#0b4f8a', radiador: '#e03131', radiador_eletrico: '#e8590c', toalheiro: '#e8590c', piso_radiante: '#f76707', coletor: '#a61e4d', bomba_calor: '#862e9c', caldeira: '#862e9c', vmc: '#2f9e44', boca_vmc: '#2f9e44', extrator: '#2f9e44', desumidificador: '#0c8599' };
const SIGLA = { split_interior: 'AC', split_exterior: 'UE', radiador: 'R', radiador_eletrico: 'RE', toalheiro: 'T', piso_radiante: 'PR', coletor: 'C', bomba_calor: 'BC', caldeira: 'CL', vmc: 'V', boca_vmc: 'B', extrator: 'EX', desumidificador: 'D' };
const COR_TB = { frigorifica: '#1971c2', condensados: '#15aabf', cabo_interligacao: '#495057', agua_ida: '#e03131', agua_retorno: '#4dabf7', piso_radiante: '#f76707', conduta: '#2f9e44' };
const NOME_TB = { frigorifica: 'Frigorífica', condensados: 'Condensados', cabo_interligacao: 'Cabo de interligação', agua_ida: 'Água, ida', agua_retorno: 'Água, retorno', piso_radiante: 'Serpentina do piso', conduta: 'Conduta' };

const est = {
  destino: null, disco: null, doc: null, calc: null, alt: novasAlteracoes(), soLeitura: false, marca: null, avisosLeitura: [], substituir: false,
  separador: 'planta', sel: null, piso: '', auto: localStorage.getItem('climatizacao.auto') !== '0', mensagens: [], aGravar: false, mudou: 0,
  ha: { url: '', temToken: false, lista: null, quando: null, erro: '' },
};

// ------------------------------------------------------------------ documento

/** Reconstrói o documento em memória: o que está no disco + as escolhas por gravar + recálculo. */
function refazer() {
  if (!est.disco) return;
  const doc = clone(est.disco);
  if (est.soLeitura) { // mostra o que o ficheiro tem, sem tentar interpretar uma versão mais nova
    est.doc = doc; est.calc = null; return;
  }
  aplicar(doc, est.alt).forEach((t) => msg(t, 'aviso'));
  est.calc = recalcular(doc, VERSAO);
  if (est.alt.ligacoes && est.doc?.ligacoes) doc.ligacoes = est.doc.ligacoes;
  est.doc = doc;
}
const porGravar = () => !!est.doc && !est.soLeitura && (haAlteracoes(est.alt) || impressaoMinha(est.doc) !== impressaoMinha(est.disco));

let temporizador = null;
function mudar(fn) {
  if (est.soLeitura) { msg('Este ficheiro está aberto só para leitura.', 'erro'); return; }
  fn(est.alt); est.mudou++;
  refazer(); agendar(); render();
}
function agendar() {
  clearTimeout(temporizador);
  if (est.auto && !est.soLeitura && est.destino?.podeGravar) temporizador = setTimeout(gravar, 2500);
}

async function abrir(destino) {
  est.destino = destino;
  if (!destino) { render(); return; }
  if (destino.caminho) localStorage.setItem('climatizacao.caminho', destino.caminho);
  est.alt = novasAlteracoes(); est.substituir = false; est.sel = null; est.doc = null; est.disco = null; est.marca = null; est.avisosLeitura = [];
  try {
    const r = await destino.ler();
    if (!r.existe) {
      est.disco = casaVazia(); est.soLeitura = false;
      est.avisosLeitura = [`Não encontrei ${destino.descricao}. Confirma se a unidade de rede está ligada, ou escolhe outro ficheiro.`];
    } else {
      const a = analisar(r.texto);
      est.disco = a.doc; est.soLeitura = a.soLeitura; est.avisosLeitura = a.avisos; est.marca = r.marca;
      if (destino.importado) { est.substituir = true; est.avisosLeitura.push(`Ficheiro importado. Ao gravar vai para ${PLAT === 'android' ? 'Documentos/Casa/casa.json' : 'um ficheiro descarregado'}.`); }
    }
    refazer();
  } catch (e) { est.disco = est.doc = null; est.avisosLeitura = [texErro(e)]; }
  render();
}

async function recarregar(silencioso = false) {
  if (!est.destino || est.destino.importado) return;
  try {
    const r = await est.destino.ler();
    if (!r.existe) return;
    const a = analisar(r.texto), antes = est.disco?.revisao;
    est.disco = a.doc; est.soLeitura = a.soLeitura; est.avisosLeitura = a.avisos; est.marca = r.marca;
    refazer();
    if (!silencioso || antes !== a.doc.revisao) msg(`Lido: revisão ${a.doc.revisao}${a.doc.atualizadoPor ? ', gravado por ' + a.doc.atualizadoPor : ''}.`);
    render();
  } catch (e) { if (!silencioso) msg(texErro(e), 'erro'); }
}

async function gravar() {
  if (!est.doc || est.aGravar) return;
  if (est.soLeitura) { msg('Este ficheiro está aberto só para leitura. Não gravo por cima.', 'erro'); return; }
  clearTimeout(temporizador);
  est.aGravar = true; renderTopo();
  const marcaMudou = est.mudou;
  try {
    let destino = est.destino;
    if (!destino?.podeGravar) destino = abrirDestino();
    const aberto = destino && !est.substituir ? await destino.ler() : { existe: false };
    // O ficheiro existia e deixou de se ver (rede em baixo ou outra app a meio da troca): não crio um por cima.
    if (destino && !est.substituir && !aberto.existe && est.marca != null) throw new Error(`deixei de encontrar ${destino.descricao}. Confirma a ligação e tenta outra vez.`);
    const r = prepararGravacao(aberto.existe ? aberto.texto : null, est.doc, est.alt, VERSAO);
    if (!destino) { await exportar('casa.json', r.texto, 'application/json'); msg('casa.json descarregado. Copia-o para a pasta partilhada da casa.'); }
    else {
      if (est.substituir && destino.marca && (await destino.marca())) msg(`O ${destino.descricao} anterior ficou guardado em casa.json.bak.`, 'aviso');
      const g = await destino.gravar(r.texto);
      est.marca = g?.marca ?? null; est.substituir = false; est.destino = destino;
      est.avisosLeitura = [];
      msg(`Gravado: revisão ${r.doc.revisao}.`, 'ok');
    }
    est.disco = clone(r.doc); est.doc = r.doc; est.calc = r.calc;
    if (est.mudou === marcaMudou) est.alt = novasAlteracoes();
    else { refazer(); agendar(); } // houve escolhas novas enquanto gravava: continuam por gravar
    r.avisos.forEach((t) => msg(t, 'aviso'));
  } catch (e) { msg('Não gravei: ' + texErro(e), 'erro'); } finally { est.aGravar = false; render(); }
}

async function vigiar() {
  if (!est.destino?.marca || est.destino.importado || est.aGravar || arrasto) return;
  if (document.activeElement?.matches?.('input,select')) return; // não refaz o ecrã a meio da escrita
  try { const m = await est.destino.marca(); if (m && est.marca && m !== est.marca) await recarregar(true); } catch { /* disco indisponível por momentos */ }
}
setInterval(vigiar, 4000);
window.addEventListener('focus', vigiar);

function msg(texto, nivel = 'info') {
  est.mensagens.unshift({ texto, nivel, t: Date.now() });
  est.mensagens = est.mensagens.slice(0, 3);
  renderMensagens(); setTimeout(renderMensagens, 9000);
}

// ------------------------------------------------------------------ ajudas

const nomeDiv = (id) => divisaoDe(est.doc, id)?.nome || id || '—';
const eqs = () => est.doc?.clima?.equipamentos || [];
const interiores = () => (est.doc?.divisoes || []).filter((d) => !d.exterior && valida(d));
const pisos = () => [...new Set((est.doc?.divisoes || []).map((d) => d.piso || ''))];
const opcoes = (o, sel, vazio) => (vazio != null ? `<option value="">${esc(vazio)}</option>` : '') + Object.entries(o).map(([k, v]) => `<option value="${esc(k)}" ${k === String(sel ?? '') ? 'selected' : ''}>${esc(v.nome || v)}</option>`).join('');
const sensor = (id) => est.ha.lista?.find((s) => s.id === id);

function avisosDe(id) { return (est.calc?.avisos || []).filter((a) => a.divisao === id); }
const liAvisos = (l) => (l.length ? `<ul class="avisos">${l.map((a) => `<li class="${a.nivel}">${esc(a.texto)}</li>`).join('')}</ul>` : '');

// ------------------------------------------------------------------ planta

function planta() {
  const doc = est.doc, divs = (doc.divisoes || []).filter((d) => valida(d) && (!est.piso || (d.piso || '') === est.piso));
  if (!divs.length) return '<div class="vazio">Ainda não há divisões no casa.json. Desenha-as na app Planta e grava; aparecem aqui sozinhas.</div>';
  const ids = new Set(divs.map((d) => d.id));
  const xs = [], ys = [];
  for (const d of divs) for (const [x, y] of d.contorno) { xs.push(canto(d).x + x); ys.push(canto(d).y + y); }
  const m = 1300, x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, W = Math.max(...xs) - x0 + m, H = Math.max(...ys) - y0 + m;
  const f = Math.max(110, Math.min(260, W / 55));
  let s = `<svg id="planta" viewBox="${x0} ${y0} ${W} ${H}" role="img" aria-label="Planta com os equipamentos de climatização">`;
  for (const d of divs) {
    const c = canto(d), det = est.calc?.detalhes.get(d.id), g = `translate(${c.x} ${c.y})`;
    s += `<g transform="${g}" data-div="${esc(d.id)}" class="div ${d.exterior ? 'fora' : ''} ${est.sel?.tipo === 'div' && est.sel.id === d.id ? 'sel' : ''}"><polygon class="chao" points="${d.contorno.map((p) => p.join(',')).join(' ')}"/>`;
    for (const mv of doc.moveis || []) if (mv.divisao === d.id && mv.pos && mv.dim) s += `<rect class="movel" transform="translate(${+mv.pos.x} ${+mv.pos.y}) rotate(${+mv.rotacao || 0})" width="${+mv.dim.l || 0}" height="${+mv.dim.p || 0}"/>`;
    for (const w of paredes(d)) {
      const l = (a, b, k) => `<line class="${k}" x1="${w.a.x + w.u.x * a}" y1="${w.a.y + w.u.y * a}" x2="${w.a.x + w.u.x * b}" y2="${w.a.y + w.u.y * b}"/>`;
      s += l(0, w.L, 'parede');
      for (const [a, b] of det?.exteriores.find((e) => e.parede.id === w.id)?.trocos || []) s += l(a, b, 'parede ext');
      for (const a of w.aberturas) s += l(+a.x || 0, (+a.x || 0) + (+a.largura || 0), 'abertura ' + esc(a.tipo));
    }
    s += '</g>';
  }
  for (const t of doc.clima?.tubagens || []) if (t.percurso && divs.some((d) => (d.piso || '') === (t.piso || ''))) {
    const k = { agua_ida: -35, agua_retorno: 35, condensados: 40, cabo_interligacao: -40 }[t.tipo] || 0; // afasta os tubos que vão juntos
    s += `<polyline class="tubo" stroke="${COR_TB[t.tipo] || '#868e96'}" points="${t.percurso.map(([x, y]) => `${x + k},${y + k}`).join(' ')}"><title>${esc(NOME_TB[t.tipo] || t.tipo)} ${esc(t.diametro)}, ${fmt(t.comprimento)} m</title></polyline>`;
  }
  for (const d of divs) {
    const c = canto(d), p = centro(d), det = est.calc?.detalhes.get(d.id), y = c.y + p.y - f * 0.6;
    s += `<text class="nome-div" x="${c.x + p.x}" y="${y}" font-size="${f}">${esc(d.nome || d.id)}</text>`;
    if (det?.cfg.climatizar) s += `<text class="carga-div" x="${c.x + p.x}" y="${y + f * 1.15}" font-size="${f * 0.75}">▲ ${fmt(det.aquecimento, 0)} W${det.cfg.tVerao != null ? `  ▼ ${fmt(det.arrefecimento, 0)} W` : ''}</text>`;
    const st = sensor(det?.cfg.sensores.temperatura), sh = sensor(det?.cfg.sensores.humidade);
    if (st?.valor != null || sh?.valor != null) s += `<text class="agora-div" x="${c.x + p.x}" y="${y + f * 2.2}" font-size="${f * 0.75}">agora ${[st?.valor != null ? fmt(st.valor) + ' °C' : '', sh?.valor != null ? fmt(sh.valor, 0) + ' %' : ''].filter(Boolean).join(' · ')}</text>`;
  }
  for (const e of eqs()) {
    if (!ids.has(e.divisao) || e.tipo === 'piso_radiante') continue;
    const c = canto(divisaoDe(doc, e.divisao)), l = Math.max(e.dim.l, 220), pr = Math.max(e.dim.p, 180);
    s += `<g class="eq ${est.sel?.id === e.id ? 'sel' : ''}" data-eq="${esc(e.id)}" transform="translate(${c.x + e.pos.x} ${c.y + e.pos.y})"><title>${esc(e.nome)}</title>
      <rect class="alvo" x="${-l / 2 - 60}" y="${-pr / 2 - 60}" width="${l + 120}" height="${pr + 120}" transform="rotate(${e.rotacao || 0})"/><rect class="corpo" x="${-l / 2}" y="${-pr / 2}" width="${l}" height="${pr}" rx="30" fill="${COR[e.tipo] || '#868e96'}" transform="rotate(${e.rotacao || 0})"/><text font-size="140" y="50">${SIGLA[e.tipo] || '?'}</text></g>`;
  }
  return s + '</svg>';
}

function painel() {
  if (est.sel?.tipo === 'div' && divisaoDe(est.doc, est.sel.id)) return editorDiv(divisaoDe(est.doc, est.sel.id));
  const e = est.sel?.tipo === 'eq' && eqs().find((x) => x.id === est.sel.id);
  if (e) return painelEq(e);
  const usados = [...new Set(eqs().map((x) => x.tipo))], tb = [...new Set((est.doc.clima?.tubagens || []).filter((t) => t.percurso).map((t) => t.tipo))];
  return `<p class="dica">Carrega numa divisão para escolher o sistema e ver as cargas. Arrasta um equipamento para o mudar de sítio.</p>
    <p class="dica">▲ aquecimento no dia mais frio, ▼ arrefecimento na pior hora de verão.</p>
    <ul class="legenda">${usados.map((t) => `<li><i style="background:${COR[t]}"></i><b>${SIGLA[t]}</b> ${esc(NOMES_TIPO[t])}</li>`).join('')}${tb.map((t) => `<li><b class="traco" style="background:${COR_TB[t]}"></b>${esc(NOME_TB[t])}</li>`).join('')}<li><b class="traco" style="background:#e67700"></b>Parede exterior</li></ul>
    ${liAvisos((est.calc?.avisos || []).filter((a) => !a.divisao))}`;
}

function painelEq(e) {
  const p = (est.doc.eletrico?.pontos || []).find((x) => eMeu(x) && x.equipamentoId === e.id);
  const tb = (est.doc.clima.tubagens || []).filter((t) => t.de === e.id || t.para === e.id);
  const l = [['Divisão', nomeDiv(e.divisao)], ['Medidas', `${fmt(e.dim.l, 0)} × ${fmt(e.dim.p, 0)} × ${fmt(e.dim.a, 0)} mm`]];
  if (e.potenciaTermica?.arrefecimento) l.push(['Arrefecimento', fmt(e.potenciaTermica.arrefecimento, 0) + ' W']);
  if (e.potenciaTermica?.aquecimento) l.push(['Aquecimento', fmt(e.potenciaTermica.aquecimento, 0) + ' W']);
  if (p) l.push(['Potência elétrica máx.', `${fmt(p.potencia, 0)} W (${fmt(p.correnteMax)} A)`]);
  if (e.areaUtil) l.push(['Área útil', fmt(e.areaUtil) + ' m²'], ['Tubo', `${fmt(e.tuboPiso, 0)} m em ${e.circuitos} circuito(s)`]);
  if (e.caudal) l.push(['Caudal', fmt(e.caudal, 0) + ' m³/h']);
  return `<h3>${esc(e.nome)}</h3><div class="sub">${esc(NOMES_TIPO[e.tipo] || e.tipo)}${e.movido ? ' · posição escolhida à mão' : ''}</div>
    <table class="ficha">${l.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</table>
    ${e.tipo === 'piso_radiante' ? '' : `<label>Altura do centro ao chão (mm)<input type="number" step="50" min="0" data-z="${esc(e.id)}" value="${e.pos.z}"></label>`}
    ${e.movido ? `<button data-a="auto-pos" data-id="${esc(e.id)}">Voltar à posição automática</button>` : ''}
    ${tb.length ? `<h4>Tubagens</h4><ul class="lista">${tb.map((t) => `<li>${esc(NOME_TB[t.tipo] || t.tipo)} ${esc(typeof t.diametro === 'number' ? 'Ø' + t.diametro : t.diametro)}: ${fmt(t.comprimento)} m${t.nota ? `<br><small>${esc(t.nota)}</small>` : ''}</li>`).join('')}</ul>` : ''}
    <button data-a="fechar">Fechar</button>`;
}

function editorDiv(d) {
  if (d.exterior || !valida(d)) return `<h3>${esc(d.nome || d.id)}</h3><p class="dica">${d.exterior ? 'Espaço exterior: não é climatizado.' : 'Esta divisão não tem contorno válido. Corrige-a na app Planta.'}</p><button data-a="fechar">Fechar</button>`;
  if (est.soLeitura || !est.calc) return `<h3>${esc(d.nome || d.id)}</h3><p class="dica">Ficheiro aberto só para leitura.</p>`;
  const par = parametros(est.doc), e = entradaDiv(est.doc, d.id), c = efetiva(est.doc, d, e, par), q = est.calc.detalhes.get(d.id);
  const campo = (rot, k, html) => `<label>${rot}${html.replace('§', `data-dv="${k}" data-id="${esc(d.id)}"`)}</label>`;
  const sel = (rot, k, o, omissao) => campo(rot, k, `<select §>${opcoes(o, e[k], omissao)}</select>`);
  const num = (rot, k, passo, vazio = '') => campo(rot, k, `<input type="number" step="${passo}" § value="${e[k] ?? ''}" placeholder="${esc(vazio)}">`);
  const chk = (rot, k) => `<label class="chk"><input type="checkbox" data-dv="${k}" data-id="${esc(d.id)}" ${e[k] ? 'checked' : ''}> ${rot}</label>`;
  const parc = q.pico?.parcelas, nomes = { opacos: 'Paredes, teto e chão', vidros: 'Vidros (temperatura)', sol: 'Sol pelos vidros', ar: 'Ar novo', pessoas: 'Pessoas', aparelhos: 'Aparelhos' };
  return `<h3>${esc(d.nome || d.id)}</h3><div class="sub">${fmt(q.area)} m² · ${fmt(q.volume)} m³ · ${esc(d.piso || '')}</div>
    <div class="cargas"><div><b>${fmt(q.aquecimento, 0)} W</b><small>aquecimento</small></div><div><b>${c.tVerao != null ? fmt(q.arrefecimento, 0) + ' W' : '—'}</b><small>arrefecimento</small></div></div>
    ${liAvisos(avisosDe(d.id))}
    ${chk('Climatizar esta divisão', 'climatizar')}
    <div class="lado">${sel('Uso', 'uso', USOS)}${sel('Sistema', 'sistema', SISTEMAS, `Como a casa (${SISTEMAS[par.sistema]})`)}</div>
    <div class="lado">${sel('Ventilação', 'ventilacao', { nenhuma: 'Só janelas', extrator: 'Extrator', vmc: 'VMC' })}${campo('Condensados', 'bombaCondensados', `<select § data-t="bool">${opcoes({ true: 'Com bomba', false: 'Por gravidade' }, e.bombaCondensados == null ? '' : String(e.bombaCondensados), 'Automático')}</select>`)}</div>
    ${chk('Desumidificador', 'desumidificar')}
    <div class="lado">${num('Inverno (°C)', 'tInverno', 0.5)}${num('Verão (°C, vazio = não arrefece)', 'tVerao', 0.5)}</div>
    <details ${est.detalhe ? 'open' : ''} data-det><summary>Construção e ocupação</summary>
      <div class="lado">${sel('Isolamento', 'isolamento', ISOLAMENTO, 'Como a casa')}${sel('Janelas', 'janelas', JANELAS, 'Como a casa')}</div>
      <div class="lado">${sel('Proteção do sol', 'sombra', SOMBRA, 'Como a casa')}${num('Renovações de ar (por hora)', 'renovacoes', 0.1, String(par.renovacoes))}</div>
      <div class="lado">${sel('Por cima', 'teto', TETO, `Automático (${TETO[c.teto].nome})`)}${sel('Por baixo', 'chao', CHAO, `Automático (${CHAO[c.chao].nome})`)}</div>
      <div class="lado">${num('Pessoas', 'ocupantes', 1)}${num('Aparelhos (W/m²)', 'ganhos', 1)}</div>
      <fieldset><legend>Paredes exteriores ${Array.isArray(e.paredesExteriores) ? `<button class="pequeno" data-a="ext-auto" data-id="${esc(d.id)}">Automático</button>` : '<small>(automático)</small>'}</legend>
        ${q.exteriores.map((x, i) => `<label class="chk"><input type="checkbox" data-ext="${esc(x.parede.id)}" data-id="${esc(d.id)}" ${x.fracao > 0 ? 'checked' : ''}> Parede ${i + 1}, ${fmt(x.parede.L / 1000, 2)} m, virada a ${nomeAzimute(azimute(x.parede, par.norte))}${x.fracao > 0 && x.fracao < 0.99 ? ` (${fmt(x.fracao * 100, 0)} % exterior)` : ''}</label>`).join('')}</fieldset>
    </details>
    <details><summary>De onde vêm estes valores</summary><table class="ficha"><tr><th>Inverno: paredes, vidros, teto e chão</th><td>${fmt(q.inverno.transmissao, 0)} W</td></tr><tr><th>Inverno: ar novo</th><td>${fmt(q.inverno.ar, 0)} W</td></tr>
      ${parc ? `<tr><th colspan="2">Verão, ${q.pico.mes}, ${q.pico.hora} h solares</th></tr>` + Object.entries(parc).map(([k, v]) => `<tr><th>${nomes[k]}</th><td>${fmt(v, 0)} W</td></tr>`).join('') : ''}<tr><th>Margem</th><td>+${fmt(par.margem, 0)} %</td></tr></table></details>
    <button data-a="fechar">Fechar</button>`;
}

// ------------------------------------------------------------------ separadores

function vDivisoes() {
  const par = parametros(est.doc);
  const l = interiores().map((d) => {
    const q = est.calc?.detalhes.get(d.id); if (!q) return '';
    const s = q.cfg.climatizar ? SISTEMAS[q.cfg.sistema] : 'Não climatizada', av = avisosDe(d.id).filter((a) => a.nivel !== 'info').length;
    return `<tr data-ir="${esc(d.id)}" tabindex="0" class="${est.sel?.id === d.id ? 'sel' : ''}"><td><b>${esc(d.nome || d.id)}</b>${av ? ` <span class="n aviso">${av}</span>` : ''}<br><small>${esc(d.piso || '')}</small></td><td>${esc(s)}</td><td class="num">${fmt(q.area)} m²</td><td class="num">${fmt(q.aquecimento, 0)} W</td><td class="num">${q.cfg.tVerao != null ? fmt(q.arrefecimento, 0) + ' W' : '—'}</td></tr>`;
  }).join('');
  const t = est.doc.clima?.totais || {};
  const d = est.sel?.tipo === 'div' && divisaoDe(est.doc, est.sel.id);
  return `<div class="planta-wrap"><div class="cresce"><table class="tabela"><thead><tr><th>Divisão</th><th>Sistema</th><th class="num">Área</th><th class="num">Aquecer</th><th class="num">Arrefecer</th></tr></thead><tbody>${l || '<tr><td colspan="5" class="vazio">Sem divisões.</td></tr>'}
    <tr class="grupo"><th colspan="3">Casa (só divisões climatizadas)</th><th class="num">${fmt(t.aquecimento, 0)} W</th><th class="num">${fmt(t.arrefecimento, 0)} W</th></tr></tbody></table>
    <p class="nota">O total de verão é a pior hora da casa toda, por isso pode ser menor do que a soma das divisões. Contas para ${fmt(par.tExtInverno)} °C no inverno e ${fmt(par.tExtVerao)} °C no verão; muda-as em Casa.</p></div>
    <aside class="painel">${d ? editorDiv(d) : '<p class="dica">Carrega numa divisão para a editar.</p>'}</aside></div>`;
}

function vEquipamentos() {
  const tb = est.doc.clima?.tubagens || [];
  return `<table class="tabela"><thead><tr><th>Equipamento</th><th>Divisão</th><th class="num">Frio</th><th class="num">Calor</th><th class="num">Elétrica máx.</th></tr></thead><tbody>${eqs().map((e) => `<tr data-eq-ir="${esc(e.id)}" tabindex="0"><td><b>${esc(e.nome)}</b><br><small>${esc(NOMES_TIPO[e.tipo] || e.tipo)}</small></td><td>${esc(nomeDiv(e.divisao))}</td><td class="num">${e.potenciaTermica?.arrefecimento ? fmt(e.potenciaTermica.arrefecimento, 0) + ' W' : ''}</td><td class="num">${e.potenciaTermica?.aquecimento ? fmt(e.potenciaTermica.aquecimento, 0) + ' W' : ''}</td><td class="num">${e.potenciaEletrica ? fmt(e.potenciaEletrica, 0) + ' W' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Sem equipamentos.</td></tr>'}</tbody></table>
    <p class="nota">São classes de potência correntes, não modelos de uma marca. Confirma os valores na ficha técnica do aparelho que comprares.</p>
    <h3>Tubagens</h3><table class="tabela"><thead><tr><th>Tipo</th><th>De</th><th>Para</th><th>Diâmetro</th><th class="num">Comprimento</th><th>Nota</th></tr></thead><tbody>${tb.map((t) => { const n = (id) => { const e = eqs().find((x) => x.id === id); return e ? `${e.nome}, ${nomeDiv(e.divisao)}` : id; }; return `<tr><td>${esc(NOME_TB[t.tipo] || t.tipo)}</td><td>${esc(n(t.de))}</td><td>${esc(n(t.para))}</td><td>${esc(typeof t.diametro === 'number' ? 'Ø' + t.diametro + ' mm' : t.diametro)}</td><td class="num">${fmt(t.comprimento)} m</td><td><small>${esc(t.nota)}</small></td></tr>`; }).join('') || '<tr><td colspan="6" class="vazio">Sem tubagens.</td></tr>'}</tbody></table>`;
}

function vEletrica() {
  const ps = (est.doc.eletrico?.pontos || []).filter(eMeu), cs = est.doc.eletrico?.circuitos || [];
  const falta = ps.filter((p) => !p.circuito).length;
  return `<p class="seg2">⚠ A ligação a 230 V é feita por um eletricista certificado. O gás dos AC só pode ser mexido por um técnico certificado em gases fluorados.</p>
    <p>${ps.length ? `Potência máxima somada: <b>${fmt(est.doc.clima?.totais?.potenciaEletrica, 0)} W</b>. ${falta ? `${falta} ponto(s) à espera de circuito na app Eletricidade.` : 'Todos os pontos já têm circuito.'}` : ''}</p>
    <table class="tabela"><thead><tr><th>Ponto</th><th>Divisão</th><th class="num">Potência</th><th class="num">Corrente</th><th>Ligação sugerida</th><th>Circuito (Eletricidade)</th></tr></thead><tbody>${ps.map((p) => `<tr class="${p.circuito ? '' : 'falta'}"><td><b>${esc(p.nome)}</b>${p.nota ? `<br><small>${esc(p.nota)}</small>` : ''}</td><td>${esc(nomeDiv(p.divisao))}</td><td class="num">${fmt(p.potencia, 0)} W</td><td class="num">${fmt(p.correnteMax)} A</td><td>${p.dedicado ? `Circuito dedicado, ${disjuntorPara(p.correnteMax)} A` : 'Circuito partilhado'}</td><td>${p.circuito ? esc(cs.find((c) => c.id === p.circuito)?.nome || p.circuito) : '<span class="pill aviso">por atribuir</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Sem pontos elétricos.</td></tr>'}</tbody></table>
    <p class="nota">Ao gravar, estes pontos seguem para a app Eletricidade, que lhes atribui o circuito. A Climatização mantém essa escolha.</p>`;
}

function vMaterial() {
  const o = orcamento(est.doc);
  let g = null, h = '';
  for (const l of o.linhas) {
    if (l.grupo !== g) { g = l.grupo; h += `<tr class="grupo"><th colspan="5">${esc(g)}</th></tr>`; }
    h += `<tr><td>${esc(l.descricao)}</td><td class="num">${fmt(l.quantidade)}</td><td>${esc(l.unidade)}</td><td class="num"><input type="number" min="0" step="0.01" data-preco="${esc(l.codigo)}" value="${l.preco ?? ''}" placeholder="€" aria-label="Preço de ${esc(l.descricao)}"></td><td class="num">${eur(l.total)}</td></tr>`;
  }
  return `<div class="barra"><button data-a="csv">Exportar CSV</button><label>IVA (%)<input type="number" min="0" max="100" data-iva value="${o.iva}"></label></div>
    ${o.linhas.length ? `<table class="tabela material"><thead><tr><th>Artigo</th><th class="num">Quant.</th><th>Un.</th><th class="num">Preço s/ IVA</th><th class="num">Total</th></tr></thead><tbody>${h}
    <tr class="grupo"><th colspan="4">Subtotal</th><th class="num">${eur(o.subtotal)}</th></tr><tr><td colspan="4">IVA ${fmt(o.iva)} %</td><td class="num">${eur(o.valorIva)}</td></tr><tr class="grupo"><th colspan="4">Total</th><th class="num">${eur(o.total)}</th></tr></tbody></table>` : '<div class="vazio">Sem material.</div>'}
    ${o.semPreco ? `<p class="aviso-txt">O total está incompleto: ${o.semPreco} artigo(s) sem preço. Escreve os preços da loja; a app não os inventa.</p>` : ''}
    <p class="nota">Tubos e cabos já levam 10 % de folga. A lista segue também para a app Orçamento e obras.</p>`;
}

function vCasa() {
  const p = parametros(est.doc), v = est.doc.clima?.parametros || {};
  const num = (rot, k, passo, extra = '') => `<label>${rot}<input type="number" step="${passo}" data-par="${k}" value="${p[k] ?? ''}" ${extra}></label>`;
  const sel = (rot, k, o, vazio) => `<label>${rot}<select data-par="${k}" data-t="texto">${opcoes(o, v[k], vazio)}</select></label>`;
  const divs = Object.fromEntries(interiores().map((d) => [d.id, d.nome || d.id]));
  return `<div class="cartoes">
    <section class="cartao"><h3>Clima</h3><div class="lado">${num('Mínima de inverno (°C)', 'tExtInverno', 1)}${num('Máxima de verão (°C)', 'tExtVerao', 1)}</div>
      ${p.norteDaPlanta ? `<p class="nota">Norte a ${fmt(p.norte, 0)}°, vindo da app Planta.</p>` : num('Norte na planta (graus a partir de cima, para a direita)', 'norte', 5)}${num('Margem de segurança (%)', 'margem', 5, 'min="0" max="50"')}
      <p class="nota">Usa as temperaturas de um dia mau, mas normal, na tua zona; os valores de partida são só um exemplo.</p></section>
    <section class="cartao"><h3>Construção</h3>${sel('Isolamento', 'isolamento', ISOLAMENTO)}${sel('Janelas', 'janelas', JANELAS)}${sel('Proteção do sol', 'sombra', SOMBRA)}${num('Renovações de ar (por hora)', 'renovacoes', 0.1, 'min="0"')}</section>
    <section class="cartao"><h3>Sistema</h3>${sel('Sistema da casa', 'sistema', SISTEMAS)}${sel('Água aquecida por', 'fonteAgua', { bomba_calor: 'Bomba de calor', caldeira: 'Caldeira' })}${sel('Temperatura da água', 'tempAgua', { baixa: 'Baixa (cerca de 45 °C)', alta: 'Alta (cerca de 70 °C)' })}${num('Piso radiante (W/m²)', 'pisoRadianteWm2', 5, 'min="30" max="100"')}</section>
    <section class="cartao"><h3>Onde ficam</h3>${sel('Caldeira ou bomba de calor', 'geradorDivisao', divs, 'Automático')}${sel('Central de VMC', 'vmcDivisao', divs, 'Automático')}
      ${[...new Set(interiores().map((d) => d.piso || ''))].map((s) => `<label>Coletor${s ? ' de ' + esc(s) : ''}<select data-coletor="${esc(s)}">${opcoes(Object.fromEntries(interiores().filter((d) => (d.piso || '') === s).map((d) => [d.id, d.nome || d.id])), v.coletorDivisao?.[s], 'Automático')}</select></label>`).join('')}</section></div>
    <p class="nota">As contas são um método simplificado para escolher equipamentos em casa. Não substituem o projeto de um técnico nem o certificado energético. As águas quentes sanitárias não estão incluídas.</p>`;
}

function vHA() {
  const h = est.ha;
  const linhas = est.calc ? interiores().map((d) => {
    const c = est.calc.detalhes.get(d.id).cfg, st = sensor(c.sensores.temperatura), sh = sensor(c.sensores.humidade);
    const op = (tipo) => { const atual = c.sensores[tipo], l = (h.lista || []).filter((s) => s.tipo === tipo), o = Object.fromEntries(l.map((s) => [s.id, s.nome])); if (atual && !o[atual]) o[atual] = atual; return `<select data-sensor="${tipo}" data-id="${esc(d.id)}" aria-label="Sensor de ${tipo} de ${esc(d.nome || d.id)}">${opcoes(o, atual, '—')}</select>`; };
    const notas = [];
    if (sh?.valor > 65) notas.push('Humidade alta: pondera extrator, VMC ou desumidificador.');
    if (sh?.valor != null && sh.valor < 35) notas.push('Ar muito seco.');
    if (st?.valor != null && c.climatizar && st.valor < c.tInverno - 2) notas.push(`Abaixo dos ${fmt(c.tInverno)} °C pretendidos no inverno.`);
    if (st?.valor != null && c.climatizar && c.tVerao != null && st.valor > c.tVerao + 2) notas.push(`Acima dos ${fmt(c.tVerao)} °C pretendidos no verão.`);
    return `<tr><td><b>${esc(d.nome || d.id)}</b></td><td>${op('temperatura')}</td><td class="num">${st ? (st.valor == null ? 'sem leitura' : fmt(st.valor) + ' °C') : ''}</td><td>${op('humidade')}</td><td class="num">${sh ? (sh.valor == null ? 'sem leitura' : fmt(sh.valor, 0) + ' %') : ''}</td><td><small>${esc(notas.join(' '))}</small></td></tr>`;
  }).join('') : '';
  return `<section class="cartao larga"><h3>Ligação ao Home Assistant</h3><div class="lado"><label class="grande">Endereço<input type="url" id="ha-url" value="${esc(h.url)}" placeholder="http://homeassistant.local:8123"></label><label class="grande">Token de acesso de longa duração<input type="password" id="ha-token" autocomplete="off" placeholder="${h.temToken ? 'guardado; escreve só para mudar' : 'Perfil → Segurança, no Home Assistant'}"></label></div>
    <div class="botoes"><button class="primario" data-a="ha-ligar">Guardar e ler</button><button data-a="ha-ler" ${h.temToken ? '' : 'disabled'}>Ler agora</button><button data-a="ha-sugerir" ${h.lista ? '' : 'disabled'}>Associar sensores pelo nome</button>${h.temToken ? '<button data-a="ha-esquecer">Esquecer token</button>' : ''}</div>
    ${h.erro ? `<p class="aviso-txt">${esc(h.erro)}</p>` : ''}${h.quando ? `<p class="sub">${h.lista.length} sensores, lidos às ${h.quando.toLocaleTimeString('pt-PT')}.</p>` : ''}
    <p class="nota">A app só lê; não comanda nada. O endereço e o token ficam neste aparelho e não vão para o casa.json.${PLAT === 'browser' ? ' No browser, o Home Assistant tem de permitir este endereço em cors_allowed_origins.' : ''}</p></section>
    <table class="tabela"><thead><tr><th>Divisão</th><th>Temperatura</th><th></th><th>Humidade</th><th></th><th></th></tr></thead><tbody>${linhas}</tbody></table>`;
}

async function lerHA() {
  try { est.ha.lista = await HA.sensores(); est.ha.quando = new Date(); est.ha.erro = ''; } catch (e) { est.ha.erro = 'Não consegui ler: ' + texErro(e); }
  if (!document.activeElement?.matches?.('input,select') && !arrasto) render();
}
setInterval(() => { if (est.ha.temToken && est.ha.lista && !document.hidden) lerHA(); }, 60000);

// ------------------------------------------------------------------ ecrã

const SEP = { planta: 'Planta', divisoes: 'Divisões', equipamentos: 'Equipamentos', eletrica: 'Elétrica', material: 'Material e orçamento', casa: 'Casa', ha: 'Home Assistant' };

function renderTopo() {
  const h = $('header'); if (!h) return;
  const p = porGravar();
  h.innerHTML = `<div class="marca">Climatização <small>${VERSAO}</small></div><div class="ficheiro">${esc(est.destino?.descricao || 'Nenhum ficheiro aberto')}${est.doc ? ` <span class="pill">revisão ${esc(est.disco.revisao)}</span>` : ''}${est.soLeitura ? '<span class="pill erro">só leitura</span>' : est.aGravar ? '<span class="pill">a gravar…</span>' : p ? '<span class="pill aviso">por gravar</span>' : est.doc ? '<span class="pill ok">gravado</span>' : ''}</div>
    <div class="botoes">${PLAT === 'windows' ? '<button data-a="outro">Outro ficheiro…</button>' : `<button data-a="escolher">${PLAT === 'android' ? 'Importar…' : 'Abrir casa.json…'}</button>`}${est.destino && !est.destino.importado ? '<button data-a="recarregar">Voltar a ler</button>' : ''}${est.destino?.partilhar ? '<button data-a="partilhar">Partilhar</button>' : ''}
    <button class="primario" data-a="gravar" ${p && !est.aGravar ? '' : 'disabled'}>Gravar</button><label class="auto"><input type="checkbox" data-auto ${est.auto ? 'checked' : ''}> gravar sozinho</label></div>`;
}
function renderMensagens() {
  const m = $('#mensagens'); if (!m) return;
  est.mensagens = est.mensagens.filter((x) => Date.now() - x.t < (x.nivel === 'erro' ? 30000 : 8500));
  m.innerHTML = est.mensagens.map((x) => `<div class="msg ${x.nivel}">${esc(x.texto)}</div>`).join('');
}

function render() {
  if (!$('main')) document.body.innerHTML = '<header></header><div id="avisos-leitura"></div><div id="lig-el"></div><main></main><div id="mensagens" role="status" aria-live="polite"></div>';
  const rolar = [...document.querySelectorAll('.vista,.painel')].map((e) => e.scrollTop);
  renderTopo(); renderMensagens();
  $('#avisos-leitura').innerHTML = est.avisosLeitura.map((t) => `<div>${esc(t)}</div>`).join('');
  if (!est.doc) { $('#lig-el').innerHTML = ''; $('main').innerHTML = `<div class="inicio"><h2>Climatização da casa</h2><p>Abre o casa.json partilhado para começar. As divisões vêm da app Planta.</p></div>`; return; }
  const av = (est.calc?.avisos || []).filter((a) => a.nivel !== 'info').length;
  const corpo = { planta: () => `<div class="barra">${pisos().length > 1 ? `<label>Piso<select data-piso><option value="">Todos</option>${pisos().map((p) => `<option ${p === est.piso ? 'selected' : ''} value="${esc(p)}">${esc(p || 'sem piso')}</option>`).join('')}</select></label>` : ''}</div><div class="planta-wrap"><div class="planta">${planta()}</div><aside class="painel">${painel()}</aside></div>`, divisoes: vDivisoes, equipamentos: vEquipamentos, eletrica: vEletrica, material: vMaterial, casa: vCasa, ha: vHA }[est.separador];
  $('main').innerHTML = `<nav class="tabs">${Object.entries(SEP).map(([k, n]) => `<button data-sep="${k}" class="${k === est.separador ? 'ativo' : ''}">${n}${k === 'divisoes' && av ? ` <span class="n aviso">${av}</span>` : ''}</button>`).join('')}</nav><div class="vista">${corpo()}</div>`;
  [...document.querySelectorAll('.vista,.painel')].forEach((e, i) => { e.scrollTop = rolar[i] || 0; });
  avisoLigacoes();
}

function avisoLigacoes() {
  const alvo = $('#lig-el'); alvo.innerHTML = '';
  if (est.soLeitura) return;
  const nov = novidades(est.alt.ligacoes ? { ...est.disco, ligacoes: est.doc.ligacoes } : est.disco, APP);
  const visto = (apps) => mudar((a) => { marcarVisto(est.doc, APP, { referencia: est.disco, fontesApps: apps }); a.ligacoes = true; });
  mostrarAviso(alvo, nov, {
    // O cálculo já está feito com as divisões novas; Atualizar grava-o e marca como visto.
    atualizar: async (apps) => { visto(apps); await gravar(); },
    ignorar: visto,
    responder: (p, estado, texto) => mudar((a) => { responder(est.doc, p.id, APP, estado, texto); a.ligacoes = true; }),
  });
}

// ------------------------------------------------------------------ eventos

const ACOES = {
  gravar, recarregar: () => recarregar(), partilhar: async () => { if (porGravar()) await gravar(); await est.destino.partilhar(); },
  outro: async () => { const c = await escolherCaminho(est.destino?.caminho); if (c && confirmarSaida()) abrir(abrirDestino(c)); },
  escolher: async () => { try { const d = await escolherFicheiro(); if (d && confirmarSaida()) abrir(d); } catch (e) { if (e.name !== 'AbortError') msg(e.message, 'erro'); } },
  fechar: () => { est.sel = null; render(); },
  'auto-pos': (b) => mudar((a) => { a.pos[b.dataset.id] = null; }),
  'ext-auto': (b) => mudar((a) => { (a.div[b.dataset.id] ??= {}).paredesExteriores = null; }),
  csv: async () => { const n = await exportar('climatizacao-orcamento.csv', csv(est.doc)); msg('Exportado: ' + n, 'ok'); },
  'ha-ligar': async () => { try { const c = await HA.guardar($('#ha-url').value.trim(), $('#ha-token').value.trim()); Object.assign(est.ha, c); document.activeElement?.blur(); if (c.temToken) await lerHA(); else { est.ha.erro = 'Falta o token.'; render(); } } catch (e) { est.ha.erro = texErro(e); render(); } },
  'ha-ler': lerHA,
  'ha-esquecer': async () => { await HA.guardar('', ''); est.ha = { url: '', temToken: false, lista: null, quando: null, erro: '' }; render(); },
  'ha-sugerir': () => {
    let n = 0;
    mudar((a) => { for (const d of interiores()) { const s = { ...est.calc.detalhes.get(d.id).cfg.sensores }; let m = false; for (const t of ['temperatura', 'humidade']) if (!s[t]) { const x = HA.sugerir(d, t, est.ha.lista); if (x) { s[t] = x; m = true; n++; } } if (m) (a.div[d.id] ??= {}).sensores = s; } });
    msg(n ? `Associei ${n} sensor(es). Confirma-os na tabela.` : 'Não encontrei sensores com o nome das divisões. Escolhe-os na tabela.', n ? 'ok' : 'aviso');
  },
};
const confirmarSaida = () => !haAlteracoes(est.alt) || window.confirm('Há alterações por gravar que se vão perder. Continuar?');

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (b?.dataset.sep) { est.separador = b.dataset.sep; render(); return; }
  if (b?.dataset.a) { Promise.resolve(ACOES[b.dataset.a]?.(b)).catch((e) => msg(texErro(e), 'erro')); return; }
  const r = ev.target.closest('[data-ir],[data-eq-ir]');
  if (r) irPara(r);
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches?.('[data-ir],[data-eq-ir]')) irPara(ev.target); });
function irPara(r) {
  if (r.dataset.ir) est.sel = { tipo: 'div', id: r.dataset.ir };
  else { est.sel = { tipo: 'eq', id: r.dataset.eqIr }; est.separador = 'planta'; est.piso = ''; }
  render();
}
document.addEventListener('toggle', (ev) => { if (ev.target.matches?.('[data-det]')) est.detalhe = ev.target.open; }, true);

const numero = (i) => { if (i.value.trim() === '') return null; const n = Number(i.value); return Number.isFinite(n) ? n : null; };
const LIMITES = { tInverno: [5, 28], tVerao: [16, 32], tExtInverno: [-25, 20], tExtVerao: [15, 50], renovacoes: [0, 10], ocupantes: [0, 30], ganhos: [0, 200], margem: [0, 50], pisoRadianteWm2: [30, 100], norte: [-360, 360] };
function lerNumero(i, k) {
  const n = numero(i), l = LIMITES[k];
  if (n != null && l && (n < l[0] || n > l[1])) { msg(`Valor fora do normal: tem de estar entre ${l[0]} e ${l[1]}.`, 'erro'); render(); return undefined; }
  return n;
}
document.addEventListener('change', (ev) => {
  const i = ev.target, s = i.dataset;
  if (!s) return;
  if ('auto' in s) { est.auto = i.checked; localStorage.setItem('climatizacao.auto', i.checked ? '1' : '0'); if (i.checked && haAlteracoes(est.alt)) agendar(); else if (!i.checked) clearTimeout(temporizador); return; }
  if ('piso' in s) { est.piso = i.value; render(); return; }
  if (s.dv) {
    let v;
    if (i.type === 'checkbox') v = i.checked;
    else if (s.t === 'bool') v = i.value === '' ? null : i.value === 'true';
    else if (i.type === 'number') { v = lerNumero(i, s.dv); if (v === undefined) return; if (v == null && ['tInverno', 'ocupantes', 'ganhos'].includes(s.dv)) { msg('Este valor não pode ficar vazio.', 'erro'); render(); return; } } else v = i.value || null;
    mudar((a) => {
      const c = (a.div[s.id] ??= {}); c[s.dv] = v;
      if (s.dv === 'uso') { const u = USOS[v]; Object.assign(c, { ocupantes: u.ocupantes, ganhos: u.ganhos, tInverno: u.tInverno, tVerao: u.tVerao, climatizar: u.climatizar !== false, sistema: u.sistema || null }); }
    });
  } else if (s.ext) mudar((a) => {
    const at = est.calc.detalhes.get(s.id).exteriores.filter((x) => x.fracao > 0).map((x) => x.parede.id);
    (a.div[s.id] ??= {}).paredesExteriores = i.checked ? [...at, s.ext] : at.filter((x) => x !== s.ext);
  });
  else if (s.sensor) mudar((a) => { (a.div[s.id] ??= {}).sensores = { ...est.calc.detalhes.get(s.id).cfg.sensores, [s.sensor]: i.value || null }; });
  else if ('coletor' in s) mudar((a) => { a.param.coletorDivisao = { ...(a.param.coletorDivisao || {}), [s.coletor]: i.value || null }; });
  else if (s.par) { const v = s.t === 'texto' ? i.value || null : lerNumero(i, s.par); if (v === undefined) return; if (v == null && s.t !== 'texto') { msg('Este valor não pode ficar vazio.', 'erro'); render(); return; } mudar((a) => { a.param[s.par] = v; }); }
  else if (s.preco) { const v = numero(i); if (v != null && v < 0) { render(); return; } mudar((a) => { a.precos[s.preco] = v; }); }
  else if ('iva' in s) { const v = numero(i); if (v == null || v < 0 || v > 100) { render(); return; } mudar((a) => { a.iva = v; }); }
  else if (s.z) { const e = eqs().find((x) => x.id === s.z), v = numero(i), pd = +divisaoDe(est.doc, e.divisao)?.peDireito || 2600; if (v == null || v < 0 || v > pd) { msg(`A altura tem de estar entre 0 e ${pd} mm.`, 'erro'); render(); return; } mover(e, { ...posDe(e), pos: { ...e.pos, z: v } }); }
});

const posDe = (e) => ({ divisao: e.divisao, parede: e.parede, distancia: e.distancia, pos: e.pos, rotacao: e.rotacao });
const mover = (e, p) => mudar((a) => { a.pos[e.id] = p; });

let arrasto = null;
const noSvg = (ev) => { const v = $('#planta'); return new DOMPoint(ev.clientX, ev.clientY).matrixTransform(v.getScreenCTM().inverse()); };
document.addEventListener('pointerdown', (ev) => {
  const g = ev.target.closest?.('#planta [data-eq]');
  if (g) { ev.preventDefault(); arrasto = { g, e: eqs().find((x) => x.id === g.dataset.eq), p0: noSvg(ev), mexeu: false, id: ev.pointerId }; return; }
  const d = ev.target.closest?.('#planta [data-div]');
  if (d) { est.sel = { tipo: 'div', id: d.dataset.div }; render(); }
});
document.addEventListener('pointermove', (ev) => {
  if (!arrasto || ev.pointerId !== arrasto.id) return;
  const p = noSvg(ev), dx = p.x - arrasto.p0.x, dy = p.y - arrasto.p0.y;
  if (!arrasto.mexeu && Math.hypot(dx, dy) < 80) return;
  arrasto.mexeu = true;
  const c = canto(divisaoDe(est.doc, arrasto.e.divisao));
  arrasto.g.setAttribute('transform', `translate(${c.x + arrasto.e.pos.x + dx} ${c.y + arrasto.e.pos.y + dy})`);
});
document.addEventListener('pointercancel', () => { if (arrasto) { arrasto = null; render(); } });
document.addEventListener('pointerup', (ev) => {
  if (!arrasto || ev.pointerId !== arrasto.id) return;
  const { e, p0, mexeu } = arrasto; arrasto = null;
  est.sel = { tipo: 'eq', id: e.id };
  if (!mexeu || est.soLeitura) { render(); return; }
  const p = noSvg(ev), d = divisaoDe(est.doc, e.divisao), c = canto(d);
  const x = Math.round(e.pos.x + p.x - p0.x), y = Math.round(e.pos.y + p.y - p0.y);
  if (NA_PAREDE(e.tipo)) {
    // Coletor e caldeira podem mudar de divisão; os outros servem a divisão onde estão.
    const alvo = ['coletor', 'caldeira'].includes(e.tipo) ? interiores().filter((o) => (o.piso || '') === (d.piso || '')) : [d];
    let m = null;
    for (const o of alvo) for (const w of paredes(o)) { const r = distParede(w, c.x + x - canto(o).x, c.y + y - canto(o).y); const f = dentro(o.contorno, c.x + x - canto(o).x, c.y + y - canto(o).y) ? 0 : 200; if (!m || r.d + f < m.d) m = { d: r.d + f, t: r.t, o, w }; }
    mover(e, { divisao: m.o.id, parede: m.w.id, distancia: Math.round(m.t - e.dim.l / 2), pos: { x, y, z: e.pos.z } });
  } else if (FORA.has(e.tipo)) {
    const X = c.x + x, Y = c.y + y;
    if (interiores().some((o) => dentro(o.contorno, X - canto(o).x, Y - canto(o).y))) { msg('A unidade exterior tem de ficar fora das divisões interiores.', 'erro'); render(); return; }
    mover(e, { ...posDe(e), pos: { x, y, z: e.pos.z } });
  } else if (!dentro(d.contorno, x, y)) { msg('Tem de ficar dentro da divisão.', 'erro'); render(); } else mover(e, { ...posDe(e), pos: { x, y, z: e.pos.z } });
});
window.addEventListener('beforeunload', (ev) => { if (PLAT === 'browser' && haAlteracoes(est.alt)) { ev.preventDefault(); ev.returnValue = ''; } });

// Android: ao sair da app grava logo o que falta.
document.addEventListener('visibilitychange', () => { if (document.hidden && est.auto && haAlteracoes(est.alt) && est.destino?.podeGravar) gravar(); });
window.casaFS?.aoFechar?.(async () => {
  document.activeElement?.blur();
  if (est.auto && haAlteracoes(est.alt) && !est.soLeitura) await gravar();
  return { porGravar: haAlteracoes(est.alt), motivo: est.mensagens.find((m) => m.nivel === 'erro')?.texto || '' };
});

// ------------------------------------------------------------------ arranque

(async () => {
  render();
  try { Object.assign(est.ha, await HA.config()); } catch { /* sem configuração */ }
  await abrir(abrirDestino(PLAT === 'windows' ? localStorage.getItem('climatizacao.caminho') : undefined));
  if (est.ha.temToken) lerHA();
})();

// Interface do Orçamento e obras.
import * as N from './nucleo.js';
import { disco, abrirFicheiro, guardarFicheiro } from './ficheiros.js';
import { gerarPDF } from './pdf.js';
import { novidades, mostrarAviso, marcarVisto, aoGravar } from './ligacoes.js';

const E = {
  casa: null, textoCasa: null, soLeitura: false, aviso: null, caminho: null, mtime: null,
  dados: N.dadosVazios(), sujo: false, aba: 'material', estado: '', erro: null,
  filtro: { obra: '', divisao: '', texto: '', semPreco: false, ocultarComprados: false },
};
const LS_CASA = 'orcamento.casa';
const LS_DADOS = 'orcamento.dados';

const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel) => document.querySelector(sel);

// ---------- carregar e gravar ----------

function aplicarCasa(texto, { manterDados = false } = {}) {
  const r = N.lerCasa(texto);
  E.casa = r.casa; E.textoCasa = texto; E.soLeitura = r.soLeitura; E.aviso = r.aviso; E.erro = null;
  if (!manterDados) {
    E.vistosLig = null; // o que esta app já viu (CASA-FORMATO.md §6), por gravar
    E.dados = N.meusDados(r.casa);
    E.dados._revisaoLida = E.dados.revisaoPropria ?? 0;
    E.sujo = false;
  }
}

async function carregar({ silencioso = false } = {}) {
  try {
    if (disco) {
      const r = await disco.ler();
      E.caminho = r.caminho; E.mtime = r.mtime;
      aplicarCasa(r.texto, { manterDados: E.sujo });
      if (!silencioso) E.estado = `Lido: revisão ${E.casa.revisao ?? '?'}, por ${E.casa.atualizadoPor ?? '?'}`;
    } else {
      const t = localStorage.getItem(LS_CASA);
      if (t) {
        aplicarCasa(t);
        const d = localStorage.getItem(LS_DADOS);
        if (d) { E.dados = JSON.parse(d); E.sujo = !!E.dados._sujo; delete E.dados._sujo; }
      }
    }
  } catch (e) {
    E.erro = disco ? `Não consegui ler ${E.caminho ?? (await disco.caminho())}: ${e.message}` : e.message;
  }
  render();
}

async function abrirOutro() {
  if (disco) {
    if (E.sujo) await gravar();
    const p = await disco.escolher();
    if (p) { E.sujo = false; await carregar(); }
    return;
  }
  const f = await abrirFicheiro();
  if (!f) return;
  try {
    aplicarCasa(f.texto);
    localStorage.setItem(LS_CASA, f.texto);
    guardarLocal();
    E.estado = `Aberto ${f.nome}: revisão ${E.casa.revisao ?? '?'}`;
  } catch (e) { alert(e.message); }
  render();
}

function guardarLocal() {
  try { localStorage.setItem(LS_DADOS, JSON.stringify({ ...E.dados, _sujo: E.sujo })); } catch { /* cheio */ }
}

let temporizador = null;
function mudou() {
  E.sujo = true;
  guardarLocal();
  render();
  if (disco && !E.soLeitura) { clearTimeout(temporizador); temporizador = setTimeout(gravar, 1500); }
}

let aGravar = false;
async function gravar() {
  if (E.soLeitura || !E.casa || aGravar) return;
  clearTimeout(temporizador);
  aGravar = true;
  try {
    if (disco) {
      const r = await disco.ler(); // voltar a ler o disco antes de gravar
      const f = ligar(N.fundirParaGravar(r.texto, E.dados), r.texto);
      E.mtime = await disco.gravar(f.texto);
      aplicarCasa(f.texto);
      E.estado = `Gravado às ${new Date().toLocaleTimeString('pt-PT')} (revisão ${f.casa.revisao})` + (f.conflito ? ' · juntei com alterações de outra cópia desta app' : '');
    } else {
      const f = ligar(N.fundirParaGravar(E.textoCasa, E.dados), E.textoCasa);
      aplicarCasa(f.texto);
      localStorage.setItem(LS_CASA, f.texto);
      guardarLocal();
      const onde = await guardarFicheiro('casa.json', f.texto, { mime: 'application/json' });
      E.estado = `Guardado ${onde} (revisão ${f.casa.revisao}). Copia-o para Z:\\Claude\\Casa para as outras apps o verem.`;
    }
  } catch (e) {
    E.estado = 'Erro ao gravar: ' + e.message;
    alert('Não gravei: ' + e.message);
  } finally { aGravar = false; }
  render();
}

// ---------- comunicação com as outras apps (CASA-FORMATO.md §6) ----------
function memoriaLig() {
  if (!E.casa) return null;
  if (!E.vistosLig) return E.casa;
  const l = E.casa.ligacoes || {};
  return { ...E.casa, ligacoes: { ...l, apps: { ...(l.apps || {}), [N.APP]: E.vistosLig } } };
}
function ligar(f, textoDisco) {
  const disco = JSON.parse(textoDisco);
  aoGravar(f.casa, N.APP, { disco, memoria: memoriaLig() || disco, versao: N.VERSAO_APP, pedidos: [] });
  f.texto = JSON.stringify(f.casa, null, 2) + '\n';
  return f;
}
function avisoLig() {
  const alvo = document.getElementById('lig'); const C = memoriaLig(); if (!alvo || !C) return;
  const visto = (apps) => { const c = structuredClone(C); marcarVisto(c, N.APP, { referencia: E.casa, fontesApps: apps }); E.vistosLig = c.ligacoes.apps[N.APP]; };
  mostrarAviso(alvo, novidades(C, N.APP), {
    atualizar: (apps) => { visto(apps); E.estado = 'As quantidades e as tarefas já estão calculadas com o que as outras apps gravaram. Confira os itens novos sem preço.'; E.filtro.semPreco = true; E.aba = 'material'; mudou(); },
    ignorar: (apps) => { visto(apps); mudou(); },
  });
}

// No .exe, vê se outra app gravou o casa.json e volta a ler (as alterações desta app mantêm-se).
async function vigiar() {
  if (!disco || aGravar) return;
  const m = await disco.mtime();
  if (m && E.mtime && m !== E.mtime) {
    await carregar({ silencioso: true });
    E.estado = `Atualizado: ${E.casa?.atualizadoPor ?? 'outra app'} gravou a revisão ${E.casa?.revisao ?? '?'}`;
    render();
  }
}

// ---------- ações ----------

const D = () => E.dados;
const acoes = {
  aba: (el) => { E.aba = el.dataset.v; render(); },
  gravar: () => gravar(),
  recarregar: () => { if (!E.sujo || confirm('Há alterações por gravar. Descartar e voltar a ler o ficheiro?')) { E.sujo = false; carregar(); } },
  abrir: () => abrirOutro(),
  addLoja: async () => {
    const nome = await pedirTexto('Nome da loja (ex.: Leroy Merlin, IKEA, AKI)');
    if (!nome?.trim()) return;
    D().lojas.push({ id: N.novoId('loja'), nome: nome.trim() });
    mudou();
  },
  renomearLoja: async (el) => {
    const l = D().lojas.find((x) => x.id === el.dataset.id);
    const nome = await pedirTexto('Novo nome da loja', l?.nome);
    if (l && nome?.trim()) { l.nome = nome.trim(); mudou(); }
  },
  apagarLoja: (el) => {
    const id = el.dataset.id;
    const l = D().lojas.find((x) => x.id === id);
    if (!l || !confirm(`Apagar a loja "${l.nome}" e os preços que tem?`)) return;
    D().lojas = D().lojas.filter((x) => x.id !== id);
    for (const k in D().precos) delete D().precos[k][id];
    for (const k in D().escolha) if (D().escolha[k] === id) delete D().escolha[k];
    (D()._apagados ??= []).push(id);
    mudou();
  },
  addExtra: () => {
    const f = $('#formExtra');
    const nome = f.nome.value.trim();
    if (!nome) { alert('Escreve o nome do item.'); return; }
    D().extras.push({ id: N.novoId('x'), nome, obra: f.obra.value, divisao: f.divisao.value || null, unidade: f.unidade.value.trim() || 'un', quantidade: f.quantidade.value });
    mudou();
  },
  apagarExtra: (el) => {
    const id = el.dataset.id;
    if (!confirm('Apagar este item?')) return;
    D().extras = D().extras.filter((x) => x.id !== id);
    (D()._apagados ??= []).push(id);
    mudou();
  },
  addTarefa: () => {
    const f = $('#formTarefa');
    const nome = f.nome.value.trim();
    if (!nome) { alert('Escreve o nome da tarefa.'); return; }
    D().tarefasExtra.push({ id: N.novoId('t'), nome, fase: f.fase.value, divisao: f.divisao.value || null });
    mudou();
  },
  apagarTarefa: (el) => {
    const id = el.dataset.id;
    if (!confirm('Apagar esta tarefa?')) return;
    D().tarefasExtra = D().tarefasExtra.filter((x) => x.id !== id);
    delete D().tarefas[`tx:${id}`];
    (D()._apagados ??= []).push(id);
    mudou();
  },
  csv: async () => { const n = await guardarFicheiro(nomeFich('Lista de compras', 'csv'), N.csvCompras(E.casa, D()), { mime: 'text/csv' }); if (n) toast('Guardado ' + n); },
  pdf: async () => { const n = await guardarFicheiro(nomeFich('Orçamento e obras', 'pdf'), gerarPDF(E.casa, D()), { b64: true, mime: 'application/pdf' }); if (n) toast('Guardado ' + n); },
  pdfCompras: async () => { const n = await guardarFicheiro(nomeFich('Lista de compras', 'pdf'), gerarPDF(E.casa, D(), { soCompras: true }), { b64: true, mime: 'application/pdf' }); if (n) toast('Guardado ' + n); },
};
const nomeFich = (base, ext) => `${base} ${new Date().toISOString().slice(0, 10)}.${ext}`;

function numInput(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

// alterações nos campos (change: ao sair do campo ou Enter)
function aoMudar(ev) {
  const el = ev.target;
  const k = el.dataset.k;
  if (el.closest('.filtros')) {
    E.filtro[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    render();
    return;
  }
  if (!k) return;
  const d = D();
  if (el.dataset.c === 'preco') {
    const n = numInput(el.value);
    if (Number.isNaN(n)) { alert('Preço inválido. Usa só números, por exemplo 12,50.'); render(); return; }
    d.precos[k] ??= {};
    if (n == null) delete d.precos[k][el.dataset.loja];
    else d.precos[k][el.dataset.loja] = { preco: n, data: new Date().toISOString().slice(0, 10) };
    if (!Object.keys(d.precos[k]).length) delete d.precos[k];
  } else if (el.dataset.c === 'escolha') {
    if (el.value) d.escolha[k] = el.value; else delete d.escolha[k];
  } else if (el.dataset.c === 'qtd') {
    const n = numInput(el.value);
    if (Number.isNaN(n)) { alert('Quantidade inválida.'); render(); return; }
    d.ajustes[k] = { ...(d.ajustes[k] ?? {}), quantidade: n };
    if (n == null) delete d.ajustes[k].quantidade;
  } else if (el.dataset.c === 'comprado' || el.dataset.c === 'excluido') {
    d.ajustes[k] = { ...(d.ajustes[k] ?? {}), [el.dataset.c]: el.checked };
  } else if (el.dataset.c === 'estado') {
    const t = N.gerarTarefas(E.casa, d).find((x) => x.id === k);
    if (el.value !== 'por_fazer' && t?.bloqueadaPor.length
      && !confirm(`Atenção à ordem das obras. Ainda falta acabar:\n\n• ${t.bloqueadaPor.join('\n• ')}\n\nMarcar "${N.ESTADOS[el.value]}" mesmo assim?`)) { render(); return; }
    d.tarefas[k] = { ...(d.tarefas[k] ?? {}), estado: el.value };
    if (el.value === 'em_curso' && !d.tarefas[k].inicio) d.tarefas[k].inicio = hoje();
    if (el.value === 'feito' && !d.tarefas[k].fim) d.tarefas[k].fim = hoje();
  } else if (['inicio', 'fim', 'nota'].includes(el.dataset.c)) {
    d.tarefas[k] = { ...(d.tarefas[k] ?? {}), [el.dataset.c]: el.value };
  } else return;
  for (const a of Object.keys(d.ajustes)) if (!Object.values(d.ajustes[a]).some((v) => v != null && v !== false)) delete d.ajustes[a];
  mudou();
}
const hoje = () => new Date().toISOString().slice(0, 10);

// o Electron não tem window.prompt: caixa própria
function pedirTexto(pergunta, valor = '') {
  return new Promise((resolve) => {
    const fundo = document.createElement('div');
    fundo.className = 'modal';
    fundo.innerHTML = `<form><label>${h(pergunta)}<input name="v" value="${h(valor)}"></label><div><button type="button" data-x="0">Cancelar</button> <button class="prim" type="submit">OK</button></div></form>`;
    const fim = (v) => { fundo.remove(); resolve(v); };
    fundo.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); fim(fundo.querySelector('input').value); };
    fundo.querySelector('[data-x]').onclick = () => fim(null);
    fundo.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fim(null); ev.stopPropagation(); });
    fundo.addEventListener('change', (ev) => ev.stopPropagation());
    fundo.addEventListener('click', (ev) => ev.stopPropagation());
    document.body.appendChild(fundo);
    fundo.querySelector('input').select();
  });
}

function toast(t) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = t;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// ---------- desenho ----------

function render() {
  const app = $('#app');
  const foco = document.activeElement?.id;
  if (!E.casa) { app.innerHTML = ecraInicial(); return; }
  const r = N.calcular(E.casa, D());
  const tarefas = N.gerarTarefas(E.casa, D());
  app.innerHTML = `
  <header>
    <div class="titulo"><b>Orçamento e obras</b> <span class="ver">${N.VERSAO_APP}</span>
      <span class="fich" title="${h(E.caminho ?? '')}">${h(E.caminho ?? 'cópia local do casa.json')} · rev. ${h(E.casa.revisao ?? '?')} · ${h(E.casa.atualizadoPor ?? '')}</span></div>
    <div class="botoes">
      <button data-a="abrir">${disco ? 'Outro ficheiro…' : 'Abrir casa.json…'}</button>
      ${disco ? '<button data-a="recarregar">Voltar a ler</button>' : ''}
      <button data-a="gravar" class="${E.sujo ? 'prim' : ''}" ${E.soLeitura ? 'disabled' : ''}>${E.sujo ? 'Gravar' : 'Gravado'}</button>
      <button data-a="csv">Lista de compras (CSV)</button>
      <button data-a="pdfCompras">Lista de compras (PDF)</button>
      <button data-a="pdf">PDF completo</button>
    </div>
  </header>
  ${E.aviso ? `<div class="aviso">${h(E.aviso)}</div>` : ''}
  <div id="lig"></div>
  <div class="resumo">
    <div><small>Total</small><b>${N.euro(r.totais.total)}</b></div>
    <div><small>Comprado</small><b>${N.euro(r.totais.comprado)}</b></div>
    <div><small>Por comprar</small><b>${N.euro(r.totais.porComprar)}</b></div>
    <div class="${r.totais.semPreco ? 'alerta' : ''}"><small>Itens sem preço</small><b>${r.totais.semPreco}</b></div>
    <div class="${r.totais.semQuantidade ? 'alerta' : ''}"><small>Sem quantidade</small><b>${r.totais.semQuantidade}</b></div>
    <div><small>Tarefas feitas</small><b>${tarefas.filter((t) => t.estado === 'feito').length}/${tarefas.length}</b></div>
  </div>
  <nav>${[['material', 'Material e preços'], ['totais', 'Totais'], ['tarefas', 'Tarefas'], ['compras', 'Lista de compras'], ['lojas', 'Lojas']]
    .map(([v, t]) => `<button data-a="aba" data-v="${v}" class="${E.aba === v ? 'ativa' : ''}">${t}</button>`).join('')}</nav>
  <main>${({ material: abaMaterial, totais: abaTotais, tarefas: abaTarefas, compras: abaCompras, lojas: abaLojas })[E.aba](r, tarefas)}</main>
  <footer>${h(E.estado)}</footer>`;
  avisoLig();
  if (foco) document.getElementById(foco)?.focus();
}

function ecraInicial() {
  return `<div class="inicio">
    <h1>Orçamento e obras</h1>
    <p>Junta o material da Planta, Mobila, Decorador, Eletricidade e Canalização a partir do <code>casa.json</code>.</p>
    ${E.erro ? `<div class="aviso">${h(E.erro)}</div>` : ''}
    <button class="prim" data-a="abrir">${disco ? 'Escolher o casa.json…' : 'Abrir casa.json…'}</button>
    ${disco ? '<button data-a="recarregar">Tentar outra vez</button>' : '<p><small>No telemóvel abre uma cópia do casa.json. Ao gravar, a app cria um casa.json novo (só com as alterações desta app) para copiares de volta para Z:\\Claude\\Casa.</small></p>'}
  </div>`;
}

const opcoesDiv = (sel, vazio = 'Todas as divisões') => `<option value="">${vazio}</option>` + (E.casa.divisoes ?? []).map((d) => `<option value="${h(d.id)}" ${sel === d.id ? 'selected' : ''}>${h(d.nome ?? d.id)}</option>`).join('');
const opcoesFase = (sel, vazio) => (vazio ? `<option value="">${vazio}</option>` : '') + N.FASES.map((f) => `<option value="${f.id}" ${sel === f.id ? 'selected' : ''}>${f.nome}</option>`).join('');

function abaMaterial(r) {
  const f = E.filtro;
  const lojas = D().lojas;
  const txt = f.texto.trim().toLowerCase();
  const linhas = r.linhas.filter((l) => (!f.obra || l.obra === f.obra) && (!f.divisao || (l.divisao ?? '') === f.divisao)
    && (!txt || l.nome.toLowerCase().includes(txt)) && (!f.semPreco || l.preco == null) && (!f.ocultarComprados || !l.comprado));
  const ro = E.soLeitura ? 'disabled' : '';
  let html = `<div class="filtros">
    <select name="obra">${opcoesFase(f.obra, 'Todas as obras')}</select>
    <select name="divisao">${opcoesDiv(f.divisao)}</select>
    <input name="texto" placeholder="Procurar…" value="${h(f.texto)}">
    <label><input type="checkbox" name="semPreco" ${f.semPreco ? 'checked' : ''}> só sem preço</label>
    <label><input type="checkbox" name="ocultarComprados" ${f.ocultarComprados ? 'checked' : ''}> esconder comprados</label>
  </div>`;
  if (!lojas.length) html += `<div class="aviso">Ainda não há lojas. Acrescenta as lojas onde vais comprar para escreveres os preços: <button data-a="addLoja">+ Loja</button></div>`;
  html += `<div class="tabela"><table><thead><tr><th>Item</th><th>Divisão</th><th>Qtd.</th><th>Un.</th>
    ${lojas.map((l) => `<th class="num">${h(l.nome)} (€/un.)</th>`).join('')}<th>Loja</th><th class="num">Subtotal</th><th>Comprado</th><th>Excluir</th></tr></thead><tbody>`;
  for (const fase of N.FASES) {
    const ls = linhas.filter((l) => l.obra === fase.id);
    if (!ls.length) continue;
    html += `<tr class="grupo"><td colspan="${8 + lojas.length}">${fase.ordem}. ${fase.nome}${r.porObra[fase.id] != null ? ` · ${N.euro(r.porObra[fase.id])}` : ''}</td></tr>`;
    for (const l of ls) {
      const k = h(l.chave);
      const precos = D().precos[l.chave] ?? {};
      html += `<tr class="${l.excluido ? 'excluido' : ''} ${l.comprado ? 'comprado' : ''}">
        <td>${h(l.nome)}${l.detalhe ? `<br><small>${h(l.detalhe)}</small>` : ''}<br><small class="origem">${h(l.origem)}</small>${l.extra ? ` <button class="mini" data-a="apagarExtra" data-id="${h(l.chave.slice(6))}">apagar</button>` : ''}</td>
        <td>${h(l.nomeDivisao)}</td>
        <td><input class="qtd ${l.quantidade == null ? 'falta' : ''}" id="q-${k}" data-k="${k}" data-c="qtd" value="${l.quantidade == null ? '' : String(l.quantidade).replace('.', ',')}" placeholder="${l.quantidadeCalculada == null ? '?' : N.numPT(l.quantidadeCalculada)}" title="Calculado: ${N.numPT(l.quantidadeCalculada)}" ${ro}></td>
        <td>${h(l.unidade)}</td>
        ${lojas.map((lj) => `<td><input class="preco ${l.loja === lj.id ? 'usado' : ''}" id="p-${k}-${lj.id}" data-k="${k}" data-c="preco" data-loja="${lj.id}" value="${precos[lj.id]?.preco != null ? String(precos[lj.id].preco).replace('.', ',') : ''}" ${ro}></td>`).join('')}
        <td><select data-k="${k}" data-c="escolha" ${ro}><option value="">${l.loja && !l.lojaEscolhida ? 'mais barata' : '—'}</option>${lojas.map((lj) => `<option value="${lj.id}" ${D().escolha[l.chave] === lj.id ? 'selected' : ''}>${h(lj.nome)}</option>`).join('')}</select></td>
        <td class="num">${N.euro(l.subtotal)}</td>
        <td class="c"><input type="checkbox" data-k="${k}" data-c="comprado" ${l.comprado ? 'checked' : ''} ${ro}></td>
        <td class="c"><input type="checkbox" data-k="${k}" data-c="excluido" ${l.excluido ? 'checked' : ''} ${ro}></td></tr>`;
    }
  }
  html += '</tbody></table></div>';
  if (!E.soLeitura) {
    html += `<form id="formExtra" class="form" onsubmit="return false"><b>Acrescentar item</b>
      <input name="nome" placeholder="Ex.: Tinta branca 15 L, cimento-cola, tubo multicamada…">
      <select name="obra">${opcoesFase('decoracao')}</select>
      <select name="divisao">${opcoesDiv('', 'Geral')}</select>
      <input name="quantidade" placeholder="Qtd." size="5"><input name="unidade" placeholder="un." size="5">
      <button data-a="addExtra">Acrescentar</button></form>`;
  }
  return html;
}

function abaTotais(r) {
  const divs = [...(E.casa.divisoes ?? []).map((d) => [d.id, d.nome ?? d.id]), [null, 'Geral']];
  const fases = N.FASES;
  const cel = (div, fase) => {
    let s = 0; let n = 0; let falta = 0;
    for (const l of r.linhas) if (!l.excluido && (l.divisao ?? null) === div && (!fase || l.obra === fase)) { n++; if (l.subtotal == null) falta++; else s += l.subtotal; }
    return n ? `${N.euro(Math.round(s * 100) / 100)}${falta ? ` <small class="falta">(${falta} sem preço)</small>` : ''}` : '';
  };
  return `<h3>Por divisão e por obra</h3><div class="tabela"><table><thead><tr><th>Divisão</th>${fases.map((f) => `<th class="num">${f.nome}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
    ${divs.map(([id, nome]) => `<tr><td>${h(nome)}</td>${fases.map((f) => `<td class="num">${cel(id, f.id)}</td>`).join('')}<td class="num"><b>${cel(id, null)}</b></td></tr>`).join('')}
    <tr class="grupo"><td>Total</td>${fases.map((f) => `<td class="num">${r.porObra[f.id] != null ? N.euro(r.porObra[f.id]) : ''}</td>`).join('')}<td class="num">${N.euro(r.totais.total)}</td></tr>
    </tbody></table></div>
    <p><small>Os totais só somam os itens com preço e quantidade. Os preços são os que escreveste em cada loja; a app nunca inventa preços.</small></p>`;
}

function abaTarefas(_r, tarefas) {
  const ro = E.soLeitura ? 'disabled' : '';
  const avisos = N.avisosDatas(tarefas);
  let html = avisos.length ? `<div class="aviso"><b>Datas fora de ordem:</b><br>${avisos.map(h).join('<br>')}</div>` : '';
  html += `<p><small>Ordem: canalização e eletricidade primeiro, depois paredes e teto, pavimento, portas e janelas, móveis e decoração.</small></p>`;
  html += `<div class="tabela"><table><thead><tr><th>#</th><th>Tarefa</th><th>Estado</th><th>Início</th><th>Fim</th><th>Nota</th><th></th></tr></thead><tbody>`;
  tarefas.forEach((t, i) => {
    const k = h(t.id);
    const bloq = t.estado !== 'feito' && t.bloqueadaPor.length;
    html += `<tr class="est-${t.estado}">
      <td>${i + 1}</td>
      <td>${h(t.nome)}${t.itens ? ` <small>(${t.itens} itens)</small>` : ''}${bloq ? `<br><small class="falta" title="${h(t.bloqueadaPor.join('\n'))}">Espera por: ${h(t.bloqueadaPor.slice(0, 2).join(', '))}${t.bloqueadaPor.length > 2 ? '…' : ''}</small>` : ''}</td>
      <td><select data-k="${k}" data-c="estado" ${ro}>${Object.entries(N.ESTADOS).map(([v, n]) => `<option value="${v}" ${t.estado === v ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
      <td><input type="date" data-k="${k}" data-c="inicio" value="${h(t.inicio)}" ${ro}></td>
      <td><input type="date" data-k="${k}" data-c="fim" value="${h(t.fim)}" ${ro}></td>
      <td><input id="n-${k}" data-k="${k}" data-c="nota" value="${h(t.nota)}" placeholder="quem faz, orçamento do empreiteiro…" ${ro}></td>
      <td>${t.auto ? '' : `<button class="mini" data-a="apagarTarefa" data-id="${h(t.id.slice(3))}">apagar</button>`}</td></tr>`;
  });
  html += '</tbody></table></div>';
  if (!E.soLeitura) {
    html += `<form id="formTarefa" class="form" onsubmit="return false"><b>Acrescentar tarefa</b>
      <input name="nome" placeholder="Ex.: Abrir roços, rebocar, assentar azulejo…">
      <select name="fase">${opcoesFase('paredes')}</select>
      <select name="divisao">${opcoesDiv('', 'Geral')}</select>
      <button data-a="addTarefa">Acrescentar</button></form>`;
  }
  return html;
}

function abaCompras() {
  const grupos = N.listaCompras(E.casa, D());
  if (!grupos.length) return '<p>Não falta comprar nada.</p>';
  const ro = E.soLeitura ? 'disabled' : '';
  return grupos.map((g) => `<h3>${h(g.loja)} <small>${g.total ? N.euro(g.total) : ''}</small></h3>
    <div class="tabela"><table><thead><tr><th>Comprado</th><th>Item</th><th>Divisão</th><th>Obra</th><th class="num">Qtd.</th><th>Un.</th><th class="num">Preço</th><th class="num">Subtotal</th></tr></thead><tbody>
    ${g.itens.map((l) => `<tr><td class="c"><input type="checkbox" data-k="${h(l.chave)}" data-c="comprado" ${ro}></td><td>${h(l.nome)}</td><td>${h(l.nomeDivisao)}</td><td>${N.FASE[l.obra].nome}</td>
      <td class="num">${N.numPT(l.quantidade)}</td><td>${h(l.unidade)}</td><td class="num">${N.euro(l.preco)}</td><td class="num">${N.euro(l.subtotal)}</td></tr>`).join('')}
    </tbody></table></div>`).join('');
}

function abaLojas() {
  const lojas = D().lojas;
  const n = (id) => Object.values(D().precos).filter((p) => p[id]?.preco != null).length;
  return `<p>As lojas onde comparas preços. Cada preço é escrito por ti no separador "Material e preços".</p>
    <table class="pequena"><tbody>${lojas.map((l) => `<tr><td>${h(l.nome)}</td><td><small>${n(l.id)} preços</small></td>
      <td><button class="mini" data-a="renomearLoja" data-id="${l.id}">mudar nome</button> <button class="mini" data-a="apagarLoja" data-id="${l.id}">apagar</button></td></tr>`).join('')}</tbody></table>
    ${E.soLeitura ? '' : '<p><button data-a="addLoja">+ Loja</button></p>'}`;
}

// ---------- arranque ----------

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]');
  if (!b || b.disabled) return;
  ev.preventDefault();
  acoes[b.dataset.a]?.(b);
});
document.addEventListener('change', aoMudar);
document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 's') { ev.preventDefault(); gravar(); }
  if (ev.key === 'Enter' && ev.target.matches('input[data-k]')) ev.target.blur();
});
// ao fechar o .exe com alterações por gravar: grava primeiro e só depois fecha
let aFechar = false;
window.addEventListener('beforeunload', (ev) => {
  if (!disco || !E.sujo || E.soLeitura || aFechar) return;
  ev.preventDefault();
  ev.returnValue = '';
  aFechar = true;
  gravar().then(() => window.close());
});

document.body.innerHTML = '<div id="app"></div>';
carregar();
if (disco) setInterval(vigiar, 4000);

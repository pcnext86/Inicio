// Traçado automático e dimensionamento das redes, em 3D com os pisos empilhados. Sem DOM.
// Cada rede é uma árvore: os tubos correm em ângulo reto num plano por piso (chão ou teto) e cada ponto liga-se
// ao sítio mais próximo do que já está traçado. É um traçado de projeto: não contorna paredes, vigas nem portas.
import { APARELHOS, TUBOS, PVC, temRede, caudalDe } from './catalogo.js';
import { em3D, pisos } from './geometria.js';
import { posicaoLigacao } from './pontos.js';

const igual = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1;
const dist = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
const limitar = (v, a, b) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));

/**
 * @param raiz {id, nome, p, piso, plano}
 * @param terminais [{id, nome, p, piso, plano (z onde corre o tubo), curva}]
 */
export function construir(raiz, terminais) {
  const nos = [{ p: raiz.p, pai: null, raiz, piso: raiz.piso }];
  const novo = (p, pai, piso, extra) => {
    if (igual(p, nos[pai].p) && !extra) return pai;
    nos.push({ p, pai, piso, ...extra });
    return nos.length - 1;
  };
  let base = 0;
  if (Math.abs(raiz.p[2] - raiz.plano) >= 1) base = novo([raiz.p[0], raiz.p[1], raiz.plano], 0, raiz.piso);
  const maisPerto = (pe) => {
    let m = { no: base, p: nos[base].p, d: dist(pe, nos[base].p) };
    nos.forEach((n, i) => {
      if (n.pai == null || n.terminal || i === base) return; // não se deriva da descida para um aparelho
      const q = nos[n.pai].p, p = [0, 1, 2].map((k) => limitar(pe[k], n.p[k], q[k]));
      const d = dist(pe, p);
      if (d < m.d - 1) m = { no: i, p, d };
    });
    return m;
  };
  const falta = terminais.map((t) => ({ t, pe: [t.p[0], t.p[1], t.plano] }));
  while (falta.length) {
    let melhor = null;
    falta.forEach((f, i) => { const m = maisPerto(f.pe); if (!melhor || m.d < melhor.m.d) melhor = { i, m }; });
    const [{ t, pe }] = falta.splice(melhor.i, 1);
    const { no, p } = melhor.m;
    let k;
    if (igual(p, nos[no].p)) k = no;
    else if (igual(p, nos[nos[no].pai].p)) k = nos[no].pai;
    else { nos.push({ p, pai: nos[no].pai, piso: nos[no].piso }); k = nos.length - 1; nos[no].pai = k; }
    k = novo([p[0], p[1], pe[2]], k, t.piso);
    k = novo(t.curva === 'yx' ? [pe[0], p[1], pe[2]] : [p[0], pe[1], pe[2]], k, t.piso);
    k = novo(pe, k, t.piso);
    novo(t.p, k, t.piso, { terminal: t });
  }
  return nos;
}

/** Junta os nós em troços (entre derivações), do fim para a raiz. cada troço: {pontos, L (m), curvas, caudais, terminais, filhos}. */
function trocos(nos) {
  const filhos = nos.map(() => []);
  nos.forEach((n, i) => { if (n.pai != null) filhos[n.pai].push(i); });
  const fazer = (i) => {
    const pontos = [nos[nos[i].pai].p, nos[i].p], ps = [nos[i].piso];
    while (filhos[i].length === 1 && !nos[i].terminal) { i = filhos[i][0]; pontos.push(nos[i].p); ps.push(nos[i].piso); }
    const t = { pontos, pisos: ps, terminal: nos[i].terminal || null, filhos: filhos[i].map(fazer) };
    t.L = 0; t.curvas = 0;
    let dir = null;
    for (let k = 1; k < pontos.length; k++) {
      const L = dist(pontos[k], pontos[k - 1]);
      if (L < 1) continue;
      t.L += L / 1000;
      const d = [0, 1, 2].findIndex((e) => Math.abs(pontos[k][e] - pontos[k - 1][e]) >= 1);
      if (dir != null && d !== dir) t.curvas++;
      dir = d;
    }
    t.terminais = t.terminal ? [t.terminal] : t.filhos.flatMap((f) => f.terminais);
    t.caudais = t.terminais.flatMap((x) => x.caudais);
    return t;
  };
  return filhos[0].map(fazer);
}
export const percorrer = (ts, f, pai = null) => ts.forEach((t) => { f(t, pai); percorrer(t.filhos, f, t); });

// ------------------------------------------------------------------ cálculo

const soma = (l) => l.reduce((s, x) => s + x, 0);
/** Caudal de cálculo da água (l/s), com simultaneidade (nível de conforto médio). */
export function caudalAgua(qs) {
  if (qs.length < 2) return soma(qs);
  const Qa = soma(qs);
  const Qc = Qa <= 3.5 ? 0.5469 * Qa ** 0.5137 : Qa <= 25 ? 0.5226 * Qa ** 0.5364 : 0.2525 * Qa ** 0.7587;
  return Math.min(Qa, Math.max(Qc, ...qs));
}
/** Caudal de cálculo do esgoto (l/min). */
export function caudalEsgoto(qs) {
  if (qs.length < 2) return soma(qs);
  const Qa = soma(qs);
  return Math.min(Qa, Math.max(7.3497 * Qa ** 0.5352, ...qs));
}
export const velocidade = (Q, di) => (4 * Q / 1000) / (Math.PI * (di / 1000) ** 2);
/** Perda de carga contínua em kPa por metro (Flamant). */
export const perdaUnitaria = (Q, di, b) => 4 * b * velocidade(Q, di) ** 1.75 * (di / 1000) ** -1.25 * 9.81;
/** Capacidade (l/min) de um tubo de esgoto pela fórmula de Manning-Strickler (K = 120). */
export function capacidadeEsgoto(di, pendente, meiaSeccao) {
  const D = di / 1000, A = (Math.PI * D * D) / 4;
  return 120 * A * (D / 4) ** (2 / 3) * Math.sqrt(pendente / 100) * 60000 * (meiaSeccao ? 0.5 : 1);
}
const OCUPACAO = { 40: 1 / 3, 50: 1 / 3, 75: 1 / 4, 90: 1 / 5, 110: 1 / 6, 125: 1 / 7, 160: 1 / 7 };
export const capacidadeQueda = (dn, di) => (di / 4.4205) ** (8 / 3) * OCUPACAO[dn] ** (5 / 3);

function dimAgua(ts, cfg) {
  const tubo = TUBOS[cfg.material] || TUBOS.multicamada;
  percorrer(ts, (t) => {
    t.Q = caudalAgua(t.caudais);
    t.caudalTotal = soma(t.caudais);
    const [dn, di] = tubo.d.find(([, i]) => velocidade(t.Q, i) <= cfg.velocidadeMax) || tubo.d.at(-1);
    Object.assign(t, { D: dn, di, V: velocidade(t.Q, di), perda: perdaUnitaria(t.Q, di, tubo.b) * t.L * 1.2 }); // +20 % para acessórios
  });
}
/** Pressão (kPa) em cada terminal, a partir da pressão na raiz. */
function pressoes(ts, p0, saida) {
  const descer = (l, p, vol, L) => l.forEach((t) => {
    const a = t.pontos[0], b = t.pontos.at(-1);
    t.P = p - t.perda - ((b[2] - a[2]) / 1000) * 9.81;
    const v = vol + (Math.PI * (t.di / 1000) ** 2 / 4) * t.L * 1000, c = L + t.L;
    if (t.terminal) saida[t.terminal.id] = { P: t.P, volume: v, L: c };
    descer(t.filhos, t.P, v, c);
  });
  descer(ts, p0, 0, 0);
}

function dimEsgoto(ts, cfg, minimo = 0) {
  const fazer = (t) => {
    t.filhos.forEach(fazer);
    t.Q = caudalEsgoto(t.caudais);
    t.caudalTotal = soma(t.caudais);
    const min = Math.max(minimo, ...t.filhos.map((f) => f.D), ...t.terminais.map((x) => x.dMin));
    const x = PVC.find(([dn, di]) => dn >= min && capacidadeEsgoto(di, cfg.pendente, t.caudais.length > 1) >= t.Q);
    t.excede = !x;
    [t.D, t.di] = x || PVC.at(-1);
    t.desnivel = t.pontos.slice(1).reduce((s, p, i) => s + Math.abs(p[0] - t.pontos[i][0]) + Math.abs(p[1] - t.pontos[i][1]), 0) * cfg.pendente / 100;
  };
  ts.forEach(fazer);
}

// ------------------------------------------------------------------ redes da casa

const PROF_AGUA = -60, PROF_ESGOTO = -120, SOB_TETO = 100;

/**
 * Traça e dimensiona tudo. Devolve
 *  grupos: [{rede, nome, raiz, trocos}], quedas, diametros {"id:rede": mm}, pressao, quente, avisos, semDestino.
 */
export function calcular(doc, proj) {
  const cfg = proj.config, ps = pisos(doc);
  const r = { grupos: [], quedas: [], diametros: {}, pressao: {}, quente: {}, avisos: [], semDestino: [], pisos: ps, porColocar: [] };
  const aviso = (nivel, texto, onde) => r.avisos.push({ nivel, texto, onde });
  const planoAgua = (p) => (cfg.passagem === 'teto' ? p.cota + p.peDireito - SOB_TETO : p.cota + PROF_AGUA);

  const eq = {};
  for (const e of proj.equipamentos) {
    const g = em3D(doc, ps, e.divisao, e.pos);
    if (!g) { r.porColocar.push(e); continue; }
    (eq[e.tipo] ||= []).push({ id: e.id, nome: e.nome, tipo: e.tipo, e, p: g.p, piso: g.piso, divisao: e.divisao });
  }
  const lig = { af: [], aq: [], esgoto: [] };
  for (const ap of proj.aparelhos) {
    if (!APARELHOS[ap.tipo]) continue;
    for (const rede of ['af', 'aq', 'esgoto']) {
      if (!temRede(ap, rede)) continue;
      const pos = posicaoLigacao(doc, ap, rede);
      const g = pos && em3D(doc, ps, pos.divisao, pos.pos);
      if (!g) { if (!r.porColocar.includes(ap)) r.porColocar.push(ap); continue; }
      lig[rede].push({ id: ap.id, nome: ap.nome, ap, p: g.p, piso: g.piso, divisao: pos.divisao, curva: ap.curva, caudais: [caudalDe(ap, rede)], dMin: ap.diamEsgoto || APARELHOS[ap.tipo][rede].d || 0 });
    }
  }
  const perto = (t, l) => l.reduce((m, x) => (!m || dist(t.p, x.p) < dist(t.p, m.p) ? x : m), null);
  const grupo = (rede, nome, raiz, terminais, tipo) => {
    const g = { rede, nome, tipo, raiz, trocos: trocos(construir(raiz, terminais)) };
    r.grupos.push(g);
    return g;
  };

  // --- água
  const entrada = eq.entrada?.[0], aquecedor = eq.aquecedor?.[0];
  const coletores = cfg.sistema === 'coletores' ? eq.coletor || [] : [];
  const agua = (rede, raiz, extra) => {
    const plano = (x) => ({ ...x, plano: planoAgua(x.piso) });
    const grupos = new Map(), principal = [...extra];
    for (const t of lig[rede]) {
      const c = perto(t, coletores.filter((x) => x.piso === t.piso));
      if (c) grupos.set(c, [...(grupos.get(c) || []), t]); else principal.push(t);
    }
    for (const [c, l] of grupos) principal.push({ ...c, caudais: l.flatMap((t) => t.caudais) });
    if (!raiz) { lig[rede].forEach((t) => r.semDestino.push({ ...t, rede })); return; }
    if (!principal.length) return;
    const g = grupo(rede, raiz.nome, plano(raiz), principal.map(plano), 'principal');
    const gs = [g];
    for (const [c, l] of grupos) for (const t of l) gs.push(Object.assign(grupo(rede, c.nome, plano(c), [plano(t)], 'coletor'), { coletor: c.id }));
    gs.forEach((x) => dimAgua(x.trocos, cfg));
    const p0 = rede === 'af' ? cfg.pressao : r.pressao[`${raiz.id}:af`];
    const s = {};
    pressoes(g.trocos, p0, s);
    for (const x of gs.slice(1)) {
      const b = s[x.coletor], f = {};
      pressoes(x.trocos, b.P, f);
      for (const [k, v] of Object.entries(f)) s[k] = { P: v.P, volume: b.volume + v.volume, L: b.L + v.L };
    }
    for (const [k, v] of Object.entries(s)) { r.pressao[`${k}:${rede}`] = v.P; if (rede === 'aq') r.quente[k] = v; }
    for (const x of gs) percorrer(x.trocos, (t) => { if (t.terminal) r.diametros[`${t.terminal.id}:${rede}`] = t.D; });
    r.diametros[`${raiz.id}:${rede}`] = Math.max(...g.trocos.map((t) => t.D));
  };
  const quentes = lig.aq.flatMap((t) => t.caudais);
  agua('af', entrada, aquecedor && quentes.length ? [{ ...aquecedor, caudais: quentes }] : []);
  agua('aq', aquecedor, []);

  // --- esgoto: aparelho → (caixa de pavimento) → tubo de queda do piso → coletor predial → caixa de visita
  const planoE = (x) => ({ ...x, plano: x.piso.cota + PROF_ESGOTO });
  const visita = eq.caixa_visita?.[0], quedas = eq.tubo_queda || [];
  const direto = [];
  const paraQueda = new Map();
  const encaminhar = (t) => {
    const q = perto({ p: [t.p[0], t.p[1], 0] }, quedas.map((x) => ({ ...x, p: [x.p[0], x.p[1], 0], o: x })))?.o;
    if (visita && t.piso === visita.piso && (!q || dist(t.p, visita.p) < dist(t.p, [q.p[0], q.p[1], t.p[2]]))) direto.push(t);
    else if (q) paraQueda.set(q, [...(paraQueda.get(q) || []), t]);
    else r.semDestino.push({ ...t, rede: 'esgoto' });
  };
  const registar = (g) => percorrer(g.trocos, (t) => { if (t.terminal) r.diametros[`${t.terminal.id}:esgoto`] ??= t.D; });
  const caixas = new Map();
  for (const t of lig.esgoto) {
    const info = APARELHOS[t.ap.tipo];
    const cp = !info.retrete && !info.cozinha && perto(t, (eq.caixa_pavimento || []).filter((c) => c.divisao === t.divisao));
    if (cp) caixas.set(cp, [...(caixas.get(cp) || []), t]); else encaminhar(t);
  }
  for (const [cp, l] of caixas) {
    const g = grupo('esgoto', cp.nome, planoE(cp), l.map(planoE), 'ramal');
    dimEsgoto(g.trocos, cfg);
    registar(g);
    const d = Math.max(75, ...g.trocos.map((t) => t.D));
    encaminhar({ ...cp, p: [cp.p[0], cp.p[1], cp.piso.cota + PROF_ESGOTO], caudais: l.flatMap((t) => t.caudais), dMin: d, retrete: false });
  }
  const topo = ps.at(-1);
  for (const [q, l] of paraQueda) {
    let dMax = 0;
    for (const p of ps) {
      const doPiso = l.filter((t) => t.piso === p);
      if (!doPiso.length) continue;
      const plano = p.cota + PROF_ESGOTO;
      const g = grupo('esgoto', q.nome, { ...q, p: [q.p[0], q.p[1], plano], piso: p, plano }, doPiso.map(planoE), 'ramal');
      dimEsgoto(g.trocos, cfg);
      registar(g);
      dMax = Math.max(dMax, ...g.trocos.map((t) => t.D));
    }
    const caudais = l.flatMap((t) => t.caudais), Q = caudalEsgoto(caudais);
    const temRetrete = l.some((t) => t.ap && APARELHOS[t.ap.tipo].retrete);
    const min = Math.max(dMax, temRetrete ? 110 : 75);
    const x = PVC.find(([dn, di]) => dn >= min && capacidadeQueda(dn, di) >= Q);
    if (!x) aviso('erro', `O caudal (${Math.round(Q)} l/min) é demais para um só tubo de queda. Junta outro.`, q.nome);
    const D = (x || PVC.at(-1))[0];
    const zBase = (visita ? visita.piso : ps[0]).cota + PROF_ESGOTO, zTopo = topo.cota + topo.peDireito + 1000;
    r.quedas.push({ id: q.id, nome: q.nome, x: q.p[0], y: q.p[1], zBase, zTopo, L: (zTopo - zBase) / 1000, D, Q, caudais, ventilado: q.e.ventilado !== false, piso: q.piso });
    r.diametros[`${q.id}:esgoto`] = D;
  }
  if (visita) {
    const ts = direto.map(planoE);
    for (const q of r.quedas) ts.push({ id: q.id, nome: q.nome, p: [q.x, q.y, q.zBase], piso: visita.piso, plano: q.zBase, caudais: q.caudais, dMin: q.D });
    if (ts.length) {
      const g = grupo('esgoto', visita.nome, planoE({ ...visita, p: [visita.p[0], visita.p[1], visita.piso.cota + PROF_ESGOTO] }), ts, 'predial');
      dimEsgoto(g.trocos, cfg);
      // O coletor predial (o que junta mais do que um ramal ou vem de um tubo de queda) nunca é menor do que 110.
      percorrer(g.trocos, (t) => { if (t.D < 110 && (t.terminais.length > 1 || r.quedas.some((q) => q.id === t.terminal?.id))) [t.D, t.di] = PVC.find(([d]) => d === 110); });
      registar(g);
      r.diametros[`${visita.id}:esgoto`] = Math.max(110, ...g.trocos.map((t) => t.D));
    }
  }
  verificar(doc, proj, r, eq, aviso);
  return r;
}

function verificar(doc, proj, r, eq, aviso) {
  const cfg = proj.config;
  const n = (v, c = 1) => v.toFixed(c).replace('.', ',');
  if (r.pisos.some((p) => p.estimado)) aviso('aviso', 'Faltam as cotas dos pisos. Usei 2,90 m entre pisos; define-as na Planta para os comprimentos ficarem certos.', 'Pisos');
  for (const o of r.porColocar) aviso('erro', 'Está sem lugar: a divisão, a parede ou o móvel já não existem. Volta a colocar.', o.nome);
  const tem = (rede) => r.semDestino.filter((t) => t.rede === rede);
  if (tem('af').length) aviso('erro', 'Falta colocar a entrada de água (contador).', 'Água fria');
  if (tem('aq').length) aviso('erro', 'Há aparelhos com água quente e falta o aquecimento de água.', 'Água quente');
  else if (r.grupos.some((g) => g.rede === 'aq') && !eq.entrada) aviso('erro', 'O aquecimento de água não tem de onde vir a água fria.', 'Água quente');
  if (tem('esgoto').length) aviso('erro', `Sem saída de esgoto: ${tem('esgoto').map((t) => t.nome).join(', ')}. Coloca um tubo de queda ou uma caixa de visita.`, 'Esgoto');
  if (r.quedas.length && !eq.caixa_visita) aviso('aviso', 'Falta a caixa de visita: o coletor predial não está traçado.', 'Esgoto');
  for (const t of ['entrada', 'aquecedor', 'caixa_visita']) if ((eq[t] || []).length > 1) aviso('aviso', `Só uso o primeiro: ${eq[t][0].nome}.`, eq[t][1].nome);
  if (cfg.sistema === 'coletores' && !eq.coletor && proj.aparelhos.length) aviso('aviso', 'Escolheste coletores mas não há nenhum colocado. A água está traçada em série.', 'Água');
  for (const [k, P] of Object.entries(r.pressao)) {
    const [id, rede] = k.split(':'), ap = proj.aparelhos.find((a) => a.id === id);
    if (!ap || !Number.isFinite(P)) continue;
    const onde = `${ap.nome} (${rede === 'af' ? 'fria' : 'quente'})`;
    if (P < 50) aviso('erro', `Pressão de ${Math.round(P)} kPa, abaixo do mínimo de 50 kPa.`, onde);
    else if (P < 150) aviso('aviso', `Pressão de ${Math.round(P)} kPa. O conforto pede 150 a 300 kPa.`, onde);
    else if (P > 600) aviso('erro', `Pressão de ${Math.round(P)} kPa, acima de 600 kPa. Falta uma válvula redutora.`, onde);
  }
  for (const [id, q] of Object.entries(r.quente)) {
    const ap = proj.aparelhos.find((a) => a.id === id);
    if (ap && q.volume > 3) aviso('aviso', `São ${n(q.volume)} litros de água fria até chegar a quente (${n(q.L)} m). Aproxima o aquecimento ou prevê recirculação.`, ap.nome);
  }
  for (const g of r.grupos) percorrer(g.trocos, (t) => {
    const onde = t.terminal?.nome || g.nome;
    if (g.rede !== 'esgoto') { if (t.V > cfg.velocidadeMax + 0.01) aviso('erro', `Velocidade de ${n(t.V)} m/s mesmo com o maior tubo.`, onde); return; }
    if (t.excede) aviso('erro', `O caudal não cabe no maior tubo com ${n(cfg.pendente)} % de pendente.`, onde);
  });
  // desnível e comprimento dos ramais até ao tubo de queda ou à caixa
  for (const g of r.grupos.filter((x) => x.rede === 'esgoto' && x.tipo === 'ramal')) {
    const descer = (l, h, L) => l.forEach((t) => {
      const alt = h + t.desnivel, c = L + t.L;
      if (t.terminal) {
        if (alt + t.D > cfg.alturaEsgoto) aviso('aviso', `O ramal precisa de ${Math.round(alt + t.D)} mm de altura (${Math.round(alt)} de desnível + tubo de ${t.D}) e só há ${cfg.alturaEsgoto} mm.`, t.terminal.nome);
        if (t.D < 90 && c > 3 && t.terminal.ap?.tipo !== 'condensados') aviso('aviso', `Ramal de ${n(c)} m sem ventilação própria: o sifão pode esvaziar. Encurta-o ou ventila-o.`, t.terminal.nome);
      }
      descer(t.filhos, alt, c);
    });
    descer(g.trocos, 0, 0);
  }
  for (const q of eq.tubo_queda || []) if (!r.quedas.some((x) => x.id === q.id)) aviso('aviso', 'Nenhum aparelho liga a este tubo de queda.', q.nome);
  for (const q of r.quedas) if (!q.ventilado) aviso('erro', 'O tubo de queda tem de subir acima da cobertura para ventilar a rede.', q.nome);
  if (cfg.pendente < 1 || cfg.pendente > 4) aviso('erro', 'A pendente dos ramais deve ficar entre 1 % e 4 %.', 'Esgoto');
  const ordem = { erro: 0, aviso: 1 };
  r.avisos.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}

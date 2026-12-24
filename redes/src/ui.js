// Desenho do ecra. Recebe dados ja tratados pelo modelo e devolve HTML.
import { PROTOCOLOS } from './modelo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ICONE_BATERIA = { critica: '🪫', fraca: '🪫', media: '🔋', boa: '🔋', desconhecida: '🔋', rede: '🔌', desconhecido: '❔' };

/** Texto curto do estado de energia, para ler de relance. */
export function textoEnergia(e) {
  if (e.tipo === 'rede') return 'Ligado à corrente';
  if (e.tipo === 'desconhecido') return 'Sem informação';
  const partes = [];
  if (e.nivel != null) partes.push(`${Math.round(e.nivel)}%`);
  else if (e.fraca === true) partes.push('bateria fraca');
  else if (e.fraca === false) partes.push('bateria ok');
  else partes.push('a pilhas');
  if (e.aCarregar === true) partes.push('a carregar');
  if (e.tensao != null) partes.push(`${e.tensao.toFixed(2)} V`);
  return partes.join(' · ');
}

/** Barra de bateria. Sem nivel numerico mostra um traco neutro. */
function barraBateria(e) {
  if (e.tipo !== 'bateria') return '';
  const pct = e.nivel != null ? Math.max(0, Math.min(100, e.nivel)) : (e.fraca ? 8 : 50);
  const incerta = e.nivel == null ? ' incerta' : '';
  return `<div class="barra${incerta}"><i class="n-${esc(e.classe)}" style="width:${pct}%"></i></div>`;
}

function barraSinal(s) {
  if (s.percentagem == null) return '<span class="vazio">—</span>';
  return `<div class="sinal"><div class="barra"><i class="s-${esc(s.classe)}" style="width:${s.percentagem}%"></i></div>
    <span class="val">${esc(s.texto)}</span></div>`;
}

/** Linha de um dispositivo. */
export function linhaDispositivo(d) {
  const off = d.disponivel ? '' : ' indisponivel';
  return `<div class="disp${off}" data-id="${esc(d.id)}">
    <div class="disp-topo">
      <div class="disp-nome">${esc(d.nome)}${d.disponivel ? '' : ' <span class="etiq vermelha">sem resposta</span>'}</div>
      <div class="disp-prot">${esc(d.protocoloNome)}</div>
    </div>
    <div class="disp-meta">${[d.area, d.fabricante, d.modelo].filter(Boolean).map(esc).join(' · ') || '&nbsp;'}</div>
    <div class="disp-grelha">
      <div class="campo"><label>Energia</label>
        <div class="energia e-${esc(d.energia.classe)}">
          <span class="ico">${ICONE_BATERIA[d.energia.classe] || '❔'}</span>
          <span>${esc(textoEnergia(d.energia))}</span>
        </div>${barraBateria(d.energia)}
      </div>
      <div class="campo"><label>Sinal</label>${barraSinal(d.sinal)}</div>
    </div>
  </div>`;
}

/** Painel de energia: so o que tem bateria, do mais critico para o menos. */
export function vistaEnergia(lista) {
  const comBateria = lista.filter((d) => d.energia.tipo === 'bateria');
  const naRede = lista.filter((d) => d.energia.tipo === 'rede').length;
  if (comBateria.length === 0) {
    return cartao('Energia', `<p class="vazio">Nenhum dispositivo a pilhas encontrado.
      ${naRede} dispositivos estão ligados à corrente.</p>
      <p class="nota">Se tens sensores a pilhas e não aparecem aqui, o sensor de bateria
      pode estar desativado: abre o dispositivo no Home Assistant e ativa-o.</p>`);
  }
  const criticos = comBateria.filter((d) => d.energia.classe === 'critica');
  const fracos = comBateria.filter((d) => d.energia.classe === 'fraca');

  const resumo = `<div class="tiras">
    ${tira('Trocar já', criticos.length, 'critica')}
    ${tira('A acabar', fracos.length, 'fraca')}
    ${tira('A pilhas', comBateria.length, 'media')}
    ${tira('Na corrente', naRede, 'rede')}
  </div>`;

  return resumo + cartao(`Dispositivos a pilhas (${comBateria.length})`,
    comBateria.map(linhaDispositivo).join(''));
}

function tira(rotulo, valor, classe) {
  return `<div class="tira t-${classe}"><div class="tira-n">${valor}</div><div class="tira-r">${esc(rotulo)}</div></div>`;
}

export function cartao(titulo, corpo) {
  return `<section class="cartao"><h2>${esc(titulo)}</h2>${corpo}</section>`;
}

/** Vista de um protocolo. */
export function vistaProtocolo(lista, protocolo) {
  const sub = lista.filter((d) => d.protocolo === protocolo);
  const nome = PROTOCOLOS[protocolo].nome;
  if (sub.length === 0) {
    return cartao(nome, `<p class="vazio">Não foi encontrado nenhum dispositivo ${esc(nome)}.</p>`);
  }
  const bat = sub.filter((d) => d.energia.tipo === 'bateria').length;
  const off = sub.filter((d) => !d.disponivel).length;
  return `<div class="tiras">
      ${tira('Dispositivos', sub.length, 'media')}
      ${tira('A pilhas', bat, 'fraca')}
      ${tira('Sem resposta', off, off ? 'critica' : 'rede')}
    </div>` + cartao(nome, sub.map(linhaDispositivo).join(''));
}

/** Resumo geral. */
export function vistaResumo(lista, resumo, info) {
  const linhas = Object.entries(resumo)
    .filter(([, r]) => r.total > 0)
    .map(([k, r]) => `<tr><td>${esc(PROTOCOLOS[k].nome)}</td><td class="num">${r.total}</td>
      <td class="num">${r.bateria}</td>
      <td class="num">${r.criticos ? `<span class="etiq vermelha">${r.criticos}</span>` : '0'}</td>
      <td class="num">${r.indisponiveis ? `<span class="etiq laranja">${r.indisponiveis}</span>` : '0'}</td></tr>`)
    .join('');

  const tabela = linhas
    ? `<table><thead><tr><th>Protocolo</th><th class="num">Total</th><th class="num">A pilhas</th>
       <th class="num">Críticos</th><th class="num">Sem resposta</th></tr></thead><tbody>${linhas}</tbody></table>`
    : '<p class="vazio">Nenhum dispositivo encontrado.</p>';

  const criticos = lista.filter((d) => d.energia.classe === 'critica');
  const alerta = criticos.length
    ? cartao('A precisar de atenção', criticos.slice(0, 10).map(linhaDispositivo).join(''))
    : cartao('A precisar de atenção', '<p class="ok">Nenhuma bateria crítica. Está tudo bem.</p>');

  return cartao(`Ligado a ${esc(info.base)}`, 
    `<p class="nota">Home Assistant ${esc(info.versao || '?')} · ${lista.length} dispositivos · 
     atualizado em tempo real</p>${tabela}`) + alerta;
}

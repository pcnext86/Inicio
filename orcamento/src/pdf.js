// PDF do orçamento: totais, material por obra, tarefas e lista de compras.
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { FASES, FASE, ESTADOS, calcular, gerarTarefas, listaCompras, euro, numPT, nomesDivisoes, ATUALIZADO_POR } from './nucleo.js';

export function gerarPDF(casa, dados, { soCompras = false } = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const r = calcular(casa, dados);
  const lojaNome = Object.fromEntries(dados.lojas.map((l) => [l.id, l.nome]));
  const nomeDiv = nomesDivisoes(casa);
  let y = 15;
  const titulo = (t) => {
    if (y > 260) { doc.addPage(); y = 15; }
    doc.setFontSize(13); doc.setFont('helvetica', 'bold'); doc.text(t, 14, y); y += 3;
    doc.setFont('helvetica', 'normal');
  };
  const tabela = (head, body, extra = {}) => {
    autoTable(doc, { startY: y + 1, head: [head], body, styles: { fontSize: 8, cellPadding: 1.2 }, headStyles: { fillColor: [52, 73, 94] }, margin: { left: 14, right: 14 }, ...extra });
    y = doc.lastAutoTable.finalY + 8;
  };

  doc.setFontSize(17); doc.setFont('helvetica', 'bold');
  doc.text(soCompras ? `Lista de compras – ${casa.nome ?? 'Casa'}` : `Orçamento e obras – ${casa.nome ?? 'Casa'}`, 14, y); y += 6;
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(`${new Date().toLocaleString('pt-PT')} · casa.json revisão ${casa.revisao ?? '?'} · ${ATUALIZADO_POR}`, 14, y); y += 5;
  const t = r.totais;
  doc.text(`Total: ${euro(t.total)} (comprado ${euro(t.comprado)}, por comprar ${euro(t.porComprar)})` + (t.semPreco ? ` · ${t.semPreco} itens sem preço` : '') + (t.semQuantidade ? ` · ${t.semQuantidade} sem quantidade` : ''), 14, y);
  y += 8;

  if (!soCompras) {
    titulo('Totais por obra');
    tabela(['Obra', 'Total'], FASES.filter((f) => r.porObra[f.id] != null).map((f) => [f.nome, euro(r.porObra[f.id])]), { columnStyles: { 1: { halign: 'right' } } });
    titulo('Totais por divisão');
    tabela(['Divisão', 'Total'], Object.entries(r.porDivisao).map(([d, v]) => [d ? (nomeDiv[d] ?? d) : 'Geral', euro(v)]), { columnStyles: { 1: { halign: 'right' } } });
    for (const f of FASES) {
      const ls = r.linhas.filter((l) => l.obra === f.id && !l.excluido);
      if (!ls.length) continue;
      titulo(`Material – ${f.nome}`);
      tabela(['Item', 'Divisão', 'Qtd.', 'Un.', 'Loja', 'Preço', 'Subtotal', 'Comprado'],
        ls.map((l) => [l.nome + (l.detalhe ? `\n${l.detalhe}` : ''), l.nomeDivisao, numPT(l.quantidade), l.unidade, l.loja ? lojaNome[l.loja] : '—', euro(l.preco), euro(l.subtotal), l.comprado ? 'sim' : '']),
        { columnStyles: { 2: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } } });
    }
    titulo('Tarefas (pela ordem em que se fazem)');
    tabela(['#', 'Tarefa', 'Estado', 'Início', 'Fim', 'Nota'],
      gerarTarefas(casa, dados).map((x, i) => [i + 1, x.nome, ESTADOS[x.estado], x.inicio, x.fim, x.nota]));
  }

  for (const g of listaCompras(casa, dados)) {
    titulo(`Comprar em: ${g.loja}${g.total ? ` (${euro(g.total)})` : ''}`);
    tabela(['', 'Item', 'Divisão', 'Obra', 'Qtd.', 'Un.', 'Preço', 'Subtotal'],
      g.itens.map((l) => ['[ ]', l.nome, l.nomeDivisao, FASE[l.obra].nome, numPT(l.quantidade), l.unidade, euro(l.preco), euro(l.subtotal)]),
      { columnStyles: { 4: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } } });
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.text(`${i}/${n}`, 196, 290, { align: 'right' }); }
  return doc.output('datauristring').split(',')[1];
}

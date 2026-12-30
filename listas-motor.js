(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t, ms) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 4000); }
const LO = window.ListasObra;
const SEP = window.Casca ? ', ' : ' · ';
const CEL = window.Casca ? ' (tem login)' : ' 📱';
const clone = o => JSON.parse(JSON.stringify(o));
const CORES = ['#2f7fb8', '#d9701c', '#2f9a59', '#7b52b0', '#c23b2f', '#11a3a3', '#b54d86', '#8a9a1e', '#4d6a80', '#e39b1c'];
const ROT = { problema: 'Tipos de problema', comodo: 'Cômodos', servico: 'Serviços (travados pelas pendências e afetados pelas modificações)', local: 'Tipos de local', disciplina: 'Ofícios (quem corrige)' };
const CAMPO = { problema: 'tipo', comodo: 'comodo', servico: 'servico', local: 'local_tipo', disciplina: 'disciplina' };
const LISTAS4 = ['problema', 'comodo', 'servico', 'local'];
const OBRIG = [['descricao', 'Descrição'], ['prazo', 'Prazo'], ['observacoes', 'Observações'], ['ponto', 'Local na planta (quando houver planta)'], ['bloqueios', 'Serviços travados']];
const PRI = [['critica', 'Crítica'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']];

let NV = null, sb = null, OBRA = new URLSearchParams(location.search).get('obra') || '', OBRA_NOME = '';
let PADRAO = null, CFG = null, PLANTAS = [], USO = [], OBRAS = [];
let ESC = OBRA ? 'obra' : 'padrao', ABA = new URLSearchParams(location.search).get('aba') || 'problema';
let ED = null;         // cópia em edição: {listas:{problema,comodo,servico,local}, disciplina:[...], pavimentos, regras, listasMudou}
let RENOMES = [];      // {campo, de, para, global}
let SUJO = false;

/* ---------------- carregar ---------------- */
async function carregar() {
  const [lp, uso] = await Promise.all([sb.from('pend_listas').select('tipo,valor,ordem,extra').order('ordem'),
    NV.todas(() => sb.from('pendencias').select('obra,tipo,comodo,local_tipo,disciplina,pavimento,bloqueios').order('id'))]);
  if (lp.error) throw lp.error; if (uso.error) throw uso.error;   // sem o uso, um item usado pareceria livre para apagar
  PADRAO = LO.deTabela(lp.data); USO = uso.data;
  if (OBRA) {
    let c = await sb.from('pend_config').select('pavimentos,regras,listas').eq('obra', OBRA).maybeSingle();
    if (c.error) { c = await sb.from('pend_config').select('pavimentos').eq('obra', OBRA).maybeSingle(); if (c.data) c.data.semColunas = true; }
    CFG = Object.assign({ pavimentos: [], regras: {}, listas: null }, c.data || {});
    const o = await NV.obras.obter(OBRA); OBRA_NOME = o ? o.nome : OBRA;
    let pl = await sb.from('pend_plantas').select('pavimento,elevacao').eq('obra', OBRA); if (pl.error) pl = await sb.from('pend_plantas').select('pavimento').eq('obra', OBRA);
    PLANTAS = pl.error ? [] : (pl.data || []);
    await carregarFunc();
  }
  try { OBRAS = await NV.obras.listar(); } catch (e) { OBRAS = []; }
  iniciarEdicao();
}
function iniciarEdicao() {
  const base = ESC === 'obra' && CFG && CFG.listas ? LO.efetivas(PADRAO, CFG.listas) : PADRAO;
  const marca = arr => arr.map(x => Object.assign(clone(x), { _orig: x.valor }));
  ED = { listas: {}, disciplina: marca(PADRAO.disciplina), listasMudou: false,
    pavimentos: CFG ? clone(CFG.pavimentos || []).map(p => Object.assign(p, { _orig: p.nome })) : [],
    regras: CFG ? LO.normRegras(CFG.regras) : LO.normRegras({}) };
  for (const t of LISTAS4) ED.listas[t] = marca(base[t]);
  RENOMES = []; sujo(false);
}
function sujo(v) { SUJO = v; $('barra').hidden = !v; }
const lista = t => t === 'disciplina' ? ED.disciplina : ED.listas[t];
const ativosDe = t => lista(t).filter(x => x.ativo !== false).map(x => x.valor);
function usoDe(t, v) {
  const daObra = p => ESC !== 'obra' || p.obra === OBRA;
  if (t === 'servico') return USO.filter(p => daObra(p) && (p.bloqueios || []).some(b => b.servico === v)).length;
  return USO.filter(p => (t === 'disciplina' || daObra(p)) && p[CAMPO[t]] === v).length;
}

/* ---------------- tela ---------------- */
function render() {
  const abas = [['problema', 'Problemas'], ['comodo', 'Cômodos'], ['servico', 'Serviços'], ['local', 'Locais'], ['disciplina', 'Ofícios']]
    .concat(ESC === 'obra' ? [['func', 'Funcionários'], ['pavs', 'Pavimentos e unidades'], ['tipos', 'Tipologias'], ['regras', 'Regras'], ['conferir', 'Conferir e simular']] : []).concat([['planilha', 'Planilha']]);
  if (!abas.some(a => a[0] === ABA)) ABA = 'problema';
  const nAv = ESC === 'obra' ? avisos().filter(a => !a.ok).length : 0;
  $('main').innerHTML = `
    <div class="escopo"><div class="seg" role="group" aria-label="Escopo">${OBRA ? `<button data-esc="obra" aria-pressed="${ESC === 'obra'}">Esta obra: ${esc(OBRA_NOME)}</button>` : ''}<button data-esc="padrao" aria-pressed="${ESC === 'padrao'}">Padrão da empresa</button></div>
      <span class="info">${ESC === 'padrao' ? 'O padrão vale para as obras que não têm listas próprias e é a base de toda obra nova. Os ofícios são sempre do padrão da empresa e valem para todas as obras.'
        : CFG.listas ? 'Esta obra tem <b>listas próprias</b> (problemas, cômodos, serviços e locais). Pavimentos, tipologias e regras são sempre da obra.'
        : 'Esta obra usa as listas do <b>padrão da empresa</b>. Ao mudar problemas, cômodos, serviços ou locais aqui, ela passa a ter listas próprias.'}</span>
      ${ESC === 'obra' ? `<button class="btn sm ghost" id="bCopiar" type="button">Copiar de outra obra…</button>${CFG.listas ? '<button class="btn sm ghost" id="bPadrao" type="button">Voltar ao padrão da empresa</button>' : ''}` : ''}</div>
    ${CFG && CFG.semColunas && ESC === 'obra' ? '<div class="aviso">Rode o arquivo <b>banco.sql</b> no Supabase para salvar listas e regras desta obra.</div>' : ''}
    <div class="tabs">${abas.map(([k, t]) => `<button class="tab" data-aba="${k}" aria-pressed="${ABA === k}">${t}${k === 'conferir' && nAv ? `<span class="n">${nAv}</span>` : ''}</button>`).join('')}</div>
    <div id="corpo"></div>`;
  $('main').querySelectorAll('[data-esc]').forEach(b => b.onclick = () => { if (b.dataset.esc === ESC) return; if (SUJO && !confirm('Descartar as alterações não salvas?')) return; ESC = b.dataset.esc; iniciarEdicao(); render(); });
  $('main').querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { ABA = b.dataset.aba; render(); });
  if ($('bCopiar')) $('bCopiar').onclick = formCopiar;
  if ($('bPadrao')) $('bPadrao').onclick = () => { if (!confirm('Voltar esta obra às listas do padrão da empresa? As listas próprias dela deixam de valer (pavimentos, tipologias e regras continuam).')) return;
    for (const t of LISTAS4) ED.listas[t] = PADRAO[t].map(x => Object.assign(clone(x), { _orig: x.valor })); ED.listasMudou = 'padrao'; sujo(true); render(); };
  if (LISTAS4.includes(ABA) || ABA === 'disciplina') telaLista(ABA);
  else if (ABA === 'func') telaFunc(); else if (ABA === 'pavs') telaPavs(); else if (ABA === 'tipos') telaTipos(); else if (ABA === 'regras') telaRegras(); else if (ABA === 'conferir') telaConferir(); else telaPlanilha();
}

/* ---------------- listas (problemas, cômodos, serviços, locais, disciplinas) ---------------- */
function telaLista(t) {
  const L = lista(t);
  const discs = ED.disciplina.filter(x => x.ativo !== false).map(x => x.valor);
  $('corpo').innerHTML = `<div class="box"><h3>${ROT[t]}${t === 'disciplina' ? SEP + 'padrão da empresa' : ''}</h3>
    <p class="muted" style="margin:0">Arraste (⋮⋮) ou use ↑ ↓ para mudar a ordem. <b>Desativar</b> tira do formulário, mas mantém nas pendências antigas e nos filtros. Renomear atualiza as pendências que já usam o nome${t === 'disciplina' ? ' (em todas as obras), as pessoas de Campo e os funcionários' : ''}. Só dá para apagar o que nunca foi usado.</p>
    <div class="itens" id="itens">${L.map((x, i) => { const u = usoDe(t, x._orig || x.valor);
      return `<div class="it${x.ativo === false ? ' off' : ''}" draggable="true" data-i="${i}">
        <span class="mao" title="Arrastar">⋮⋮</span><input class="nm" data-nm="${i}" value="${esc(x.valor)}" aria-label="Nome">
        <span class="ac"><span class="uso">${u ? 'usado em ' + u : 'sem uso'}</span><label><input type="checkbox" data-at="${i}" ${x.ativo !== false ? 'checked' : ''}> ativo</label>
          <button type="button" data-up="${i}" aria-label="Subir">↑</button><button type="button" data-dn="${i}" aria-label="Descer">↓</button>${u ? '' : `<button type="button" data-rm="${i}" aria-label="Apagar">✕</button>`}</span>
        ${t === 'problema' ? `<span class="ex">Ofício sugerido <select data-dsug="${i}"><option value="">—</option>${discs.concat(x.extra.disciplina && !discs.includes(x.extra.disciplina) ? [x.extra.disciplina] : []).map(d => `<option ${d === x.extra.disciplina ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
          <label><input type="checkbox" data-seg="${i}" ${x.extra.seguranca || x.extra.disciplina === 'Segurança' ? 'checked' : ''}> é de segurança</label></span>` : ''}
        ${t === 'servico' ? `<span class="ex">Equipe padrão <select data-osug="${i}"><option value="">—</option>${discs.concat(x.extra.oficio && !discs.includes(x.extra.oficio) ? [x.extra.oficio] : []).map(d => `<option ${d === x.extra.oficio ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select> <span class="muted">(já vem preenchida nas modificações)</span></span>` : ''}
        ${t === 'local' ? `<span class="ex">Depois do local, perguntar <input type="text" data-opc="${i}" value="${esc((x.extra.opcoes || []).join('; '))}" placeholder="ex.: Esquerda; Direita (vazio = não pergunta)" style="min-width:240px"></span>` : ''}
        ${t === 'disciplina' ? `<span class="ex">Grupo (opcional, só para organizar) <input type="text" data-grp="${i}" value="${esc(x.extra.grupo || '')}" placeholder="ex.: Drywall e forro"></span>` : ''}
        ${x._orig && x._orig !== x.valor ? `<span class="ren">Era “${esc(x._orig)}”: ${u} pendência(s) serão atualizadas ao salvar.</span>` : ''}
      </div>`; }).join('')}</div>
    <div class="add"><input id="novo" placeholder="Novo item…" aria-label="Novo item"><button class="btn sm" id="bAdd" type="button">+ Adicionar</button></div></div>`;
  const C = $('corpo');
  const mudou = () => { if (t !== 'disciplina') ED.listasMudou = ED.listasMudou || true; sujo(true); };
  C.querySelectorAll('[data-nm]').forEach(inp => inp.onchange = () => { const x = L[+inp.dataset.nm], v = inp.value.trim(); if (!v) { inp.value = x.valor; return; }
    if (L.some((y, j) => j !== +inp.dataset.nm && y.valor === v)) { toast('Já existe “' + v + '” nesta lista.'); inp.value = x.valor; return; }
    renomearDentro(t, x.valor, v); x.valor = v; mudou(); telaLista(t); });
  C.querySelectorAll('[data-at]').forEach(c => c.onchange = () => { L[+c.dataset.at].ativo = c.checked; mudou(); telaLista(t); });
  C.querySelectorAll('[data-up]').forEach(b => b.onclick = () => mover(L, +b.dataset.up, -1, t, mudou));
  C.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => mover(L, +b.dataset.dn, 1, t, mudou));
  C.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { L.splice(+b.dataset.rm, 1); mudou(); telaLista(t); });
  C.querySelectorAll('[data-dsug]').forEach(s => s.onchange = () => { L[+s.dataset.dsug].extra.disciplina = s.value || undefined; mudou(); });
  C.querySelectorAll('[data-osug]').forEach(s => s.onchange = () => { L[+s.dataset.osug].extra.oficio = s.value || undefined; mudou(); });
  C.querySelectorAll('[data-seg]').forEach(s => s.onchange = () => { L[+s.dataset.seg].extra.seguranca = s.checked; mudou(); });
  C.querySelectorAll('[data-opc]').forEach(s => s.onchange = () => { const o = [...new Set(s.value.split(/[;,]/).map(v => v.trim()).filter(Boolean))]; if (o.length) L[+s.dataset.opc].extra.opcoes = o; else delete L[+s.dataset.opc].extra.opcoes; mudou(); });
  C.querySelectorAll('[data-grp]').forEach(s => s.onchange = () => { const g = s.value.trim(); if (g) L[+s.dataset.grp].extra.grupo = g; else delete L[+s.dataset.grp].extra.grupo; mudou(); });
  const add = () => { const v = $('novo').value.trim(); if (!v) return; if (L.some(y => y.valor === v)) { toast('Já existe.'); return; } L.push({ valor: v, ordem: L.length + 1, extra: {}, ativo: true }); mudou(); telaLista(t); $('novo').focus(); };
  $('bAdd').onclick = add; $('novo').onkeydown = e => { if (e.key === 'Enter') add(); };
  arrastar(C.querySelector('#itens'), '.it', (de, para) => { const [x] = L.splice(de, 1); L.splice(para, 0, x); mudou(); telaLista(t); });
}
function mover(L, i, d, t, mudou) { const j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; mudou(); telaLista(t); }
// arrastar para reordenar (computador); no celular, ↑ ↓
function arrastar(box, sel, fn) {
  if (!box) return; let de = null;
  box.querySelectorAll(sel).forEach(el => {
    el.addEventListener('dragstart', e => { de = +el.dataset.i; el.classList.add('arrastando'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(de)); } catch (x) {} });
    el.addEventListener('dragend', () => el.classList.remove('arrastando'));
    el.addEventListener('dragover', e => { e.preventDefault(); });
    el.addEventListener('drop', e => { e.preventDefault(); const para = +el.dataset.i; if (de != null && de !== para) fn(de, para); de = null; });
  });
}
// renomear um item também dentro das regras desta edição (tipologias, locais por pavimento, disciplinas sugeridas)
function renomearDentro(t, de, para) {
  RENOMES.push({ campo: CAMPO[t], de, para, global: t === 'disciplina' || ESC === 'padrao' });
  if (t === 'comodo') for (const tp of ED.regras.tipologias) tp.comodos = tp.comodos.map(c => c === de ? para : c);
  if (t === 'local') for (const p of ED.pavimentos) if (p.locais) p.locais = p.locais.map(c => c === de ? para : c);
  if (t === 'disciplina') { for (const x of ED.listas.problema) if (x.extra.disciplina === de) x.extra.disciplina = para; for (const x of ED.listas.servico) if (x.extra.oficio === de) x.extra.oficio = para; }
}

/* ---------------- pavimentos, unidades e locais por pavimento ---------------- */
function locaisEfetivos(p) { if (p.locais && p.locais.length) return p.locais; const todos = ativosDe('local'); return (p.unidades || []).length ? todos : todos.filter(v => v !== 'Apartamento'); }
function telaPavs() {
  const P = ED.pavimentos; const nomes = P.map(p => p.nome);
  const MAPA = LO.mapaPlantas(P, PLANTAS), ORD = LO.ordenarPlantas(PLANTAS);
  const doModelo = ORD.filter(n => !nomes.includes(n) && !Object.values(MAPA).includes(n));
  const locs = ativosDe('local');
  $('corpo').innerHTML = `<div class="box"><h3>Pavimentos e unidades (de baixo para cima)</h3>
    <p class="muted" style="margin:0">Os nomes podem ser diferentes dos do modelo IFC: a planta é ligada pelo nome igual e os demais pela ordem de altura (térreo ligado → o próximo é o 2º pavimento). Se algum ficar errado, escolha a planta certa na linha. Unidades separadas por vírgula.</p>
    <div class="itens" id="pavs">${P.map((p, i) => `<div class="pv" draggable="true" data-i="${i}"><span class="mao" title="Arrastar">⋮⋮</span>
      <input data-pn="${i}" value="${esc(p.nome)}" aria-label="Nome do pavimento"><input data-pu="${i}" value="${esc((p.unidades || []).join(', '))}" placeholder="sem unidades" aria-label="Unidades">
      ${ORD.length ? `<select data-ppl="${i}" aria-label="Planta do IFC" title="Planta do modelo IFC"><option value="">Planta: automática${MAPA[p.nome] && !p.planta ? ' (' + esc(MAPA[p.nome]) + ')' : ' (nenhuma)'}</option>${ORD.map(n => `<option value="${esc(n)}" ${p.planta === n ? 'selected' : ''}>Planta: ${esc(n)}</option>`).join('')}</select>` : ''}
      <span class="ac"><span class="uso">${(p.unidades || []).length} un.</span><button type="button" data-pup="${i}">↑</button><button type="button" data-pdn="${i}">↓</button>${USO.some(x => x.obra === OBRA && x.pavimento === (p._orig || p.nome)) ? '' : `<button type="button" data-prm="${i}">✕</button>`}</span></div>`).join('')}</div>
    <div class="add"><input id="novoPav" placeholder="Novo pavimento (ex.: Pavimento 12)"><button class="btn sm" id="bAddPav" type="button">+ Pavimento</button>
      ${doModelo.length ? `<button class="btn sm ghost" id="bModelo" type="button">+ ${doModelo.length} pavimento(s) do modelo IFC</button>` : ''}</div></div>
  <div class="box"><h3>Gerador de unidades</h3>
    <div class="ger"><label>Do pavimento<select id="gDe">${P.map((p, i) => `<option value="${i}">${esc(p.nome)}</option>`).join('')}</select></label>
      <label>até<select id="gAte">${P.map((p, i) => `<option value="${i}" ${i === P.length - 1 ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
      <label>Finais de<input id="gF1" type="number" min="1" max="99" value="1" style="width:70px"></label><label>até<input id="gF2" type="number" min="1" max="99" value="12" style="width:70px"></label>
      <label class="chk" style="text-transform:none;letter-spacing:0;font:500 .88rem var(--f-body)"><input type="checkbox" id="gSub"> substituir as unidades que já existem</label>
      <button class="btn sm" id="bGerar" type="button">Gerar</button></div>
    <p class="muted" style="margin:0">O número é o do pavimento seguido do final: Pavimento 04 + finais 01 a 12 → 401 … 412. Unidades sem número (Zelador, Terraço) entram digitando na linha do pavimento.</p></div>
  <div class="box"><h3>Locais de cada pavimento</h3>
    <p class="muted" style="margin:0">Marque os locais que existem em cada pavimento. Linha sem nenhuma marcação própria (marcas apagadas) mostra todos os locais, e “Apartamento” só onde há unidades. <button class="btn sm ghost" id="bLimpaLoc" type="button">Tirar as regras de todos</button></p>
    <div class="tbl"><table class="mx"><thead><tr><th>Pavimento</th>${locs.map(l => `<th>${esc(l)}</th>`).join('')}<th></th></tr></thead><tbody>
      ${P.map((p, i) => { const ef = locaisEfetivos(p), reg = !!(p.locais && p.locais.length);
        return `<tr><td>${esc(p.nome)}</td>${locs.map(l => `<td class="${reg ? '' : 'impl'}"><input type="checkbox" data-lx="${i}" data-l="${esc(l)}" ${ef.includes(l) ? 'checked' : ''} aria-label="${esc(l)} no ${esc(p.nome)}"></td>`).join('')}
        <td>${reg ? `<button class="btn sm ghost" data-lsem="${i}" type="button">sem regra</button>` : '<span class="muted">todos</span>'}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  const C = $('corpo'); const mud = () => { sujo(true); telaPavs(); };
  C.querySelectorAll('[data-pn]').forEach(i => i.onchange = () => { const p = P[+i.dataset.pn], v = i.value.trim(); if (!v || P.some((q, j) => j !== +i.dataset.pn && q.nome === v)) { i.value = p.nome; toast('Nome vazio ou repetido.'); return; }
    RENOMES.push({ campo: 'pavimento', de: p.nome, para: v, global: false }); p.nome = v; mud(); });
  C.querySelectorAll('[data-ppl]').forEach(s => s.onchange = () => { const p = P[+s.dataset.ppl]; if (s.value) p.planta = s.value; else delete p.planta; mud(); });
  C.querySelectorAll('[data-pu]').forEach(i => i.onchange = () => { P[+i.dataset.pu].unidades = [...new Set(i.value.split(',').map(x => x.trim()).filter(Boolean))]; mud(); });
  C.querySelectorAll('[data-pup]').forEach(b => b.onclick = () => { const k = +b.dataset.pup; if (k > 0) { [P[k - 1], P[k]] = [P[k], P[k - 1]]; mud(); } });
  C.querySelectorAll('[data-pdn]').forEach(b => b.onclick = () => { const k = +b.dataset.pdn; if (k < P.length - 1) { [P[k + 1], P[k]] = [P[k], P[k + 1]]; mud(); } });
  C.querySelectorAll('[data-prm]').forEach(b => b.onclick = () => { if (confirm('Tirar o ' + P[+b.dataset.prm].nome + '?')) { P.splice(+b.dataset.prm, 1); mud(); } });
  arrastar(C.querySelector('#pavs'), '.pv', (de, para) => { const [x] = P.splice(de, 1); P.splice(para, 0, x); mud(); });
  const addPav = () => { const v = $('novoPav').value.trim(); if (!v || P.some(p => p.nome === v)) return; P.push({ nome: v, unidades: [] }); mud(); };
  $('bAddPav').onclick = addPav; $('novoPav').onkeydown = e => { if (e.key === 'Enter') addPav(); };
  if ($('bModelo')) $('bModelo').onclick = () => { for (const n of doModelo) P.push({ nome: n, unidades: [] }); mud(); toast(doModelo.length + ' pavimento(s) adicionados. Ajuste a ordem se precisar.'); };
  $('bGerar').onclick = () => { const a = +$('gDe').value, b = +$('gAte').value, f1 = +$('gF1').value, f2 = +$('gF2').value; if (!(f1 >= 1 && f2 >= f1)) { toast('Finais inválidos.'); return; }
    let n = 0, sem = [];
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) { const p = P[i]; const num = LO.numeroPav(p.nome); if (num == null) { sem.push(p.nome); continue; }
      const novos = []; for (let f = f1; f <= f2; f++) novos.push(String(num * 100 + f)); const todas = $('gSub').checked ? novos : [...new Set((p.unidades || []).concat(novos))];
      // números em ordem; unidades com nome (Zelador, Terraço) no fim
      p.unidades = todas.filter(x => /^\d+$/.test(x)).sort((a, z) => a - z).concat(todas.filter(x => !/^\d+$/.test(x))); n += novos.length; }
    mud(); toast(n + ' unidade(s) geradas' + (sem.length ? '. Sem número no nome (ignorados): ' + sem.join(', ') : '.'), 6000); };
  C.querySelectorAll('[data-lx]').forEach(c => c.onchange = () => { const p = P[+c.dataset.lx]; const ef = new Set(locaisEfetivos(p)); if (c.checked) ef.add(c.dataset.l); else ef.delete(c.dataset.l);
    p.locais = ativosDe('local').filter(l => ef.has(l)).concat((p.locais || []).filter(l => !ativosDe('local').includes(l) && ef.has(l))); mud(); });
  C.querySelectorAll('[data-lsem]').forEach(b => b.onclick = () => { delete P[+b.dataset.lsem].locais; mud(); });
  $('bLimpaLoc').onclick = () => { if (!confirm('Tirar a regra de locais de todos os pavimentos?')) return; P.forEach(p => delete p.locais); mud(); };
}

/* ---------------- tipologias: cômodos por tipo de apartamento ---------------- */
const corTip = id => CORES[Math.max(0, ED.regras.tipologias.findIndex(t => t.id === id)) % CORES.length];
const todasUnidades = () => ED.pavimentos.flatMap(p => (p.unidades || []).map(u => ({ u, pav: p.nome })));
function telaTipos() {
  const R = ED.regras; const T = R.tipologias; const coms = ativosDe('comodo');
  const finais = [...new Set(todasUnidades().map(x => LO.finalDe(x.u)).filter(Boolean))].sort();
  $('corpo').innerHTML = `<div class="box"><h3>Tipologias de apartamento</h3>
    <p class="muted" style="margin:0">Cada tipologia tem os seus cômodos. Ligue as tipologias aos finais (abaixo) e marque exceções unidade por unidade no quadro.</p>
    ${T.map((t, i) => `<div class="tp"><div class="cab"><span class="cor" style="background:${corTip(t.id)}"></span><input data-tn="${i}" value="${esc(t.nome)}" aria-label="Nome da tipologia">
      <span class="uso">${todasUnidades().filter(x => LO.tipologiaDe(R, x.u) === t).length} un.</span><button class="btn sm danger" data-trm="${i}" type="button">Apagar</button></div>
      <div class="chips">${coms.concat(t.comodos.filter(c => !coms.includes(c))).map(c => `<button type="button" data-tc="${i}" data-c="${esc(c)}" aria-pressed="${t.comodos.includes(c)}">${esc(c)}</button>`).join('')}</div></div>`).join('') || '<p class="muted" style="margin:0">Nenhuma tipologia ainda.</p>'}
    <div class="add"><input id="novaTip" placeholder="Nova tipologia (ex.: Tipo A – suíte + 1 dorm.)"><button class="btn sm" id="bAddTip" type="button">+ Tipologia</button></div></div>
  <div class="box"><h3>Por final do apartamento</h3>
    ${finais.length ? `<div class="grid4">${finais.map(f => `<div class="fld"><label>Final ${f}</label><select data-fin="${f}"><option value="">— sem tipologia</option>${T.map(t => `<option value="${t.id}" ${R.finais[f] === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></div>`).join('')}</div>`
      : '<p class="muted" style="margin:0">Cadastre as unidades em “Pavimentos e unidades” primeiro.</p>'}</div>
  <div class="box"><h3>Quadro: pavimento × apartamento</h3>
    <div class="leg">${T.map(t => `<span><span class="cor" style="background:${corTip(t.id)}"></span> ${esc(t.nome)}</span>`).join('')}<span><span class="un sem">tracejado</span> sem tipologia (mostra todos os cômodos)</span><span><span class="un exc">borda grossa</span> exceção</span></div>
    <p class="muted" style="margin:0">Toque numa unidade para mudar a tipologia só dela.</p>
    <div class="quadro">${ED.pavimentos.filter(p => (p.unidades || []).length).map(p => `<div class="qrow"><b>${esc(p.nome)}</b><div>${p.unidades.map(u => { const tp = LO.tipologiaDe(R, u), exc = !!R.unidades[u];
      return `<span class="un${tp ? '' : ' sem'}${exc ? ' exc' : ''}" data-un="${esc(u)}" role="button" tabindex="0" title="${esc(tp ? tp.nome : 'sem tipologia')}${exc ? ' (exceção)' : ''}" ${tp ? `style="border-color:${corTip(tp.id)};color:${corTip(tp.id)}"` : ''}>${esc(u)}</span>`; }).join('')}</div></div>`).join('') || '<p class="muted" style="margin:0">Nenhuma unidade cadastrada.</p>'}</div></div>`;
  const C = $('corpo'); const mud = () => { sujo(true); telaTipos(); };
  C.querySelectorAll('[data-tn]').forEach(i => i.onchange = () => { const v = i.value.trim(); if (v) { T[+i.dataset.tn].nome = v; sujo(true); } });
  C.querySelectorAll('[data-trm]').forEach(b => b.onclick = () => { const t = T[+b.dataset.trm]; if (!confirm('Apagar a tipologia “' + t.nome + '”? As unidades ligadas a ela ficam sem tipologia.')) return;
    T.splice(+b.dataset.trm, 1); for (const k of Object.keys(R.finais)) if (R.finais[k] === t.id) delete R.finais[k]; for (const k of Object.keys(R.unidades)) if (R.unidades[k] === t.id) delete R.unidades[k]; mud(); });
  C.querySelectorAll('[data-tc]').forEach(b => b.onclick = () => { const t = T[+b.dataset.tc], c = b.dataset.c; const k = t.comodos.indexOf(c); if (k >= 0) t.comodos.splice(k, 1); else { t.comodos.push(c); t.comodos.sort((a, z) => coms.indexOf(a) - coms.indexOf(z)); } mud(); });
  const addTip = () => { const v = $('novaTip').value.trim(); if (!v) return; T.push({ id: 't' + Date.now().toString(36), nome: v, comodos: [] }); mud(); };
  $('bAddTip').onclick = addTip; $('novaTip').onkeydown = e => { if (e.key === 'Enter') addTip(); };
  C.querySelectorAll('[data-fin]').forEach(s => s.onchange = () => { if (s.value) R.finais[s.dataset.fin] = s.value; else delete R.finais[s.dataset.fin]; mud(); });
  C.querySelectorAll('[data-un]').forEach(el => { const abrir = () => { const u = el.dataset.un; const pelo = R.finais[LO.finalDe(u)]; const tf = T.find(t => t.id === pelo);
    el.innerHTML = `<select aria-label="Tipologia de ${esc(u)}"><option value="">${esc(u)}: seguir o final (${esc(tf ? tf.nome : 'sem tipologia')})</option>${T.map(t => `<option value="${t.id}" ${R.unidades[u] === t.id ? 'selected' : ''}>${esc(u)}: ${esc(t.nome)}</option>`).join('')}</select>`;
    const s = el.querySelector('select'); s.focus(); s.onchange = () => { if (s.value) R.unidades[u] = s.value; else delete R.unidades[u]; mud(); }; s.onblur = () => setTimeout(telaTipos, 150); el.onclick = null; };
    el.onclick = abrir; el.onkeydown = e => { if (e.key === 'Enter') abrir(); }; });
}

/* ---------------- regras: prazos e campos obrigatórios ---------------- */
function telaRegras() {
  const R = ED.regras;
  $('corpo').innerHTML = `<div class="box"><h3>Prazo sugerido por prioridade (dias)</h3>
    <div class="grid4">${PRI.map(([k, n]) => `<div class="fld"><label for="pz_${k}">${n}</label><input id="pz_${k}" type="number" min="0" max="365" value="${R.prazos[k]}" data-pz="${k}"></div>`).join('')}</div>
    <p class="muted" style="margin:0">Ao escolher a prioridade, o prazo da pendência é preenchido com hoje + estes dias (dá para mudar na hora).</p></div>
  <div class="box"><h3>Campos obrigatórios nesta obra</h3>
    <p class="muted" style="margin:0">Fotos do antes, pavimento, local, apartamento e cômodo, tipo, responsável pela correção e prioridade são sempre obrigatórios. Marque os outros que esta obra exige.</p>
    ${OBRIG.map(([k, n]) => `<label class="chk"><input type="checkbox" data-ob="${k}" ${R.obrigatorios[k] ? 'checked' : ''}> ${n}</label>`).join('')}</div>`;
  $('corpo').querySelectorAll('[data-pz]').forEach(i => i.onchange = () => { const v = Math.max(0, Math.min(365, parseInt(i.value, 10) || 0)); R.prazos[i.dataset.pz] = v; i.value = v; sujo(true); });
  $('corpo').querySelectorAll('[data-ob]').forEach(c => c.onchange = () => { R.obrigatorios[c.dataset.ob] = c.checked; sujo(true); });
}

/* ---------------- conferir e simular ---------------- */
function avisos() {
  if (!ED || ESC !== 'obra') return [];
  const R = ED.regras, out = []; const uns = todasUnidades();
  const semTip = uns.filter(x => LO.finalDe(x.u) && !LO.tipologiaDe(R, x.u));
  if (R.tipologias.length && semTip.length) out.push({ t: semTip.length + ' apartamento(s) com número sem tipologia (mostram todos os cômodos): ' + semTip.slice(0, 12).map(x => x.u).join(', ') + (semTip.length > 12 ? '…' : '') });
  for (const t of R.tipologias) { if (!t.comodos.length) out.push({ t: 'A tipologia “' + t.nome + '” não tem cômodos.' }); const inat = t.comodos.filter(c => !ativosDe('comodo').includes(c)); if (inat.length) out.push({ t: 'A tipologia “' + t.nome + '” usa cômodo(s) desativado(s) ou fora da lista: ' + inat.join(', ') }); }
  const comRegra = ED.pavimentos.filter(p => p.locais && p.locais.length);
  if (comRegra.length) { const usados = new Set(comRegra.flatMap(p => p.locais)); const nunca = ativosDe('local').filter(l => !usados.has(l) && ED.pavimentos.every(p => p.locais && p.locais.length)); if (nunca.length) out.push({ t: 'Local que não aparece em nenhum pavimento: ' + nunca.join(', ') }); }
  for (const p of ED.pavimentos) { if (p.locais && p.locais.includes('Apartamento') && !(p.unidades || []).length) out.push({ t: p.nome + ' tem “Apartamento” nos locais, mas nenhuma unidade cadastrada.' }); if ((p.unidades || []).length && p.locais && p.locais.length && !p.locais.includes('Apartamento')) out.push({ t: p.nome + ' tem unidades, mas “Apartamento” não está nos locais dele.' }); }
  const semDisc = ED.listas.problema.filter(x => x.ativo !== false && !x.extra.disciplina); if (semDisc.length) out.push({ t: 'Tipo(s) de problema sem ofício sugerido: ' + semDisc.map(x => x.valor).join(', ') });
  if (ED.pavimentos.length && PLANTAS.length) { const M = LO.mapaPlantas(ED.pavimentos, PLANTAS); const fora = ED.pavimentos.filter(p => !M[p.nome]).map(p => p.nome); if (fora.length) out.push({ t: 'Pavimento(s) sem planta do IFC (escolha a planta em Pavimentos e unidades): ' + fora.join(', ') }); }
  if (!out.length) out.push({ ok: true, t: 'Nenhum problema encontrado na configuração.' });
  return out;
}
function telaConferir() {
  const P = ED.pavimentos;
  $('corpo').innerHTML = `<div class="box"><h3>Conferência</h3><ul class="avs">${avisos().map(a => `<li class="${a.ok ? 'ok' : ''}">${esc(a.t)}</li>`).join('')}</ul></div>
  <div class="box"><h3>Simular o formulário</h3><p class="muted" style="margin:0">Veja as opções que a equipe vai ter (com as alterações ainda não salvas).</p>
    <div class="sim"><div class="fld"><label for="sPav">Pavimento</label><select id="sPav"><option value="">Escolha…</option>${P.map(p => `<option>${esc(p.nome)}</option>`).join('')}</select></div>
      <div class="fld"><label for="sLoc">Local</label><select id="sLoc" disabled></select></div>
      <div class="fld"><label for="sUn">Apartamento</label><select id="sUn" disabled></select></div></div>
    <div id="sRes" class="muted"></div></div>`;
  const pav = () => P.find(p => p.nome === $('sPav').value);
  $('sPav').onchange = () => { const p = pav(); $('sLoc').innerHTML = p ? '<option value="">Escolha…</option>' + locaisEfetivos(p).map(l => `<option>${esc(l)}</option>`).join('') : ''; $('sLoc').disabled = !p; $('sUn').innerHTML = ''; $('sUn').disabled = true;
    $('sRes').innerHTML = p ? 'Locais disponíveis: <b>' + locaisEfetivos(p).map(esc).join(', ') + '</b>' + (p.locais && p.locais.length ? '' : ' (sem regra própria)') : ''; };
  $('sLoc').onchange = () => { const p = pav(); const ap = $('sLoc').value === 'Apartamento'; $('sUn').disabled = !ap;
    $('sUn').innerHTML = ap ? '<option value="">Escolha…</option>' + (p.unidades || []).map(u => `<option>${esc(u)}</option>`).join('') : ''; if (!ap) { const o = ((ED.listas.local.find(x => x.valor === $('sLoc').value) || {}).extra || {}).opcoes || [];
      $('sRes').innerHTML = !$('sLoc').value ? '' : o.length ? 'Depois pergunta: <b>' + o.map(esc).join(', ') + '</b>' : $('sLoc').value === 'Outro' ? 'Pede para escrever qual local.' : 'Não pede mais nada (detalhe opcional).'; } };
  $('sUn').onchange = () => { const u = $('sUn').value; if (!u) return; const tp = LO.tipologiaDe(ED.regras, u);
    $('sRes').innerHTML = (tp ? 'Tipologia <b>' + esc(tp.nome) + '</b>' + (ED.regras.unidades[u] ? ' (exceção desta unidade)' : ' (pelo final ' + LO.finalDe(u) + ')') : 'Sem tipologia') + SEP + 'cômodos: <b>' + (tp ? tp.comodos : ativosDe('comodo')).map(esc).join(', ') + '</b>'; };
}

/* ---------------- planilha (Excel): exportar e importar ---------------- */
const carregarScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('não foi possível carregar ' + src)); document.head.appendChild(s); });
const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const simNao = v => v ? 'sim' : 'não';
const ehSim = v => /^(s|sim|x|1|true|verdadeiro)$/i.test(String(v || '').trim());
function telaPlanilha() {
  $('corpo').innerHTML = `<div class="box"><h3>Planilha</h3>
    <p class="muted" style="margin:0">Baixe as listas${ESC === 'obra' ? ', os pavimentos, as unidades e as tipologias desta obra' : ' do padrão da empresa'} em Excel, edite na planilha e suba de volta. Ao subir, o que estiver na planilha substitui o que está aqui (você confere antes de salvar).</p>
    <div class="add"><button class="btn" id="bExp" type="button">Baixar planilha</button><label class="btn ghost" style="cursor:pointer">Subir planilha<input type="file" id="fImp" accept=".xlsx,.xls" hidden></label></div>
    <p class="muted" style="margin:0">Abas da planilha: Problemas (Nome, Disciplina sugerida, Segurança, Ativo)${SEP}Cômodos${SEP}Serviços${SEP}Locais (Nome, Ativo)${ESC === 'obra' ? SEP + 'Pavimentos (Pavimento, Unidades, Locais)' + SEP + 'Tipologias (Tipologia, Cômodos, Finais)' + SEP + 'Exceções (Unidade, Tipologia)' : SEP + 'Disciplinas (Nome, Grupo, Ativo)'}.</p></div>`;
  $('bExp').onclick = exportar; $('fImp').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importar(f); };
}
async function exportar() {
  if (!window.XLSX) await carregarScript(XLSX_URL);
  const wb = XLSX.utils.book_new(); const add = (nome, linhas) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome);
  add('Problemas', [['Nome', 'Disciplina sugerida', 'Segurança', 'Ativo']].concat(ED.listas.problema.map(x => [x.valor, x.extra.disciplina || '', simNao(x.extra.seguranca || x.extra.disciplina === 'Segurança'), simNao(x.ativo !== false)])));
  for (const [t, n] of [['comodo', 'Cômodos'], ['servico', 'Serviços']]) add(n, [['Nome', 'Ativo']].concat(ED.listas[t].map(x => [x.valor, simNao(x.ativo !== false)])));
  add('Locais', [['Nome', 'Opções', 'Ativo']].concat(ED.listas.local.map(x => [x.valor, (x.extra.opcoes || []).join('; '), simNao(x.ativo !== false)])));
  if (ESC === 'obra') {
    add('Pavimentos', [['Pavimento', 'Unidades', 'Locais']].concat(ED.pavimentos.map(p => [p.nome, (p.unidades || []).join(', '), (p.locais || []).join(', ')])));
    add('Tipologias', [['Tipologia', 'Cômodos', 'Finais']].concat(ED.regras.tipologias.map(t => [t.nome, t.comodos.join(', '), LO.finaisTxt(Object.keys(ED.regras.finais).filter(f => ED.regras.finais[f] === t.id))])));
    add('Exceções', [['Unidade', 'Tipologia']].concat(Object.entries(ED.regras.unidades).map(([u, id]) => [u, (ED.regras.tipologias.find(t => t.id === id) || {}).nome || ''])));
  } else add('Disciplinas', [['Nome', 'Grupo', 'Ativo']].concat(ED.disciplina.map(x => [x.valor, x.extra.grupo || '', simNao(x.ativo !== false)])));
  XLSX.writeFile(wb, (ESC === 'obra' ? 'listas-' + OBRA : 'listas-padrao') + '.xlsx');
}
async function importar(f) {
  try {
    if (!window.XLSX) await carregarScript(XLSX_URL);
    const wb = XLSX.read(await f.arrayBuffer()); const aba = n => { const s = wb.Sheets[n]; return s ? XLSX.utils.sheet_to_json(s, { defval: '' }) : null; };
    const lista2 = (rows, ext) => rows.filter(r => String(r.Nome || '').trim()).map((r, i) => ({ valor: String(r.Nome).trim(), ordem: i + 1, extra: ext ? ext(r) : {}, ativo: r.Ativo === '' ? true : ehSim(r.Ativo) }));
    const rs = []; let r;
    if ((r = aba('Problemas'))) { ED.listas.problema = lista2(r, x => { const e = {}; if (String(x['Disciplina sugerida']).trim()) e.disciplina = String(x['Disciplina sugerida']).trim(); if (ehSim(x['Segurança'])) e.seguranca = true; return e; }); rs.push('problemas'); }
    for (const [t, n] of [['comodo', 'Cômodos'], ['servico', 'Serviços']]) if ((r = aba(n))) { ED.listas[t] = lista2(r); rs.push(n.toLowerCase()); }
    if ((r = aba('Locais'))) { ED.listas.local = lista2(r, x => { const o = String(x['Opções'] || '').split(/[;,]/).map(v => v.trim()).filter(Boolean); return o.length ? { opcoes: o } : {}; }); rs.push('locais'); }
    if (rs.length) ED.listasMudou = true;
    if (ESC === 'obra') {
      if ((r = aba('Pavimentos'))) { ED.pavimentos = r.filter(x => String(x.Pavimento).trim()).map(x => { const p = { nome: String(x.Pavimento).trim(), unidades: String(x.Unidades).split(',').map(s => s.trim()).filter(Boolean) }; const l = String(x.Locais).split(',').map(s => s.trim()).filter(Boolean); if (l.length) p.locais = l; return p; }); rs.push('pavimentos'); }
      if ((r = aba('Tipologias'))) { const R = ED.regras; R.tipologias = []; R.finais = {};
        r.filter(x => String(x.Tipologia).trim()).forEach((x, i) => { const id = 't' + Date.now().toString(36) + i; R.tipologias.push({ id, nome: String(x.Tipologia).trim(), comodos: String(x['Cômodos']).split(',').map(s => s.trim()).filter(Boolean) }); LO.lerFinais(String(x.Finais)).forEach(fi => { R.finais[fi] = id; }); }); rs.push('tipologias'); }
      if ((r = aba('Exceções'))) { const R = ED.regras; R.unidades = {}; for (const x of r) { const t = R.tipologias.find(t => t.nome === String(x.Tipologia).trim()); if (t && String(x.Unidade).trim()) R.unidades[String(x.Unidade).trim()] = t.id; } rs.push('exceções'); }
    } else if ((r = aba('Disciplinas'))) { ED.disciplina = lista2(r, x => String(x.Grupo).trim() ? { grupo: String(x.Grupo).trim() } : {}); rs.push('disciplinas'); }
    if (!rs.length) { toast('Nenhuma aba conhecida na planilha.', 6000); return; }
    sujo(true); render(); toast('Planilha lida (' + rs.join(', ') + '). Confira e clique em “Salvar alterações”.', 7000);
  } catch (e) { toast('Não foi possível ler a planilha: ' + e.message, 7000); }
}

/* ---------------- copiar de outra obra ---------------- */
function formCopiar() {
  const outras = OBRAS.filter(o => o.id !== OBRA);
  $('ovlT').textContent = 'Copiar de outra obra';
  $('ovlB').innerHTML = outras.length ? `<div class="fld"><label for="cpO">Obra de origem</label><select id="cpO">${outras.map(o => `<option value="${esc(o.id)}">${esc(o.nome)}</option>`).join('')}</select></div>
    <label class="chk"><input type="checkbox" id="cpL" checked> Listas (problemas, cômodos, serviços, locais)</label>
    <label class="chk"><input type="checkbox" id="cpP"> Pavimentos, unidades e locais por pavimento</label>
    <label class="chk"><input type="checkbox" id="cpT" checked> Tipologias, prazos e campos obrigatórios</label>
    <p class="muted" style="margin:0">O que for copiado substitui o desta obra. Você confere antes de salvar.</p>` : '<p class="muted">Não há outras obras.</p>';
  $('ovlF').innerHTML = '<span class="msg" id="cpM"></span><button class="btn ghost" id="cpC" type="button">Cancelar</button>' + (outras.length ? '<button class="btn" id="cpOk" type="button">Copiar</button>' : '');
  $('ovl').hidden = false; $('cpC').onclick = () => { $('ovl').hidden = true; };
  if ($('cpOk')) $('cpOk').onclick = async () => { const id = $('cpO').value;
    const { data, error } = await sb.from('pend_config').select('pavimentos,regras,listas').eq('obra', id).maybeSingle();
    if (error || !data) { $('cpM').className = 'msg err'; $('cpM').textContent = 'A obra de origem não tem configuração.'; return; }
    if ($('cpL').checked) { const l = LO.efetivas(PADRAO, data.listas); for (const t of LISTAS4) ED.listas[t] = l[t].map(x => clone(x)); ED.listasMudou = true; }
    if ($('cpP').checked) ED.pavimentos = clone(data.pavimentos || []);
    if ($('cpT').checked) ED.regras = LO.normRegras(data.regras);
    $('ovl').hidden = true; sujo(true); render(); toast('Copiado de ' + ((OBRAS.find(o => o.id === id) || {}).nome || id) + '. Confira e salve.', 6000); };
}

/* ---------------- funcionários da obra (salvos na hora) ---------------- */
let FUNC = null;       // null = tabela ainda não existe no banco
let USO_FUNC = {};     // id do funcionário -> nº de pendências
async function carregarFunc() {
  const r = await NV.todas(() => sb.from('pend_funcionarios').select('*').order('nome').order('id'));
  if (r.error) { FUNC = null; return; }
  FUNC = r.data || [];
  USO_FUNC = {};
  const p = await NV.todas(() => sb.from('pendencias').select('responsavel').not('responsavel', 'is', null).order('id'));
  if (p.error) throw p.error;
  for (const x of p.data || []) USO_FUNC[x.responsavel] = (USO_FUNC[x.responsavel] || 0) + 1;
}
const EQ = { proprio: 'Próprio', terceiro: 'Terceiro' };
async function gravarFunc(f, msg) {
  const row = { id: f.id, obra: f.obra || null, nome: f.nome, cargos: f.cargos || [], equipe: f.equipe || null, email: f.email || null, ativo: f.ativo !== false };
  const { error } = await sb.from('pend_funcionarios').upsert(row);
  if (error) { toast('Não foi possível salvar: ' + error.message, 7000); await carregarFunc(); telaFunc(); return false; }
  if (msg) toast(msg); return true;
}
function telaFunc() {
  if (!FUNC) { $('corpo').innerHTML = '<div class="aviso">Para cadastrar funcionários, rode o arquivo <b>banco.sql</b> no Supabase (SQL Editor) e recarregue esta página.</div>'; return; }
  const cargos = ativosDe('disciplina');
  // quem tem login (perfil Campo) é cuidado na Administração; aqui se cadastra só quem não usa o sistema
  const todosDaObra = FUNC.filter(f => f.obra === OBRA);
  const daObra = todosDaObra.filter(f => !f.email);
  const comLogin = todosDaObra.filter(f => f.email && f.ativo !== false);
  const deOutras = FUNC.filter(f => f.obra !== OBRA && f.ativo !== false && !f.email);
  const quadro = cargos.map(c => [c, todosDaObra.filter(f => f.ativo !== false && (f.cargos || []).includes(c))]).filter(x => x[1].length);
  $('corpo').innerHTML = `
    <div class="box"><h3>Quem corrige, por ofício${SEP}${esc(OBRA_NOME)}</h3>
      ${quadro.length ? `<div class="quadro">${quadro.map(([c, fs]) => `<div class="qrow"><b>${esc(c)}</b><span>${fs.map(f => `<span class="un">${esc(f.nome)}${f.equipe ? SEP + EQ[f.equipe] : ''}${f.email ? CEL : ''}</span>`).join('')}</span></div>`).join('')}</div>
        <p class="muted" style="margin:0">${CEL.trim()} = usa o sistema (perfil Campo) e recebe os avisos das pendências escolhidas para ele.</p>`
        : '<p class="muted" style="margin:0">Nenhum funcionário cadastrado nesta obra ainda.</p>'}
    </div>
    ${comLogin.length ? `<div class="box"><h3>Com login no sistema (${comLogin.length})</h3>
      <p class="muted" style="margin:0">Quem tem perfil <b>Campo</b> e foi liberado nesta obra aparece aqui sozinho. Os ofícios e as obras dessas pessoas são escolhidos na <a href="admin.html">Administração</a>.</p>
      <div class="chips">${comLogin.map(f => `<span class="un">${esc(f.nome)}${SEP}${esc((f.cargos || []).join(', '))}</span>`).join('')}</div></div>` : ''}
    <div class="box"><h3>Sem login no sistema</h3>
      <p class="muted" style="margin:0">Cadastre aqui quem corrige mas não usa o sistema. Ao registrar uma pendência, depois do ofício (ex.: Pedreiro) aparece a lista de quem tem esse ofício nesta obra, para escolher quem vai corrigir.
        Uma pessoa pode ter <b>mais de um ofício</b> (ex.: Pedreiro e Impermeabilizador). Quem for usar o sistema, convide pela <a href="admin.html">Administração</a> com o perfil Campo.
        <b>As mudanças desta aba são salvas na hora.</b></p>
      <div class="itens">${daObra.map(f => { const i = FUNC.indexOf(f), u = USO_FUNC[f.id] || 0;
        return `<div class="it${f.ativo === false ? ' off' : ''}" style="grid-template-columns:minmax(140px,1fr) auto">
          <input class="nm" data-fnm="${i}" value="${esc(f.nome)}" aria-label="Nome">
          <span class="ac"><span class="uso">${u ? u + ' pendência(s)' : 'sem pendências'}</span><label><input type="checkbox" data-fat="${i}" ${f.ativo !== false ? 'checked' : ''}> ativo</label>${u ? '' : `<button type="button" data-frm="${i}" aria-label="Apagar">✕</button>`}</span>
          <span class="ex" style="grid-column:1/-1"><span class="chips" role="group" aria-label="Ofícios">${cargos.concat((f.cargos || []).filter(c => !cargos.includes(c))).map(c => `<button type="button" data-fc="${i}" data-v="${esc(c)}" aria-pressed="${(f.cargos || []).includes(c)}">${esc(c)}</button>`).join('')}</span></span>
          <span class="ex" style="grid-column:1/-1">
            Equipe <select data-feq="${i}"><option value="">—</option>${Object.entries(EQ).map(([k, t]) => `<option value="${k}" ${f.equipe === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
            Obra <select data-fob="${i}">${OBRAS.map(o => `<option value="${esc(o.id)}" ${o.id === f.obra ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select>
          </span></div>`; }).join('')}</div>
      <div class="add"><input id="fNovo" placeholder="Nome do funcionário…" aria-label="Nome do novo funcionário">
        <select id="fNovoC" aria-label="Ofício" style="background:var(--bg);border:1px solid var(--line);border-radius:7px;padding:8px 10px"><option value="">Ofício…</option>${cargos.map(c => `<option>${esc(c)}</option>`).join('')}</select>
        <button class="btn sm" id="fAdd" type="button">+ Adicionar</button></div>
      ${deOutras.length ? `<details><summary class="muted">Trazer alguém de outra obra (${deOutras.length})</summary><div class="chips" style="margin-top:8px">${deOutras.map(f => `<button type="button" data-ftraz="${FUNC.indexOf(f)}">${esc(f.nome)}${SEP}${esc((OBRAS.find(o => o.id === f.obra) || {}).nome || 'sem obra')}</button>`).join('')}</div></details>` : ''}
    </div>`;
  const C = $('corpo'), F = i => FUNC[+i];
  C.querySelectorAll('[data-fnm]').forEach(inp => inp.onchange = async () => { const f = F(inp.dataset.fnm), v = inp.value.trim(); if (!v) { inp.value = f.nome; return; } f.nome = v; if (await gravarFunc(f, 'Nome salvo.')) telaFunc(); });
  C.querySelectorAll('[data-fat]').forEach(c => c.onchange = async () => { const f = F(c.dataset.fat); f.ativo = c.checked; if (await gravarFunc(f, c.checked ? 'Ativado.' : 'Desativado: não aparece mais para escolher nas pendências.')) telaFunc(); });
  C.querySelectorAll('[data-fc]').forEach(b => b.onclick = async () => { const f = F(b.dataset.fc), v = b.dataset.v, cs = (f.cargos || []).slice(), k = cs.indexOf(v);
    if (k >= 0) { if (cs.length === 1) { toast('Precisa de ao menos um ofício.'); return; } cs.splice(k, 1); } else cs.push(v);
    f.cargos = cs; if (await gravarFunc(f, 'Ofícios salvos.')) telaFunc(); });
  C.querySelectorAll('[data-feq]').forEach(s => s.onchange = async () => { const f = F(s.dataset.feq); f.equipe = s.value || null; if (await gravarFunc(f, 'Equipe salva.')) telaFunc(); });
  C.querySelectorAll('[data-fob]').forEach(s => s.onchange = async () => { const f = F(s.dataset.fob); const o = OBRAS.find(x => x.id === s.value);
    if (!confirm('Mudar ' + f.nome + ' para a obra ' + (o ? o.nome : s.value) + '? As pendências já escolhidas para ele continuam com o nome dele.')) { s.value = f.obra; return; }
    f.obra = s.value; if (await gravarFunc(f, f.nome + ' agora está na obra ' + (o ? o.nome : s.value) + '.')) telaFunc(); });
  C.querySelectorAll('[data-frm]').forEach(b => b.onclick = async () => { const f = F(b.dataset.frm); if (!confirm('Apagar ' + f.nome + '?')) return;
    const { error } = await sb.from('pend_funcionarios').delete().eq('id', f.id); if (error) { toast('Não foi possível apagar: ' + error.message, 7000); return; }
    FUNC.splice(FUNC.indexOf(f), 1); telaFunc(); toast('Apagado.'); });
  C.querySelectorAll('[data-ftraz]').forEach(b => b.onclick = async () => { const f = F(b.dataset.ftraz); f.obra = OBRA; if (await gravarFunc(f, f.nome + ' agora está nesta obra.')) telaFunc(); });
  const add = async () => { const nome = $('fNovo').value.trim(), c = $('fNovoC').value;
    if (!nome) { $('fNovo').focus(); return; } if (!c) { toast('Escolha o ofício (depois dá para marcar outros).'); $('fNovoC').focus(); return; }
    if (daObra.some(f => f.nome.toLowerCase() === nome.toLowerCase())) { toast('Já existe ' + nome + ' nesta obra.'); return; }
    const f = { id: crypto.randomUUID(), obra: OBRA, nome, cargos: [c], equipe: null, email: null, ativo: true };
    if (await gravarFunc(f, nome + ' cadastrado como ' + c + '.')) { FUNC.push(f); FUNC.sort((a, b) => a.nome.localeCompare(b.nome, 'pt')); telaFunc(); $('fNovo').focus(); } };
  $('fAdd').onclick = add; $('fNovo').onkeydown = e => { if (e.key === 'Enter') add(); };
}

/* ---------------- salvar ---------------- */
const limpar = arr => arr.map((x, i) => { const e = Object.assign({}, x.extra || {}); Object.keys(e).forEach(k => { if (e[k] === undefined || e[k] === false) delete e[k]; }); return { valor: x.valor, ordem: i + 1, extra: e, ativo: x.ativo !== false }; });
async function gravarTabela(tipos, fonte) {
  for (const t of tipos) {
    const linhas = limpar(fonte(t)).map(x => ({ tipo: t, valor: x.valor, ordem: x.ordem, extra: x.ativo ? x.extra : Object.assign({}, x.extra, { ativo: false }) }));
    // grava primeiro e só depois apaga o que saiu: se a conexão cair no meio, a lista não some
    if (linhas.length) { const { error } = await sb.from('pend_listas').upsert(linhas); if (error) throw error; }
    for (const x of PADRAO[t].filter(x => !linhas.some(l => l.valor === x.valor))) { const { error } = await sb.from('pend_listas').delete().eq('tipo', t).eq('valor', x.valor); if (error) throw error; }
  }
}
async function salvar() {
  const b = $('bSalvar'); b.disabled = true; b.textContent = 'Salvando…';
  try {
    // disciplinas: sempre do padrão (só grava se mudou)
    const discMudou = JSON.stringify(limpar(ED.disciplina)) !== JSON.stringify(limpar(PADRAO.disciplina));
    if (ESC === 'padrao') await gravarTabela(LISTAS4.concat('disciplina'), t => lista(t));
    else {
      if (discMudou) await gravarTabela(['disciplina'], () => ED.disciplina);
      const listas = ED.listasMudou === 'padrao' ? null : ED.listasMudou ? Object.fromEntries(LISTAS4.map(t => [t, limpar(ED.listas[t])])) : (CFG.listas || null);
      const pav = ED.pavimentos.map(p => { const o = { nome: p.nome, unidades: p.unidades || [] }; if (p.locais && p.locais.length) o.locais = p.locais; if (p.planta) o.planta = p.planta; return o; });
      const { error } = await sb.from('pend_config').upsert({ obra: OBRA, pavimentos: pav, regras: ED.regras, listas });
      if (error) throw error;
    }
    // renomes: atualiza as pendências que já usam o nome antigo
    let n = 0;
    for (const r of RENOMES) { if (r.de === r.para) continue;
      const { data, error } = await sb.rpc('pend_renomear', { p_obra: r.global ? null : OBRA, p_campo: r.campo, p_de: r.de, p_para: r.para });
      if (error) toast('Não foi possível atualizar as pendências de “' + r.de + '”: ' + error.message, 7000); else n += data || 0; }
    await carregar(); render(); toast('Salvo.' + (n ? ' ' + n + ' pendência(s) atualizadas com os novos nomes.' : ''), 5000);
  } catch (e) { toast('Não foi possível salvar: ' + (e.message || e), 8000); }
  b.disabled = false; b.textContent = 'Salvar alterações';
}
$('bSalvar').onclick = salvar;
$('bDesc').onclick = () => { if (confirm('Descartar as alterações?')) { iniciarEdicao(); render(); } };
window.addEventListener('beforeunload', e => { if (SUJO) { e.preventDefault(); e.returnValue = ''; } });

/* ---------------- início ---------------- */
(async function () {
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (!NV) { $('main').innerHTML = '<div class="aviso">Precisa do banco online.</div>'; return; }
  if (!NV.admin) { $('main').innerHTML = '<div class="aviso">Só administradores editam as listas e regras.</div>'; return; }
  sb = NV.cliente;
  if (OBRA) { $('bVolta').href = 'pendencias.html?obra=' + encodeURIComponent(OBRA); }
  else { $('bVolta').href = 'admin.html'; $('bVolta').textContent = '← Administração'; }
  try { await carregar(); } catch (e) { $('main').innerHTML = window.Casca && !navigator.onLine ? '<div class="aviso">Sem sinal. As listas e regras só abrem com internet.</div>' : '<div class="aviso">Não foi possível carregar: ' + esc(e.message || e) + '</div>'; return; }
  $('obraNome').textContent = OBRA ? OBRA_NOME : 'Padrão da empresa';
  document.title = 'Listas e regras' + SEP + (OBRA ? OBRA_NOME : 'Padrão');
  render();
})();
})();

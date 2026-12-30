/* =====================================================================
   Fila de pendências que esperam o sinal (window.PendFila), nas duas versões.
   Quem põe na fila: Pendências e Conferências. Quem envia: a página aberta, qualquer
   que seja (o nuvem.js carrega este arquivo quando há algo desta pessoa esperando).
   Fica no IndexedDB 'pendencias_obra': 'fila' (o que enviar, com a obra e a pessoa),
   'blobs' (as fotos) e 'cache' (cópia para abrir Pendências sem sinal). Os ids nascem
   no aparelho, então enviar duas vezes não repete nada. Depois de cada envio sai o
   evento 'pend-fila' no document.
   As conferências (fichas) ficam em 'cache', com a chave 'ficha:<id>', uma cópia inteira a cada
   resposta: fora de 'fila' porque o site antigo jogaria fora o que não conhece.
   ===================================================================== */
(function () {
'use strict';
if (window.PendFila) return;
let NV = null, sb = null;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const semRede = e => !navigator.onLine || /Failed to fetch|NetworkError|network|fetch|Load failed|conex/i.test(String((e && (e.message || e.error_description)) || e));
// o que a pessoa lê quando algo falha: o texto do banco ou do navegador vem em inglês e fica só no console
const emPortugues = e => { const t = String((e && (e.message || e.error_description)) || e || ''); return semRede(e) ? 'sem sinal. Confira a internet e tente de novo' : /violates|permission denied|jwt|invalid|not found|undefined|is not|cannot|can't|timeout|timed out|failed|error|exceed/i.test(t) ? 'o sistema não aceitou. Recarregue a página e tente de novo; se continuar, avise a Engenharia' : t.replace(/\.$/, ''); };
const euEmail = () => String((NV && NV.usuario && NV.usuario.email) || '').toLowerCase();
const nomeDe = e => NV && NV.pessoas ? NV.pessoas.nome(e) : String(e || 'alguém').split('@')[0];

/* ======================= IndexedDB: fila, fotos e cópia para usar sem sinal ======================= */
// No iPhone (Safari) o IndexedDB falha de vários jeitos: modo privado, Modo de Bloqueio e, principalmente,
// depois que a câmera abre a página vai para segundo plano e o Safari derruba a conexão; na volta, gravar ou
// abrir de novo pode ficar esperando para sempre. Por isso: cada operação tem prazo, a conexão é refeita
// quando cai e, se mesmo assim não der, os dados ficam na memória desta página (e são enviados com sinal).
// As fotos são guardadas como bytes (ArrayBuffer), que o Safari relê sem problema na hora de enviar.
const comPrazo = (pr, ms, nome) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error((nome || 'operação') + ' demorou demais')), ms))]);
let IDB = null, SEM_IDB = false; const MEM = { fila: new Map(), blobs: new Map(), cache: new Map() };
function idb() {
  if (IDB) return IDB;
  const pr = comPrazo(new Promise((res, rej) => { let r; try { r = indexedDB.open('pendencias_obra', 1); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['fila', 'blobs', 'cache']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { if (IDB === pr) IDB = null; }; d.onversionchange = () => { d.close(); if (IDB === pr) IDB = null; }; res(d); };
    r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('IndexedDB bloqueado')); }), 2000, 'abrir o armazenamento');
  IDB = pr; pr.catch(() => { if (IDB === pr) IDB = null; }); return pr;
}
// roda uma operação; se a conexão caiu ou travou, reabre e tenta mais uma vez; depois desiste (null)
async function noIdb(fn) {
  if (SEM_IDB) return { ok: false };
  for (let i = 0; i < 2; i++) {
    try { const d = await idb(); const v = await comPrazo(new Promise((res, rej) => fn(d, res, rej)), 2000, 'gravar no aparelho'); return { ok: true, v }; }
    catch (e) { console.warn('IndexedDB', e); IDB = null; }
  }
  SEM_IDB = true;   // falhou mesmo reabrindo: nesta página usa só a memória (volta a usar o aparelho ao recarregar)
  return { ok: false };
}
// voltou para a página (ex.: depois da câmera): abre uma conexão nova em vez de reaproveitar a que o Safari pode ter derrubado
document.addEventListener('visibilitychange', () => { if (!document.hidden && IDB) { const velho = IDB; IDB = null; velho.then(d => { try { d.close(); } catch (e) {} }).catch(() => {}); } });
window.addEventListener('pageshow', () => { IDB = null; });
const paraBytes = async b => {
  try { const buf = await comPrazo(b.arrayBuffer ? b.arrayBuffer() : new Response(b).arrayBuffer(), 5000, 'ler a foto'); return { _bytes: buf, type: b.type || 'image/jpeg' }; }
  catch (e) { return await comPrazo(new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res({ _bytes: fr.result, type: b.type || 'image/jpeg' }); fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(b); }), 5000, 'ler a foto').catch(() => b); }
};
const deBytes = v => v && v._bytes ? new Blob([v._bytes], { type: v.type }) : v;
async function idbPut(st, k, v) {
  if (st === 'blobs' && v instanceof Blob) v = await paraBytes(v);
  MEM[st].set(k, v);   // a memória sempre tem a versão mais nova; o aparelho guarda para depois
  const r = await noIdb((d, res, rej) => { const t = d.transaction(st, 'readwrite'); t.objectStore(st).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('gravação cancelada')); });
  if (r.ok && st !== 'fila') MEM[st].delete(k);   // a fila fica também na memória (é pequena)
}
async function idbGet(st, k) {
  let v = MEM[st].has(k) ? MEM[st].get(k) : null;
  if (v == null) { const r = await noIdb((d, res, rej) => { const q = d.transaction(st).objectStore(st).get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => rej(q.error); }); if (r.ok) v = r.v; }
  return st === 'blobs' ? deBytes(v) : v;
}
async function idbDel(st, k) { MEM[st].delete(k); await noIdb((d, res, rej) => { const t = d.transaction(st, 'readwrite'); t.objectStore(st).delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function idbAll(st, comChave, comeco) {
  const m = new Map();
  const r = await noIdb((d, res, rej) => { const o = new Map(); const q = d.transaction(st).objectStore(st).openCursor(comeco ? IDBKeyRange.bound(comeco, comeco + '\uffff') : null);
    q.onsuccess = () => { const c = q.result; if (c) { o.set(c.key, c.value); c.continue(); } else res(o); }; q.onerror = () => rej(q.error); });
  if (r.ok) for (const [k, v] of r.v) m.set(k, v);
  for (const [k, v] of MEM[st]) if (!comeco || String(k).startsWith(comeco)) m.set(k, v);   // o que está na memória vale por cima
  return comChave ? [...m.entries()] : [...m.values()];
}
window.addEventListener('beforeunload', ev => { if (SEM_IDB && (MEM.fila.size || [...MEM.cache.values()].some(f => f.row && !f.enviada))) ev.preventDefault(); });   // só na memória: fechar perderia
const URLS = new Map();   // caminho/fid -> objectURL

/* ======================= a fila ======================= */
const SAIU = new Set();   // já enviados nesta página (uma leitura da fila feita antes não traz de volta)
let SEQ = Date.now();
async function enfileirar(obra, op) { op.k = op.k || uuid(); op.obra = obra; op.por = euEmail(); op.seq = ++SEQ; op.em = op.em || new Date().toISOString(); await idbPut('fila', op.k, op); return op; }
const minhas = async () => (await idbAll('fila')).filter(o => !SAIU.has(o.k) && o.obra && o.por === euEmail()).sort((a, b) => a.seq - b.seq);

/* ======================= conferências ======================= */
// f: { id, obra, row (o que vai para o banco), estado (o que a tela precisa para continuar) }
let VEZ = Promise.resolve(); const naVez = fn => VEZ = VEZ.then(fn, fn);   // uma gravação por vez: a mais nova nunca é coberta pela antiga
const guardarFicha = f => naVez(async () => {
  const k = 'ficha:' + f.id, velha = await idbGet('cache', k), igual = velha && JSON.stringify(velha.row) === JSON.stringify(f.row);
  await idbPut('cache', k, Object.assign({}, f, { por: euEmail(), seq: ++SEQ, base: velha ? velha.base : f.base, sabido: velha ? velha.sabido : f.sabido, enviada: !!igual && velha.enviada, erro: igual ? velha.erro : '' })); });
// o "em" de cada resposta que o banco e este aparelho já conheciam: diferente disso, mudou depois
const sabidos = l => Object.fromEntries((l || []).map(x => [x.id, x.em || null]));
// a mesma ficha continuada em dois aparelhos: vale quem mudou. Mudaram os dois: o não conforme fica, com a outra resposta em "dif"; senão, a mais nova
function juntarItem(x, o, sabia) {
  if (!o || !o.st || o.em === x.em) return x; if (!x.st || x.em === sabia) return o; if (o.em === sabia) return x;
  const [novo, velho] = String(o.em) > String(x.em) ? [o, x] : [x, o];
  if (x.st !== 'nc' && o.st !== 'nc') return novo;
  if (x.st !== o.st) { const [nc, outro] = x.st === 'nc' ? [x, o] : [o, x]; return Object.assign({}, nc, { dif: { st: outro.st, valor: outro.valor ?? null, em: outro.em } }); }
  const r = Object.assign({}, novo, { desc: [...new Set([novo.desc, velho.desc].filter(Boolean))].join(' / ') || null }), fotos = [...new Map([].concat(novo.fotos || [], velho.fotos || []).map(f => [f.fid, f])).values()];
  if (!r.pend && velho.pend) { r.pend = velho.pend; r.pnum = velho.pnum; } if (fotos.length) r.fotos = fotos; if (fotos.length || r.pend) delete r.semFoto; return r;
}
const fichas = async obra => (await idbAll('cache', false, 'ficha:')).filter(f => f.por === euEmail() && (!obra || f.obra === obra));
const RECUSADA = new Set();   // o banco não aceitou: tenta de novo quando a resposta mudar ou a página abrir de novo
const soltarFicha = id => naVez(() => idbDel('cache', 'ficha:' + id));
async function enviarFichas() {
  for (;;) {
    const f = (await fichas()).find(x => !x.enviada && !RECUSADA.has(x.seq)); if (!f) return; let erro = '', base = f.base; const fotos = f.row.itens.flatMap(x => x.fotos || []);
    try {
      const { data: at, error } = await sb.from('fvq_conferencias').select('itens,status,fim,atualizado_em').eq('id', f.id).maybeSingle(); if (error) throw error;
      if (at && at.atualizado_em !== f.base) {   // continuada em outro aparelho
        const la = new Map((at.itens || []).map(x => [x.id, x])), novos = [];
        f.row.itens = f.row.itens.map(x => { const o = la.get(x.id), r = juntarItem(x, o, (f.sabido || {})[x.id] || null); if (r !== x) novos.push(r); return r; });
        if (novos.length) { f.row.resumo = f.row.itens.reduce((r, x) => (r[x.st || 'vz']++, r), { ok: 0, nc: 0, na: 0, vz: 0 }); const sf = f.row.itens.filter(x => x.semFoto).length, nd = f.row.itens.filter(x => x.dif).length; if (sf) f.row.resumo.foto = sf; if (nd) f.row.resumo.dif = nd;
          document.dispatchEvent(new CustomEvent('ficha-juntou', { detail: { id: f.id, itens: novos } })); }
        const fim = f.row.fim || at.fim, falta = f.row.itens.some(x => x.semFoto); if (fim) Object.assign(f.row, falta ? { status: 'andamento', fim: null } : { status: 'concluida', fim });   // terminada em um dos dois está terminada
      }
      const r = await sb.from('fvq_conferencias').upsert(f.row).select('atualizado_em').maybeSingle(); if (r.error) throw r.error; base = r.data && r.data.atualizado_em;
      // as fotos do que ficou só anotado sobem depois da ficha e só então saem do aparelho
      for (const x of fotos) { const b = await idbGet('blobs', x.fid); if (!b) continue; const { error: e2 } = await sb.storage.from((window.MAPA_CONFIG || {}).bucket || 'arquivos').upload(x.caminho, b, { contentType: 'image/jpeg', upsert: false }); if (e2 && !jaExiste(e2)) throw e2; await idbDel('blobs', x.fid); }
    } catch (e) { if (semRede(e)) throw e; erro = (e && e.message) || 'erro'; RECUSADA.add(f.seq); console.warn('conferência', e); }
    await naVez(async () => { const k = 'ficha:' + f.id, x = await idbGet('cache', k); if (!x) return; const mesma = x.seq === f.seq; x.base = base; if (!erro) x.sabido = sabidos(f.row.itens); if (mesma) { x.enviada = !erro; x.erro = erro; x.row = f.row; } await idbPut('cache', k, x); });
  }
}

/* ======================= envio ======================= */
const jaExiste = e => e && (String(e.code) === '23505' || String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message || ''));
async function enviarFotos(op) {
  for (const f of op.fotos || []) {
    if (f.ok) continue;
    const b = await idbGet('blobs', f.fid); const caminho = 'pendencias/' + op.obra + '/' + op.id + '/' + f.fid + '.jpg';
    if (!b) throw new Error('uma foto não está mais neste aparelho. Descarte esta alteração e registre de novo com a foto.');
    { const { error } = await sb.storage.from((window.MAPA_CONFIG || {}).bucket || 'arquivos').upload(caminho, b, { contentType: 'image/jpeg', upsert: false }); if (error && !jaExiste(error)) throw error; }
    const row = { id: f.fid, pendencia: op.id, tipo: f.tipo, caminho };
    if (f.tirada_em) Object.assign(row, { tirada_em: f.tirada_em, lat: f.lat, lng: f.lng, precisao: f.precisao, endereco: f.endereco });
    let { error: e2 } = await sb.from('pendencia_fotos').insert(row);
    if (e2 && row.tirada_em && /tirada_em|lat|lng|precisao|endereco|column/i.test(e2.message || '')) { ['tirada_em', 'lat', 'lng', 'precisao', 'endereco'].forEach(k => delete row[k]); ({ error: e2 } = await sb.from('pendencia_fotos').insert(row)); }
    if (e2 && !jaExiste(e2)) throw e2;
    f.ok = true; await idbPut('fila', op.k, op);
    { const u = URLS.get(f.fid); URLS.delete(f.fid); if (u) URLS.set(caminho, u); await idbDel('blobs', f.fid); }
  }
}
// banco ainda sem as colunas novas (falta rodar banco.sql): envia sem elas
const semEquipe = e => /equipe|responsavel/i.test((e && e.message) || '');
const tiraNovas = (r, e) => { const m = (e && e.message) || ''; if (/responsavel/i.test(m)) { delete r.responsavel; delete r.responsavel_nome; } if (/equipe/i.test(m)) delete r.equipe; };
// a resposta do envio anterior pode ter se perdido: antes de repetir, confere no histórico se já entrou
async function jaEntrou(op, acao, para, texto) {
  const q = () => sb.from('pendencia_eventos').select('id,por,acao,para,comentario').eq('pendencia', op.id).order('id', { ascending: false });
  if (op.antes == null) { const { data, error } = await q().limit(1); if (error) throw error; op.antes = data.length ? data[0].id : 0; await idbPut('fila', op.k, op); return false; }
  const { data, error } = await q().gt('id', op.antes); if (error) throw error;
  return data.some(e => e.acao === acao && (!para || e.para === para) && String(e.por).toLowerCase() === op.por && String(e.comentario || '') === String(texto || '').trim());
}
// compara valores vindos do banco e da tela (ordem das chaves e vazio não contam)
const canon = v => v == null || v === '' || (Array.isArray(v) && !v.length) ? '' : Array.isArray(v) ? '[' + v.map(canon).join('|') + ']' : typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + canon(v[k])).join('|') + '}' : String(v);
const CAMPO = { pavimento: 'o pavimento', local_tipo: 'o local', unidade: 'o local', comodo: 'o cômodo', ponto: 'o ponto na planta', tipo: 'o tipo de problema', disciplina: 'o ofício', equipe: 'a equipe', responsavel: 'quem corrige', responsavel_nome: 'quem corrige', prioridade: 'a prioridade', seguranca: 'a marca de segurança', descricao: 'a descrição', bloqueios: 'os serviços travados', prazo: 'o prazo', observacoes: 'as observações' };
// campos que só fazem sentido juntos: mexeu em um, confere todos
const JUNTOS = [['disciplina', 'responsavel', 'responsavel_nome', 'equipe'], ['pavimento', 'local_tipo', 'unidade', 'comodo', 'ponto']];
async function enviarEdicao(op) {
  if (!op.forcar) {
    const { data: at, error } = await sb.from('pendencias').select('*').eq('id', op.id).maybeSingle(); if (error) throw error;
    if (!at) throw new Error('esta pendência não está mais disponível para você.');
    const mud = op.base ? Object.keys(op.base).filter(k => k in at && canon(at[k]) !== canon(op.base[k]) && canon(at[k]) !== canon(k in op.campos ? op.campos[k] : op.base[k]))
      : Date.parse(at.atualizado_em) > Date.parse(op.em) && at.atualizado_por !== op.por ? Object.keys(op.campos).filter(k => k in at && canon(at[k]) !== canon(op.campos[k])) : [];
    if (mud.length) { op.conflito = true; throw new Error(nomeDe(at.atualizado_por) + ' mudou ' + [...new Set(mud.map(k => CAMPO[k] || k))].join(', ') + ' enquanto você editava.'); }
  }
  const c = Object.assign({}, op.campos), gravar = () => sb.from('pendencias').update(c).eq('id', op.id).select('id');
  let { data, error } = await gravar();
  for (let k = 0; k < 2 && error && semEquipe(error); k++) { tiraNovas(c, error); ({ data, error } = await gravar()); }
  if (error) throw error;
  if (!data.length) throw new Error('você não pode mais mudar esta pendência.');
}
// o código faz o banco ignorar a repetição quando só a resposta se perdeu
async function comCodigo(op, fn, dados) {
  const r = await sb.rpc(fn, Object.assign({ p_codigo: op.k }, dados));
  return r.error && r.error.code === 'PGRST202' ? sb.rpc(fn, dados) : r;   // banco ainda sem o código
}
// reinspeção de outra pessoa depois do que esta viu na tela (op.visto = último evento conhecido): ninguém grava por cima calado
async function outraReinsp(id, visto) {
  const { data, error } = await sb.from('pendencia_eventos').select('id,por,em,acao,para').eq('pendencia', id).gt('id', visto).order('id', { ascending: false }); if (error) throw error;
  return data.find(e => String(e.por).toLowerCase() !== euEmail() && (e.acao === 'reinspecao' || e.acao === 'status' && ['fechada', 'sem_correcao'].includes(e.para))) || null;
}
const RESULTADO = { continua: 'Continua', resolvida: 'Resolvida', sem_correcao: 'Aceita sem correção', fechada: 'Fechada' };
async function executar(op) {
  if (op.op === 'criar') {
    if (!op.criada) { const row = Object.assign({ id: op.id, obra: op.obra, criado_em: op.em }, op.row);
      let { error } = await sb.from('pendencias').insert(row);
      for (let k = 0; k < 2 && error && semEquipe(error); k++) { tiraNovas(row, error); ({ error } = await sb.from('pendencias').insert(row)); }
      if (error && !jaExiste(error)) throw error; op.criada = true; await idbPut('fila', op.k, op); }
    await enviarFotos(op);
  } else if (op.op === 'fotos') await enviarFotos(op);
  else if (op.op === 'editar') await enviarEdicao(op);
  else if (op.op === 'reinspecao') {
    // shortcut: a conferência é daqui, não do banco: duas gravações no mesmo segundo ainda passam; se acontecer, levar para pendencia_reinspecionar
    if (op.visto != null && !op.forcar && !await jaEntrou(op, 'reinspecao', op.resultado, op.comentario)) { const o = await outraReinsp(op.id, op.visto);
      if (o) { op.conflito = true; throw new Error(nomeDe(o.por) + ' já marcou ' + (RESULTADO[o.para] || o.para) + ' nesta pendência depois que você abriu.'); } }
    await enviarFotos(op); if (await jaEntrou(op, 'reinspecao', op.resultado, op.comentario)) return;
    const pr = { p_id: op.id, p_resultado: op.resultado, p_comentario: op.comentario || null, p_prazo: op.prazo || null };
    const { error } = await comCodigo(op, 'pendencia_reinspecionar', pr);
    if (error) { if (/pendencia_reinspecionar|reinspecao|schema cache/i.test(error.message || '')) error.message = 'Falta atualizar o banco (rode o banco.sql no Supabase) para registrar reinspeções.'; throw error; } }
  else if (op.op === 'status') { const { error } = await sb.rpc('pendencia_mudar', { p_id: op.id, p_para: op.para, p_comentario: op.comentario || null }); if (error) throw error; }
  else if (op.op === 'semcorrecao') { if (await jaEntrou(op, 'status', 'sem_correcao', op.comentario)) return; const { error } = await sb.rpc('pendencia_fechar_sem_correcao', { p_id: op.id, p_motivo: op.comentario });
    if (error) { if (/pendencia_fechar_sem_correcao|schema cache/i.test(error.message || '')) error.message = 'Falta atualizar o banco (rode o banco.sql no Supabase) para fechar sem correção.'; throw error; } }
  else if (op.op === 'tirarseg') { const { error } = await sb.rpc('pendencia_tirar_seguranca', { p_id: op.id, p_motivo: op.comentario }); if (error) { if (error.code === 'PGRST202') error.message = 'Falta atualizar o banco (rode o banco.sql no Supabase) para tirar a marca de segurança.'; throw error; } }
  else if (op.op === 'comentario') { if (await jaEntrou(op, 'comentario', null, op.texto)) return; const { error } = await comCodigo(op, 'pendencia_comentar', { p_id: op.id, p_texto: op.texto }); if (error) throw error; }
  // confirmação de leitura de modificação: repetir não duplica (o banco ignora a segunda da mesma pessoa)
  else if (op.op === 'ciente') { const { error } = await sb.rpc('pers_ciente', op.args); if (error) throw error; }
  else if (op.op === 'excluir') { const { error } = await sb.rpc('pendencia_excluir', { p_id: op.id }); if (error) throw error; }   // vai para a lixeira (30 dias)
}
let envio = null, parada = false;   // parada: a última tentativa não chegou, mesmo com o aparelho dizendo que tem sinal
const enviar = aoFalhar => envio = envio || mandar(aoFalhar).finally(() => { envio = null; });   // devolve os que foram
async function mandar(aoFalhar) {
  const foram = [], travadas = new Set(); if (!NV || !navigator.onLine) return foram;
  const tudo = async () => {
    // outra pessoa entrou por outra aba: o envio sairia no nome dela
    const { data } = await comPrazo(sb.auth.getSession(), 15000, 'conferir quem está usando');
    if (!data.session || String(data.session.user.email).toLowerCase() !== euEmail()) return;
    try { await enviarFichas(); } catch (e) { if (!semRede(e)) console.warn(e); }
    // uma operação com erro segura as seguintes da mesma pendência; o que entrar na fila durante o envio sai na mesma volta
    for (let op; (op = (await minhas()).find(o => !travadas.has(o.id)));) {
      try {
        const g = await noIdb((d, res, rej) => { const q = d.transaction('fila').objectStore('fila').getKey(op.k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
        if (!g.ok || g.v != null) { delete op.erro; delete op.conflito; await executar(op); }   // sem a chave: outra aba já enviou
        parada = false; SAIU.add(op.k); foram.push(op); await idbDel('fila', op.k);
      } catch (e) {
        if (semRede(e)) { parada = true; break; } parada = false;
        op.erro = (e && e.message) || 'erro'; await idbPut('fila', op.k, op); travadas.add(op.id); console.warn('envio', op, e); if (aoFalhar) aoFalhar(op);
      }
    }
  };
  // uma aba envia por vez, senão o mesmo item sairia duas vezes
  try { if (navigator.locks) await navigator.locks.request('pend-envio', { ifAvailable: true }, l => l ? tudo() : null); else await tudo(); } catch (e) { console.warn(e); }
  document.dispatchEvent(new CustomEvent('pend-fila')); if (window.Casca && Casca.sinal) Casca.sinal();
  return foram;
}
// sozinha: envia por conta própria (Pendências cuida do próprio envio, porque redesenha a lista)
function ligar(nv, sozinha) {
  NV = nv; sb = nv.cliente; if (!sozinha || ligar.ja) return; ligar.ja = true;
  const tenta = () => enviar(); tenta(); addEventListener('online', tenta); document.addEventListener('visibilitychange', () => { if (!document.hidden) tenta(); });
  setInterval(async () => { if ((await minhas()).some(o => !o.erro) || (await fichas()).some(f => !f.enviada && !f.erro)) tenta(); }, 20000);   // com sinal fraco o aparelho não avisa que o sinal voltou
}
window.PendFila = { get parada() { return parada; }, emPortugues, outraReinsp, RESULTADO, sabidos, juntarItem, guardarFicha, fichas, soltarFicha, ligar, enfileirar, minhas, enviar, semRede, comPrazo, idbPut, idbGet, idbDel, idbAll, URLS, SAIU, canon, JUNTOS, CAMPO };
})();

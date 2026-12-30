// =====================================================================
// Edge Function "notificar": avisos (Web Push) das pendências de obra
// ---------------------------------------------------------------------
// Chamada pelo banco (gatilho em pendencia_eventos e agenda diária),
// com o cabeçalho x-aviso-segredo, ou pelo site (botão "Enviar teste"),
// com o login da pessoa.
//
// Segredos necessários (Supabase > Edge Functions > Secrets):
//   VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT, AVISO_SEGREDO
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem automaticamente.
// Na função, desligue "Verify JWT" (a conferência é feita aqui dentro).
// =====================================================================
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const env = (k: string) => (Deno.env.get(k) || '').trim();
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
// as chaves são conferidas a cada chamada: se faltar algum segredo, a função responde dizendo qual
// (em vez de cair ao iniciar)
let vapidOk = false;
function configurar(): string | null {
  const falta = ['VAPID_PUBLIC', 'VAPID_PRIVATE', 'AVISO_SEGREDO'].filter(k => !env(k));
  if (falta.length) return 'Faltam os segredos da função: ' + falta.join(', ') + ' (Edge Functions > Secrets).';
  if (!vapidOk) {
    try {
      let sub = env('VAPID_SUBJECT') || 'mailto:admin@exemplo.com';
      if (!/^(mailto:|https:)/.test(sub)) sub = 'mailto:' + sub;
      webpush.setVapidDetails(sub, env('VAPID_PUBLIC'), env('VAPID_PRIVATE'));
      vapidOk = true;
    } catch (e) { return 'Chaves VAPID inválidas: ' + (e as Error).message; }
  }
  return null;
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resp = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const PRI: Record<string, string> = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const low = (e: string | null | undefined) => String(e || '').toLowerCase();

// o banco devolve no máximo 1.000 linhas por pedido: lê de mil em mil (a ordem precisa ser por algo que não se repete)
// deno-lint-ignore no-explicit-any
async function todas(q: () => any): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const out: any[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await q().range(de, de + 999); if (error) throw error;
    out.push(...(data || [])); if (!data || data.length < 1000) return out;
  }
}

type Membro = { email: string; perfil?: string | null; cargo: string | null; disciplinas: string[] | null; obras?: string[] | null };
type Aviso = { title: string; body: string; url: string; tag: string; lembrar?: string };

async function membros(): Promise<Membro[]> {
  try { return await todas(() => sb.from('membros').select('email,perfil,cargo,disciplinas,obras').order('email')); }
  catch (_) { return await todas(() => sb.from('membros').select('email,cargo,disciplinas').order('email')); }   // banco ainda sem perfis
}
// perfil (bancos antigos: a partir do cargo)
const perfilDe = (m: Membro) => m.perfil || (m.cargo === 'encarregado' ? 'campo' : m.cargo || 'consulta');
// a pessoa tem acesso à obra? (administrador: todas)
const naObra = (m: Membro, obra: string) => !m.perfil || m.perfil === 'admin' || (m.obras || []).includes(obra);
const emails = (ms: Membro[]) => ms.map(m => low(m.email));
// Engenharia (e administradores), Segurança e quem é de campo de um ofício, só da obra
const engenhariaDe = (ms: Membro[], obra: string) => emails(ms.filter(m => ['engenharia', 'admin'].includes(perfilDe(m)) && naObra(m, obra)));
const segurancaDe = (ms: Membro[], obra: string) => emails(ms.filter(m => perfilDe(m) === 'seguranca' && naObra(m, obra)));
const campoDe = (ms: Membro[], disc: string, obra: string) => emails(ms.filter(m => ['campo', 'seguranca'].includes(perfilDe(m)) && (m.disciplinas || []).includes(disc) && naObra(m, obra)));
const adminsDe = (ms: Membro[]) => emails(ms.filter(m => perfilDe(m) === 'admin'));
// quem decide (avalia, fecha, reprova): Segurança nas de segurança (obra sem Segurança: o administrador), Engenharia nas outras
const decideDe = (ms: Membro[], p: Record<string, unknown>) => {
  if (!p.seguranca) return engenhariaDe(ms, String(p.obra));
  const s = segurancaDe(ms, String(p.obra)); return s.length ? s : adminsDe(ms);
};
// mestre e encarregado: avaliam a sugestão comum, mas não fecham
const producaoDe = (ms: Membro[], obra: string) => emails(ms.filter(m => perfilDe(m) === 'producao' && naObra(m, obra)));
const avaliaDe = (ms: Membro[], p: Record<string, unknown>) => p.seguranca ? decideDe(ms, p) : decideDe(ms, p).concat(producaoDe(ms, String(p.obra)));
// a pessoa pode ver a pendência? (a mesma regra do banco: pend_ve) Quem perdeu o acesso não está em ms
const ve = (ms: Membro[], email: string, p: Record<string, unknown>) => ms.some(m => {
  if (low(m.email) !== email || !naObra(m, String(p.obra))) return false;
  const pf = perfilDe(m);
  if (['admin', 'engenharia', 'producao', 'consulta'].includes(pf)) return true;
  return ['campo', 'seguranca'].includes(pf) && ((pf === 'seguranca' && !!p.seguranca) || low(p.criado_por as string) === email
    || (p.status !== 'avaliacao' && (m.disciplinas || []).includes(String(p.disciplina || ''))));
});
// quem corrige: o funcionário escolhido na pendência; sem ninguém escolhido (ou sem e-mail), todos de campo daquele ofício na obra.
// O escolhido não vê mais a pendência (saiu, trocou de ofício ou de obra): o ofício e a Engenharia, para escolher outro
async function corrigeQuem(ms: Membro[], p: Record<string, unknown>): Promise<{ para: string[]; nota: string }> {
  const oficio = campoDe(ms, String(p.disciplina || ''), String(p.obra || ''));
  if (p.responsavel) {
    const { data, error } = await sb.from('pend_funcionarios').select('email').eq('id', p.responsavel).maybeSingle();
    if (error) throw error;
    if (data && data.email) {
      if (ve(ms, low(data.email), p)) return { para: [low(data.email)], nota: '' };
      return { para: oficio.concat(engenhariaDe(ms, String(p.obra))), nota: '\n' + (p.responsavel_nome || 'O responsável') + ' não tem mais acesso a esta pendência. Escolha outra pessoa.' };
    }
  }
  return { para: oficio, nota: '' };
}

// envia para todos os aparelhos das pessoas; apaga inscrições que expiraram
async function enviar(emails: string[], aviso: Aviso): Promise<number> {
  const alvo = [...new Set(emails.map(low).filter(Boolean))];
  if (!alvo.length) return 0;
  const subs = (await todas(() => sb.from('push_inscricoes').select('endpoint,email,p256dh,auth').order('endpoint'))).filter(s => alvo.includes(low(s.email)));
  let n = 0;
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(aviso), { TTL: 60 * 60 * 24, urgency: 'high' });
      n++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from('push_inscricoes').delete().eq('endpoint', s.endpoint);
      else console.warn('push falhou', code, (e as Error).message);
    }
  }));
  return n;
}

const rotulo = (p: Record<string, string | null>) => [p.pavimento, p.local_tipo === 'Apartamento' ? (p.unidade ? 'Apto ' + p.unidade : 'Apartamento') : [p.local_tipo === 'Outro' && p.unidade ? '' : p.local_tipo, p.unidade].filter(Boolean).join(' '), p.comodo].filter(Boolean).join(' · ');

// um evento do histórico: nova pendência, sugestão, corrigida, reprovada, comentário
async function evento(ev: Record<string, string>, site: string) {
  const { data: p, error } = await sb.from('pendencias').select('*').eq('id', ev.pendencia).maybeSingle();
  if (error) throw error;
  if (!p) return { enviados: 0, motivo: 'pendência não existe' };
  const { data: o } = await sb.from('obras').select('nome').eq('id', p.obra).maybeSingle();
  const ms = await membros();
  const num = p.numero ? '#' + p.numero : 'Nova';
  const url = site + 'pendencias.html?obra=' + encodeURIComponent(p.obra) + '&p=' + p.id;
  const obra = o && o.nome ? ' · ' + o.nome : '';
  let para: string[] = []; let title = ''; let body = rotulo(p) + ' — ' + p.tipo;
  if ((ev.acao === 'criada' && (ev.para === 'avaliacao' || p.status === 'avaliacao')) || (ev.acao === 'status' && ev.para === 'avaliacao')) {
    // sugestão de quem é de campo (Engenharia avalia) ou pendência de segurança encaminhada, ou que virou de segurança (Segurança avalia)
    para = avaliaDe(ms, p);
    title = (p.seguranca ? 'Pendência de segurança para avaliar ' : 'Sugestão de pendência ') + num + obra;
  } else if (ev.acao === 'criada' || (ev.acao === 'status' && ev.de === 'avaliacao' && ev.para === 'aberta')) {
    const c = await corrigeQuem(ms, p); para = c.para; body += c.nota;
    title = 'Nova pendência ' + num + ' · ' + (PRI[p.prioridade] || p.prioridade) + obra;
  } else if (ev.acao === 'status' && ev.para === 'recusada') {
    para = [low(p.criado_por)];
    title = 'Sugestão ' + num + ' não aprovada' + obra;
    if (ev.comentario) body += '\nMotivo: ' + ev.comentario;
  } else if (ev.acao === 'status' && ev.para === 'corrigida') {
    para = decideDe(ms, p);
    title = 'Pendência ' + num + ' corrigida · conferir' + obra;
    if (ev.comentario) body += '\n' + ev.comentario;
  } else if (ev.acao === 'status' && ev.para === 'aberta' && ev.comentario === 'Continua pendente na reinspeção') {
    return { enviados: 0, motivo: 'avisado pela reinspeção' };
  } else if (ev.acao === 'status' && ev.para === 'aberta' && (ev.de === 'corrigida' || ev.de === 'fechada')) {
    const c = await corrigeQuem(ms, p); para = c.para;
    title = 'Pendência ' + num + (ev.de === 'fechada' ? ' reaberta' : ' reprovada') + obra;
    if (ev.comentario) body += '\nMotivo: ' + ev.comentario;
    body += c.nota;
  } else if (ev.acao === 'reinspecao' && ev.para === 'continua') {
    // reinspeção do andar: um aviso por pessoa e andar no dia, e não um por pendência
    const c = await corrigeQuem(ms, p); para = c.para;
    title = 'Reinspeção do ' + p.pavimento + ' · pendência continua' + obra;
    body = num + ' ' + body + (ev.comentario ? '\n' + ev.comentario : '') + c.nota + '\nSe outras deste andar continuarem hoje, não chega outro aviso: veja a lista.';
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()) + 'T00:00:00-03:00';
    const antes = await todas(() => sb.from('pendencia_eventos').select('id,por,pendencias!inner(*)').eq('acao', 'reinspecao').eq('para', 'continua')
      .eq('pendencias.obra', p.obra).eq('pendencias.pavimento', p.pavimento).gte('em', dia).lt('id', ev.id).order('id'));
    const ja = new Set<string>();
    for (const a of antes) for (const e of (await corrigeQuem(ms, a.pendencias)).para) if (e !== low(a.por) && ve(ms, e, a.pendencias)) ja.add(e);
    para = para.filter(e => !ja.has(e));
  } else if (ev.acao === 'comentario') {
    // comentário de quem é de campo vai para quem decide; de quem decide (ou outro), para quem corrige também
    const quem = ms.find(m => low(m.email) === low(ev.por));
    const decide = p.status === 'avaliacao' ? avaliaDe(ms, p) : decideDe(ms, p);
    para = quem && perfilDe(quem) === 'campo' ? decide.concat(low(p.criado_por)) : (p.status === 'avaliacao' ? [low(p.criado_por)] : (await corrigeQuem(ms, p)).para).concat(decide);
    title = 'Comentário na pendência ' + num + obra;
    body = rotulo(p) + '\n' + (ev.comentario || '');
  } else return { enviados: 0, motivo: 'evento sem aviso' };
  para = para.filter(e => e !== low(ev.por) && ve(ms, e, p));   // quem fez não recebe o próprio aviso; quem não vê a pendência, também não
  return { enviados: await enviar(para, { title, body, url, tag: 'pend-' + p.id }) };
}

// Mapa de Fachadas: aplicações cuja cura termina hoje, agrupadas por fachada e camada
const somaDias = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
async function fachadasLiberadas(hoje: string, site: string, nomeObra: (id: string) => string, paraDe: (obra: string) => string[]): Promise<number> {
  const data = await todas(() => sb.from('registros').select('painel,colecao,id,dados').like('painel', 'fachada:%').in('colecao', ['config', 'camadas', 'aplicacoes']).order('painel').order('colecao').order('id'));
  const porObra = new Map<string, { fach: Record<string, string>; cam: Record<string, { nome: string; cura: number; ordem: number }>; apl: Record<string, unknown>[] }>();
  for (const r of data) {
    const obra = String(r.painel).split(':')[1]; if (!obra) continue;
    const o = porObra.get(obra) || { fach: {}, cam: {}, apl: [] }; porObra.set(obra, o);
    const d = r.dados || {};
    if (r.colecao === 'config' && Array.isArray(d.fachadas)) for (const f of d.fachadas) o.fach[f.id] = f.nome;
    if (r.colecao === 'camadas') o.cam[d.id || r.id] = { nome: d.nome, cura: +d.cura || 0, ordem: +d.ordem || 0 };
    if (r.colecao === 'aplicacoes') o.apl.push(d);
  }
  let n = 0;
  for (const [obra, o] of porObra) {
    const ord = Object.entries(o.cam).sort((a, b) => a[1].ordem - b[1].ordem);
    const grupos = new Map<string, { area: number; qtd: number }>();
    for (const a of o.apl) {
      const c = o.cam[String(a.camada)]; if (!c || !c.cura || !/^\d{4}-\d{2}-\d{2}$/.test(String(a.data))) continue;
      if (somaDias(String(a.data), c.cura) !== hoje) continue;
      const i = ord.findIndex(x => x[0] === a.camada); const prox = i >= 0 && ord[i + 1] ? ord[i + 1][1].nome : '';
      const k = (o.fach[String(a.fachada)] || 'Fachada') + ': ' + c.nome + (prox ? ' liberado para ' + prox : ' concluído');
      const g = grupos.get(k) || { area: 0, qtd: 0 }; g.area += +(a.area as number) || 0; g.qtd++; grupos.set(k, g);
    }
    if (!grupos.size) continue;
    const linhas = [...grupos].map(([k, g]) => k + ' (' + g.qtd + ' área' + (g.qtd > 1 ? 's' : '') + ', ' + Math.round(g.area) + ' m²)');
    n += await enviar(paraDe(obra), { title: 'Fachada liberada hoje · ' + nomeObra(obra), body: linhas.join('\n'),
      url: site + 'fachadas.html?obra=' + encodeURIComponent(obra), tag: 'fachada-lib-' + obra });
  }
  return n;
}

/* ---------------- modificações dos apartamentos ---------------- */
type Item = { servico?: string; oficio?: string; instrucao?: string; saiu?: boolean; projeto?: boolean };
// aprovada: cada equipe afetada recebe o que muda e precisa dar "Estou ciente". Alterada depois de aprovada: só os serviços que mudaram.
// Cancelada: as equipes e quem já tinha dado ciência
async function personalizacao(p: Record<string, unknown>, site: string, mudou?: Item[], cancelada?: { leitores: string[] }) {
  const obra = String(p.obra || ''); if (!obra) return { enviados: 0 };
  const ms = await membros();
  const { data: o } = await sb.from('obras').select('nome').eq('id', obra).maybeSingle();
  const url = site + 'personalizacoes.html?obra=' + encodeURIComponent(obra) + '&p=' + encodeURIComponent(String(p.id || ''));
  let n = 0;
  if (cancelada) {
    const para = ((p.itens || []) as Item[]).flatMap(i => i.oficio ? campoDe(ms, i.oficio, obra) : [])
      .concat(emails(ms.filter(m => naObra(m, obra) && cancelada.leitores.map(low).includes(low(m.email)))));
    return { enviados: await enviar(para.filter(e => e !== low(p.atualizado_por as string)), { title: 'Modificação cancelada · Apto ' + p.unidade, body: (o ? o.nome + ' · ' : '') + p.titulo + '\nNão faça mais esta modificação.', url, tag: 'pers-' + p.id }) };
  }
  for (const i of (mudou || (p.itens || []) as Item[])) {
    if (!i.oficio) continue;
    n += await enviar(campoDe(ms, i.oficio, obra), { title: 'Modificação ' + (i.saiu ? 'retirada ' : mudou ? 'alterada ' : '') + '· Apto ' + p.unidade + ' · ' + (i.servico || ''),
      body: (o ? o.nome + ' · ' : '') + p.titulo + (i.saiu ? '\nEste serviço saiu da modificação.' : (i.instrucao ? '\n' + i.instrucao : '') + (i.projeto ? '\nO projeto mudou.' : '') + (!mudou ? '\nAbra e confirme que está ciente.' : p.status === 'aprovada' ? '\nAbra e confirme de novo que está ciente.' : '')), url, tag: 'pers-' + p.id + '-' + i.servico });
  }
  return { enviados: n };
}
// todo dia: frentes previstas para os próximos dias com ciência faltando, e as já liberadas em que a modificação mudou depois → Engenharia e a equipe do serviço
// deno-lint-ignore no-explicit-any
async function frentesEmRisco(hoje: string, site: string, nomeObra: (id: string) => string, ms: Membro[]) {
  const lim = new Date(hoje + 'T12:00:00'); lim.setDate(lim.getDate() + 5);
  const limite = lim.toISOString().slice(0, 10);
  const fr = await todas(() => sb.from('frentes').select('obra,servico,pavimento,previsto,liberada_em').or('liberada_em.not.is.null,previsto.lte.' + limite).order('id'));
  if (!fr.length) return 0;
  const ps = await todas(() => sb.from('personalizacoes').select('id,obra,pavimento,unidade,titulo,itens,atualizado_em,pers_ciencias(servico)').eq('status', 'aprovada').order('id'));
  let n = 0;
  for (const f of fr) {
    const faltam = ps.filter(p => p.obra === f.obra && p.pavimento === f.pavimento && (!f.liberada_em || p.atualizado_em > f.liberada_em)
      && ((p.itens || []) as Item[]).some(i => i.servico === f.servico) && !((p.pers_ciencias || []) as { servico: string }[]).some(c => c.servico === f.servico));
    if (!faltam.length) continue;
    const quando = f.liberada_em ? 'já está liberado e a modificação mudou depois' : f.previsto < hoje ? 'devia ter começado em ' + f.previsto.split('-').reverse().join('/') : 'começa em ' + f.previsto.split('-').reverse().join('/');
    const aviso = { title: f.servico + ' · ' + f.pavimento + ' ' + quando, body: nomeObra(f.obra) + ': falta a ciência da equipe em ' + faltam.map(p => 'apto ' + p.unidade).join(', '),
      url: site + 'planejamento.html?obra=' + encodeURIComponent(f.obra) + '&aba=frentes', tag: 'frente-' + f.obra + '-' + f.servico + '-' + f.pavimento };
    const oficios = new Set<string>(); faltam.forEach(p => ((p.itens || []) as Item[]).forEach(i => { if (i.servico === f.servico && i.oficio) oficios.add(i.oficio); }));
    const para = new Set(engenhariaDe(ms, f.obra)); for (const o of oficios) campoDe(ms, o, f.obra).forEach(e => para.add(e));
    n += await enviar([...para], aviso);
  }
  return n;
}

/* ---------------- frente liberada, cerâmica e serviços do dia ---------------- */
// deno-lint-ignore no-explicit-any
async function outros(c: any, site: string): Promise<{ enviados: number } | null> {
  const ms = await membros(), obra = String(c.obra || ''), un = (n: number, um: string, mais: string) => n + ' ' + (n === 1 ? um : mais);
  const { data: o } = obra ? await sb.from('obras').select('nome').eq('id', obra).maybeSingle() : { data: null };
  const linha = o && o.nome ? o.nome + '\n' : '', link = (pg: string) => site + pg + (pg.includes('?') ? '&' : '?') + 'obra=' + encodeURIComponent(obra);
  const manda = async (para: string[], title: string, body: string, url: string, tag: string) => ({ enviados: await enviar(para, { title, body, url, tag }) });
  // alguém saiu da empresa: quem assume recebe um aviso só, com todas
  if (c.tipo === 'assumiu') {
    const ns = (c.numeros || []) as number[];
    return await manda(emails(ms.filter(m => low(m.email) === low(c.para) && naObra(m, obra))), un(ns.length, 'pendência passou', 'pendências passaram') + ' para você', linha + ns.slice(0, 20).map(n => '#' + n).join(', ') + (ns.length > 20 ? ' e mais ' + (ns.length - 20) : ''), link('pendencias.html'), 'assumiu-' + obra);
  }
  // frente liberada: a equipe recebe onde pode entrar, onde não pode e o que mudou
  if (c.tipo === 'frente') {
    const a = c.aviso || {}, us = (l: { unidade: string }[]) => l.map(x => x.unidade).join(', '), bl = a.bloqueados || [], mo = a.modificados || [];
    return await manda(a.oficio ? campoDe(ms, a.oficio, obra) : [], 'Liberado: ' + a.servico + ', ' + a.pavimento, linha + [bl.length ? 'NÃO entrar ainda: ' + us(bl) : 'Todos os apartamentos liberados', mo.length ? 'Com modificação: ' + us(mo) : ''].filter(Boolean).join('\n'),
      link('personalizacoes.html'), 'frente-' + obra + '-' + a.servico + '-' + a.pavimento);
  }
  // cerâmica acima do previsto: o pedido vai para a Engenharia, a resposta volta para quem pediu
  if (c.tipo === 'cer_pedido') {
    const p = c.p || {}, onde = ['Apto ' + p.unidade, p.ambiente].filter(Boolean).join(', '), url = link('almoxarifado.html?aba=ceramicas&ver=pedidos'), tag = 'cer-pedido-' + p.id, cx = un(+c.caixas || 0, 'caixa', 'caixas');
    if (p.situacao === 'aberto') return await manda(engenhariaDe(ms, obra).filter(e => e !== low(p.por)), 'Pedido de cerâmica: ' + cx + ' a mais', linha + onde + '\n' + (p.motivo || ''), url, tag);
    return await manda(emails(ms.filter(m => low(m.email) === low(p.por) && naObra(m, obra))), p.situacao === 'autorizado' ? 'Cerâmica autorizada: ' + cx : 'Pedido de cerâmica negado', linha + onde + (p.resposta ? '\n' + p.resposta : ''), url, tag);
  }
  if (c.tipo === 'cer_excesso') {
    const ls = (c.locais || []) as { local: string; ambiente: string; motivo?: string }[];
    return await manda(engenhariaDe(ms, obra).filter(e => e !== low(c.por)), 'Cerâmica acima do previsto', linha + ls.slice(0, 5).map(l => [l.local, l.ambiente].filter(Boolean).join(', ') + (l.motivo ? ': ' + l.motivo : '')).join('\n') + (ls.length > 5 ? '\ne mais ' + (ls.length - 5) : ''), link('almoxarifado.html?aba=ceramicas'), 'cer-excesso-' + obra);
  }
  // 13h15: serviços de hoje sem marcação (a Produção marca, a Engenharia acompanha). 14h: de novo, só para quem tocou em "Lembrar às 14h"
  if (c.tipo === 'servicos_dia' || c.tipo === 'servicos_lembrar') {
    const lembrar = c.tipo === 'servicos_lembrar', hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const pediram = lembrar ? await todas(() => sb.from('push_inscricoes').select('endpoint,email,lembrar_obras').eq('lembrar_dia', hoje).order('endpoint')) : [];
    if (lembrar && !pediram.length) return { enviados: 0 };
    // o banco e as funções são publicados antes do site: enquanto não existe a tela em que se marca o serviço, não cobra ninguém
    const tela = await fetch(site + 'novo/planejamento.html', { method: 'HEAD' }).catch(() => null);
    if (tela && tela.status === 404) return { enviados: 0, motivo: 'o site ainda não tem os serviços do dia' };
    const { data, error } = await sb.rpc('plan_dia_faltam'); if (error) throw error;
    let enviados = 0;
    for (const f of data || []) {
      if (!f.faltam) continue;
      const ps = ((f.pavimentos || []) as string[]).map(p => p.replace(/ pavimento$/, '')), so = ps.every(p => /^\d+º$/.test(p));
      const onde = ps.length > 1 ? ps.slice(0, -1).join(', ') + ' e ' + ps[ps.length - 1] : ps[0] || '';
      enviados += await enviar(engenhariaDe(ms, f.obra).concat(producaoDe(ms, f.obra)).filter(e => !lembrar || pediram.some(s => low(s.email) === e && (s.lembrar_obras || []).includes(f.obra))), { title: 'Atualizar serviços do dia', body: 'Faltam ' + f.faltam + (onde ? ': ' + onde + (so ? ' pavimento' : '') : '') + '.', url: site + 'planejamento.html?obra=' + encodeURIComponent(f.obra) + '&aba=hoje', tag: 'servicos-' + f.obra, ...(lembrar ? {} : { lembrar: f.obra }) });
    }
    return { enviados };
  }
  return null;
}

// todo dia: vencidas para quem corrige e para quem fecha; resumo para a Engenharia (cada um só das suas obras)
async function diario(site: string) {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const ler = (col: string) => todas(() => sb.from('pendencias').select('id,obra,numero,status,disciplina,prioridade,prazo,seguranca,criado_por' + col).is('excluida_em', null).not('status', 'in', '(fechada,recusada)').order('id'));
  let ps; try { ps = await ler(',responsavel'); } catch (_) { ps = await ler(''); }   // banco ainda sem a coluna
  // e-mail de cada funcionário (para as vencidas de quem foi escolhido irem só para ele)
  const emailFunc = new Map<string, string>();
  try { const fs = await todas(() => sb.from('pend_funcionarios').select('id,email').order('id')); for (const f of fs) if (f.email) emailFunc.set(f.id, low(f.email)); } catch (_) { /* tabela ainda não existe */ }
  const { data: obras } = await sb.from('obras').select('id,nome');
  const nomeObra = (id: string) => ((obras || []).find(o => o.id === id) || { nome: id }).nome;
  const ms = await membros();
  let enviados = 0;
  // corpos de prova que rompem hoje ou estão sem resultado → Engenharia
  try {
    const { data: rs } = await sb.rpc('rompimentos_resumo');
    for (const r of rs || []) {
      if (!r.hoje && !r.pendentes) continue;
      enviados += await enviar(engenhariaDe(ms, r.obra), { title: 'Corpos de prova · ' + nomeObra(r.obra),
        body: [r.hoje ? r.hoje + ' rompem hoje' : '', r.pendentes ? r.pendentes + ' sem resultado lançado' : ''].filter(Boolean).join(' · '),
        url: site + 'concretagem.html?obra=' + encodeURIComponent(r.obra), tag: 'cp-' + r.obra });
    }
  } catch (e) { console.warn('rompimentos', e); }
  // fachadas: áreas cuja cura termina hoje (liberadas para a próxima camada) → Engenharia
  try { enviados += await fachadasLiberadas(hoje, site, nomeObra, obra => engenhariaDe(ms, obra)); } catch (e) { console.warn('fachadas', e); }
  // modificações: frentes previstas com ciência faltando
  try { enviados += await frentesEmRisco(hoje, site, nomeObra, ms); } catch (e) { console.warn('frentes', e); }
  for (const obra of [...new Set(ps.map(p => p.obra))]) {
    const da = ps.filter(p => p.obra === obra);
    const venc = da.filter(p => (p.status === 'aberta' || p.status === 'em_correcao') && p.prazo && p.prazo < hoje);
    const url = site + 'pendencias.html?obra=' + encodeURIComponent(obra);
    // as de quem foi escolhido: para ele
    const escolhido = (p: Record<string, unknown>) => p.responsavel ? emailFunc.get(String(p.responsavel)) : undefined;
    const dePessoa = (p: Record<string, unknown>) => { const e = escolhido(p); return e && ve(ms, e, p) ? e : undefined; };
    for (const email of [...new Set(venc.map(dePessoa).filter(Boolean))] as string[]) {
      const v = venc.filter(p => dePessoa(p) === email);
      enviados += await enviar([email], { title: v.length + ' pendência' + (v.length > 1 ? 's vencidas' : ' vencida') + ' para você',
        body: nomeObra(obra) + ': ' + v.map(p => '#' + p.numero).join(', '), url, tag: 'venc-' + obra + '-eu' });
    }
    // as outras, por ofício, para quem é de campo
    const semPessoa = venc.filter(p => !dePessoa(p));
    for (const disc of [...new Set(semPessoa.map(p => p.disciplina))]) {
      const v = semPessoa.filter(p => p.disciplina === disc);
      enviados += await enviar(campoDe(ms, disc, obra), { title: v.length + ' pendência' + (v.length > 1 ? 's vencidas' : ' vencida') + ' · ' + disc,
        body: nomeObra(obra) + ': ' + v.map(p => '#' + p.numero).join(', '), url, tag: 'venc-' + obra + '-' + disc });
    }
    // Segurança: vencidas de segurança
    const vs = venc.filter(p => p.seguranca);
    if (vs.length) enviados += await enviar(segurancaDe(ms, obra), { title: vs.length + ' pendência(s) de segurança vencida(s)', body: nomeObra(obra) + ': ' + vs.map(p => '#' + p.numero).join(', '), url, tag: 'venc-seg-' + obra });
    // Segurança: as que esperam a avaliação dela
    const as = da.filter(p => p.status === 'avaliacao' && p.seguranca);
    if (as.length) enviados += await enviar(decideDe(ms, as[0]), { title: as.length + ' pendência(s) de segurança para avaliar', body: nomeObra(obra) + ': ' + as.map(p => '#' + p.numero).join(', '), url, tag: 'aval-seg-' + obra });
    // Engenharia: resumo do dia
    const ab = da.filter(p => p.status === 'aberta').length, ec = da.filter(p => p.status === 'em_correcao').length, co = da.filter(p => p.status === 'corrigida').length;
    const av = da.filter(p => p.status === 'avaliacao' && !p.seguranca).length;
    if (ab + ec + co + av) {
      const saiu = da.filter(p => p.status !== 'avaliacao' && escolhido(p) && !dePessoa(p));   // o responsável não vê mais a pendência
      const crit = venc.filter(p => p.prioridade === 'critica').length;
      enviados += await enviar(engenhariaDe(ms, obra), { title: 'Resumo das pendências · ' + nomeObra(obra),
        body: ab + ' aberta(s), ' + ec + ' em correção, ' + co + ' corrigida(s) aguardando aprovação' + (av ? ', ' + av + ' sugestão(ões) para avaliar' : '') + (venc.length ? ' · ' + venc.length + ' vencida(s)' + (crit ? ' (' + crit + ' crítica' + (crit > 1 ? 's' : '') + ')' : '') : '') + (saiu.length ? '\nResponsável sem acesso, escolha outro: ' + saiu.map(p => '#' + p.numero).join(', ') : ''),
        url, tag: 'resumo-' + obra });
    }
  }
  return { enviados };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const falha = configurar();
    if (falha) return resp({ erro: falha }, 500);
    const corpo = await req.json().catch(() => ({}));
    const site = String(corpo.site || Deno.env.get('SITE_URL') || '');
    // aviso de teste, pedido pelo próprio site: confere o login e manda só para a pessoa
    if (corpo.tipo === 'teste') {
      const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const { data: { user } } = await sb.auth.getUser(token);
      if (!user || !user.email) return resp({ erro: 'não autorizado' }, 401);
      const n = await enviar([user.email], { title: 'Avisos ativados', body: 'Este aparelho vai receber os avisos das pendências.', url: site || '/', tag: 'teste' });
      return resp({ enviados: n });
    }
    if ((req.headers.get('x-aviso-segredo') || '').trim() !== env('AVISO_SEGREDO')) return resp({ erro: 'não autorizado' }, 401);
    if (corpo.tipo === 'evento') return resp(await evento(corpo.evento || {}, site));
    if (corpo.tipo === 'diario') return resp(await diario(site));
    if (corpo.tipo === 'personalizacao') return resp(await personalizacao(corpo.p || {}, site, corpo.mudou));
    if (corpo.tipo === 'pers_cancelada') return resp(await personalizacao(corpo.p || {}, site, undefined, { leitores: corpo.leitores || [] }));
    // a cópia de segurança automática falhou (avisado pela função "usuarios") → administradores
    if (corpo.tipo === 'backup_falhou') return resp({ enviados: await enviar(adminsDe(await membros()), { title: 'A cópia de segurança falhou', body: String(corpo.corpo || '') + '\nA cópia anterior continua guardada. Abra a Administração e gere uma cópia agora.', url: site + 'admin.html', tag: 'backup' }) });
    // concreto abaixo do fck (avisado pelo Mapa de Concretagem) → Engenharia
    if (corpo.tipo === 'concreto') {
      const ms = await membros();
      const para = engenhariaDe(ms, String(corpo.obra || '')).filter(e => e !== low(corpo.por));
      return resp({ enviados: await enviar(para, { title: String(corpo.titulo || 'Concreto abaixo do fck'), body: String(corpo.corpo || ''),
        url: site + 'concretagem.html?obra=' + encodeURIComponent(String(corpo.obra || '')), tag: 'concreto-' + corpo.obra }) });
    }
    // quebra de cura (avisada pelo Mapa de Fachadas) → Engenharia
    if (corpo.tipo === 'fachada') {
      const ms = await membros();
      const para = engenhariaDe(ms, String(corpo.obra || '')).filter(e => e !== low(corpo.por));
      return resp({ enviados: await enviar(para, { title: String(corpo.titulo || 'Quebra de cura na fachada'), body: String(corpo.corpo || ''),
        url: site + 'fachadas.html?obra=' + encodeURIComponent(String(corpo.obra || '')), tag: 'fachada-' + corpo.obra }) });
    }
    const r = await outros(corpo, site);
    return r ? resp(r) : resp({ erro: 'tipo desconhecido' }, 400);
  } catch (e) {
    console.error(e);
    return resp({ erro: (e as Error).message }, 500);
  }
});

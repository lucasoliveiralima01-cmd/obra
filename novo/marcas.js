/* =====================================================================
   Marcas do serviço do dia que esperam o sinal (window.Marcas).
   A casca carrega este arquivo em toda página da versão nova: a marca feita em
   Planejamento sai de onde a pessoa estiver quando o sinal voltar.
   A fila fica no aparelho, em 'plan-fila' (nuvem.js conta por ela ao sair): uma
   marca por serviço e dia, com a obra e a pessoa. Vale a última, então mandar
   duas vezes não repete nada. A recusada fica com o erro até a pessoa responder
   em Planejamento. Depois de cada envio sai o evento 'marcas' no document,
   com { o, linha } de cada uma que foi (linha: como ficou no banco, ou null).
   ===================================================================== */
(function () {
'use strict';
const FILA = 'plan-fila', DITO = { andou: 'Feito', terminou: 'Terminado', parou: 'Não feito' }; let NV = null, sb = null, envio = null;
const semRede = e => !navigator.onLine || /fetch|network|load failed|demorou/i.test(String((e && e.message) || e));
const comPrazo = (pr, ms) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(Error('demorou demais')), ms))]);
const eu = () => NV ? String(NV.usuario.email || '').toLowerCase() : '';
const ler = () => { try { return JSON.parse(localStorage.getItem(FILA)) || {}; } catch (e) { return {}; } };
const gravar = f => { try { localStorage.setItem(FILA, JSON.stringify(f)); return true; } catch (e) { return false; } };
const minhas = obra => Object.values(ler()).filter(o => o.por === eu() && (!obra || o.obra === obra));

const enviar = () => envio = envio || mandar().finally(() => { envio = null; });   // um envio por vez; quem marca durante um envio espera o mesmo
async function mandar() {
  if (!NV || !navigator.onLine || !minhas().some(o => !o.erro)) return; const foram = [];
  const tudo = async () => { const { data } = await comPrazo(sb.auth.getSession(), 15000); if (!data.session || data.session.user.email.toLowerCase() !== eu()) return;   // outra pessoa entrou por outra aba
    for (const feito = new Set(); ;) { const o = minhas().find(x => !x.erro && !feito.has(x.k + x.seq)); if (!o) break; feito.add(o.k + o.seq); let erro = '';
      try { foram.push({ o, linha: await comPrazo(o.apagar ? apagar(o) : marcar(o), 20000) }); }
      catch (e) { if (semRede(e)) { const f = ler(); if (f[o.k]) { f[o.k].tentou = true; gravar(f); } break; } erro = String(e.message || e).replace(/^.*?:\s*(?=Falta|Só|Você)/, ''); }
      const f = ler(); if (f[o.k] && f[o.k].seq === o.seq) { if (erro) f[o.k].erro = erro; else delete f[o.k]; gravar(f); } } };   // marcada de novo durante o envio: a mais nova continua na fila
  try { if (navigator.locks) await navigator.locks.request('plan-envio', { ifAvailable: true }, l => l && tudo()); else await tudo(); } catch (e) { console.warn('envio', e); }
  document.dispatchEvent(new CustomEvent('marcas', { detail: foram })); Casca.sinal();
}
const noBanco = async o => { const { data, error } = await sb.from('plan_dia').select('*').eq('obra', o.obra).eq('chave', o.row.chave).eq('dia', o.row.dia).maybeSingle(); if (error) throw error; return data; };
async function marcar(o) {
  // ficou esperando: se outra pessoa marcou diferente depois, quem decide é a pessoa, em Planejamento
  if (o.tentou && !o.forcar) { const at = await noBanco(o); if (at && at.por !== o.por && Date.parse(at.em) > Date.parse(o.em) && (at.estado !== o.row.estado || (at.motivo || '') !== (o.row.motivo || ''))) throw Error(NV.pessoas.nome(at.por) + ' marcou "' + DITO[at.estado] + '" depois de você.'); }
  const { data, error } = await sb.from('plan_dia').upsert(Object.assign({ em: o.em }, o.row), { onConflict: 'obra,semana,chave,dia' }).select(); if (error) throw error;
  return data[0] || await noBanco(o);
}
async function apagar(o) {
  const { data, error } = await sb.from('plan_dia').delete().eq('obra', o.obra).eq('chave', o.row.chave).eq('dia', o.row.dia).select('id'); if (error) throw error;
  if (!data.length && await noBanco(o)) throw Error('Não dá mais para desfazer. Peça à Engenharia.'); return null;
}

(window.NUVEM_PRONTA || Promise.resolve(null)).then(nv => { if (!nv) return; NV = nv; sb = nv.cliente; enviar();
  // com sinal fraco o aparelho não avisa que o sinal voltou: enquanto houver o que enviar, tenta de novo
  addEventListener('online', enviar); document.addEventListener('visibilitychange', () => { if (!document.hidden) enviar(); }); setInterval(enviar, 20000); });
window.Marcas = { ler, gravar, minhas, enviar, semRede, DITO };
})();

/* Motor do Mapa de Concretagem: modelo, planta, 3D, caminhões, corpos de prova, revisões e exportação.
   Usado por concretagem.html e por novo/concretagem.html: o mesmo código para as duas versões, que acham na tela os mesmos ids. */
(function(){
/* cópia intacta da página (antes de qualquer renderização) para gerar o HTML com os dados embutidos */
const PAGE0=(()=>{ try{ const sel='title,style[data-pv],link[rel="stylesheet"],link[rel="preconnect"]';
  const h=[...document.querySelectorAll(sel)].map(e=>e.outerHTML).join('\n');
  const b=[...document.body.children].filter(e=>!/^(SCRIPT|STYLE|LINK|TITLE|META)$/.test(e.tagName)).map(e=>e.outerHTML).join('\n');
  const sc=[...document.querySelectorAll('script[data-pv]')].map(e=>e.outerHTML).join('\n');
  return sc?{h,b,s:sc}:null }catch(e){ return null } })();
'use strict';
/* ======================= utilidades ======================= */
const RAIZ=window.Versao?Versao.raiz:'';   // novo/ usa este mesmo arquivo
const $=id=>document.getElementById(id);
let TK={}; const css=n=>TK[n]!==undefined?TK[n]:(TK[n]=getComputedStyle(document.documentElement).getPropertyValue(n).trim());
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function toast(t,ms){const el=$('toast'); el.textContent=t; el.hidden=false; clearTimeout(toast.t); toast.t=setTimeout(()=>el.hidden=true,ms||3800)}
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parseD=s=>{const [y,m,d]=String(s).split('-').map(Number); return new Date(y,(m||1)-1,d||1)};
const today=()=>iso(new Date());
const addDays=(s,n)=>{const d=parseD(s); d.setDate(d.getDate()+n); return iso(d)};
const fmtD=s=>{if(!s) return '—'; const [y,m,d]=s.split('-'); return d+'/'+m+'/'+y};
const fmtDs=s=>{if(!s) return '—'; const [y,m,d]=s.split('-'); return d+'/'+m+'/'+y.slice(2)};
const daysBetween=(a,b)=>Math.round((parseD(b)-parseD(a))/864e5);
const f1=v=>v==null||isNaN(v)?'—':(+v).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const f2=v=>v==null||isNaN(v)?'—':(+v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const numBR=v=>{if(v==null||v==='') return null; if(typeof v==='number') return v; const n=parseFloat(String(v).trim().replace(/\s/g,'').replace(/,+/g,'.')); return isNaN(n)?null:n};
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const clone=o=>JSON.parse(JSON.stringify(o));

const PAL=['#d1453b','#2f7fb8','#2f9a59','#e39b1c','#7b52b0','#11a3a3','#e2703a','#4d6a80','#b54d86','#8a9a1e',
  '#8c2f39','#5aa9e6','#1f6f43','#c9a227','#3d3b8e','#e07fa6','#7a5230','#6cc070','#a23b72','#2b4c7e'];
const AGES=['7','28','63'];
const PER_EL=new Set(['IFCCOLUMN','IFCPILE','IFCFOOTING']);
const TNAME={IFCCOLUMN:'Pilar',IFCBEAM:'Viga',IFCSLAB:'Laje',IFCSTAIR:'Escada',IFCSTAIRFLIGHT:'Lance de escada',IFCFOOTING:'Bloco/sapata',IFCPILE:'Estaca',IFCWALL:'Parede/cortina',IFCWALLSTANDARDCASE:'Parede/cortina',IFCRAMP:'Rampa',IFCRAMPFLIGHT:'Lance de rampa',IFCMEMBER:'Membro',IFCPLATE:'Placa',IFCBUILDINGELEMENTPROXY:'Elemento'};
const tname=t=>TNAME[t]||String(t||'').replace(/^IFC/,'').toLowerCase();

/* ======================= estado ======================= */
const S={
  res:null, modelName:'', isDemo:false, storeys:[], stById:new Map(), stByName:new Map(), els:[],
  conc:[], cfg:{fornecedor:'', obra:'', carimbo:{}, pranchas:{}, exp:{}}, bgs:{},
  revs:[], rev:null, concLive:null, roBase:false,
  view:'3d', pav:null, color:'truck', until:null, cut:true,
  sel:null, mode:null, readOnly:false, open:new Set()
};
// S.sel: {k:'t',cid,tid} | {k:'e',el} | {k:'c',cid}
// S.mode: {k:'draw',cid,tid,tool:'free'|'pts',pts:[]} | {k:'pil',cid,tid} | {k:'bg'}

/* ======================= armazenamento ======================= */
const LSK='pavei_concretagem_v1';
const roMsg=()=>toast(S.enc?'A concretagem desta obra foi encerrada. Um administrador pode reabrir.':S.semLer?'Os dados não carregaram por completo. Recarregue a página para editar.':'Acesso somente leitura.');
const Store={
  kind:'local', db:null, assets:null, downloads:null, unsub:null,
  // leitura que falhou na abertura: a tela fica só para ver, com aviso. Gravar por cima do que não foi lido apagaria os dados
  falta:new Set(),
  leu(q){ this.falta.delete(q); if(this.pronto) this.travar() },
  travar(){ const f=this.falta.size>0; if(f===!!S.semLer) return; S.semLer=f; if(f){ S.leitor=S.roBase||S.readOnly&&!S.rev; S.readOnly=S.roBase=true } else { S.roBase=S.leitor; if(!S.rev) S.readOnly=S.roBase }
    let b=$('semLer'); if(!b){ b=document.createElement('div'); b.id='semLer'; b.setAttribute('role','alert'); b.style.cssText='position:sticky;top:0;z-index:40;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:center;padding:9px 12px;background:var(--warn-soft);border-bottom:2px solid var(--warn);color:var(--ink);font-size:.92rem;text-align:center'; document.body.prepend(b);
      const em=window.Nuvem&&Nuvem.copiaEm; b.innerHTML='<span>'+(em?'<b>Sem sinal.</b> Este é o mapa guardado neste aparelho em '+new Date(em).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+'. Dá para consultar. Para alterar, espere o sinal voltar.':'<b>Os dados desta obra não carregaram por completo.</b> Não dá para editar até eles abrirem.')+'</span><button class="btn sm" type="button">Tentar de novo</button>'; b.querySelector('button').onclick=()=>location.reload() }
    b.hidden=!f; b.style.display=f?'flex':'none';
    ['bNewC','bBg','bRev'].forEach(id=>{ const e=$(id); if(e) e.hidden=f||S.leitor }) },
  // troca um conjunto por outro de uma vez: grava tudo num envio só (ou entra tudo, ou nada muda) e só depois tira o que sobrou
  async trocar(linhas,sobras){
    const t=()=>Nuvem.cliente.from('registros'), em=new Date().toISOString(), por=(Nuvem.usuario&&Nuvem.usuario.email)||null;
    if(linhas.length){ const {error}=await t().upsert(linhas.map(([colecao,o])=>({painel:Nuvem.painel,colecao,id:o.id,dados:o,atualizado_em:em,atualizado_por:por}))); if(error){ console.warn(error); return 'nada' } }
    for(const [col,ids] of sobras) for(let i=0;i<ids.length;i+=80){ const {error}=await t().delete().eq('painel',Nuvem.painel).eq('colecao',col).in('id',ids.slice(i,i+80)); if(error){ console.warn(error); return 'sobrou' } }
    return 'ok' },
  async init(){
    let db=null;
    const nv=window.Nuvem||null; if(nv) db=nv.db;
    if(db){
      this.kind='db'; this.db=db; this.assets=nv.assets; this.downloads=null;
      // quem só visualiza (perfil Consulta) não vê os botões de edição
      if(nv.papel==='leitor'){ S.readOnly=true; ['bNewC','bBg','bRev','bIfc','eIfc'].forEach(id=>{ const b=document.getElementById(id); if(b) b.hidden=true }); document.querySelector('#empty span').textContent='A Engenharia ainda não importou o modelo da estrutura.' }
      // a obra (nome e modelo IFC) vem do cadastro de obras, comum a todas as ferramentas
      try{ S.obra=await nv.obras.obter(nv.obraId) }catch(e){ console.error(e); S.obra=undefined }
      if(!S.obra) return false;
      this.falta=new Set(['config','fundos','concretagens','revisoes']);
      try{ const c=await db.doc('config/obra').get(); if(c.exists) Object.assign(S.cfg,c.data()); if(!c.copia) this.falta.delete('config') }catch(e){ console.warn('config',e) }
      S.cfg.obra=S.obra.nome;
      try{ const q=await db.collection('fundos').get(); q.docs.forEach(d=>S.bgs[d.id]=d.data()); if(!q.copia) this.falta.delete('fundos') }catch(e){ console.warn('fundos',e) }
      await new Promise(res=>{let first=true;
        this.unsub=db.collection('concretagens').onSnapshot(snap=>{
          const novo=snap.docs.map(d=>clone(d.data()));
          // vendo uma revisão: guarda a versão atual e continua mostrando a revisão
          if(S.rev){ S.concLive=novo; aplicarRev() } else S.conc=novo;
          if(this.falta.has('concretagens')&&!snap.copia) this.leu('concretagens');
          if(first){first=false; res()} else { invalidateData(); invalidateVol(); afterDataChange(false) }
        },err=>{ toast('A conexão com os dados compartilhados caiu. Recarregue a página.'); if(first){first=false; res()} });
        setTimeout(()=>{ if(first){first=false; res()} },8000);
      });
      await new Promise(res=>{let first=true;
        db.collection('revisoes').onSnapshot(snap=>{
          S.revs=snap.docs.map(d=>clone(d.data())); if(this.falta.has('revisoes')&&!snap.copia) this.leu('revisoes');
          if(S.rev&&!curRev()){ S.rev=null; aplicarRev(); invalidateData(); invalidateVol() }
          if(first){first=false; res()} else afterDataChange(false)
        },()=>{ if(first){first=false; res()} });
        setTimeout(()=>{ if(first){first=false; res()} },8000);
      });
      await new Promise(res=>{ let first=true; const fim=()=>{ if(first){ first=false; res() } };
        db.collection('config').onSnapshot(snap=>{ const e=snap.docs.find(d=>d.id==='encerramento'); encerrou(e?e.data():null); fim() },fim); setTimeout(fim,8000) });
      this.pronto=true; this.travar();
    } else {
      this.kind='local';
      try{ const j=JSON.parse(localStorage.getItem(LSK)||'null'); if(j){ S.conc=j.conc||[]; S.revs=j.revs||[]; Object.assign(S.cfg,j.cfg||{}); S.bgs=j.bgs||{} } }catch(e){}
      // arquivo HTML baixado com os dados embutidos: na primeira abertura carrega a cópia; depois valem as alterações feitas neste navegador
      const SN=window.SNAPSHOT; if(SN&&S.cfg.snapFrom!==SN.salvo){
        S.conc=clone(SN.conc||[]); S.cfg=Object.assign({obra:'',fornecedor:''},SN.cfg||{},{snapFrom:SN.salvo}); S.bgs=clone(SN.bgs||{}); this.fromSnap=true;
        for(const [k,u] of Object.entries(SN.img||{})){ try{ await idbPut('bg:'+k,await (await fetch(u)).blob()) }catch(e){} }
        if(SN.model&&SN.model.gz){ try{ await idbPut('ifc',{name:SN.model.name,buf:await gunzipB64(SN.model.gz)}) }catch(e){} } else { try{ await idbDel('ifc') }catch(e){} }
        S.cfg.semExemplo=!(SN.model&&SN.model.demo);
        this.persistLocal() }
    }
    return true;
  },
  modelo(){ return this.kind==='db'?(S.obra&&S.obra.modelo):S.cfg.modelo },
  persistLocal(){ try{ localStorage.setItem(LSK,JSON.stringify({conc:S.concLive||S.conc,revs:S.revs,cfg:S.cfg,bgs:S.bgs})) }catch(e){ toast('Não foi possível salvar neste navegador (armazenamento cheio ou bloqueado). Exporte o Excel.') } },
  // Salva uma concretagem. No modo online confere se outra pessoa salvou a mesma
  // concretagem depois que esta versão foi aberta; se sim, pergunta o que fazer.
  // Gravações da mesma concretagem entram em fila para não se atropelarem.
  fila:{}, minhas:{},
  saveConc(c,forcar){ const k=c.id; const p=(this.fila[k]||Promise.resolve()).then(()=>this._saveConc(c,forcar));
    this.fila[k]=p.catch(()=>{}); return p },
  async _saveConc(c,forcar){
    if(S.rev){ toast('Você está vendo uma revisão. Volte à versão atual para editar.',5000); return false }
    c=JSON.parse(JSON.stringify(c,(k,v)=>k&&k[0]==='_'?undefined:v));
    const i=S.conc.findIndex(x=>x.id===c.id);
    // versão que a pessoa abriu: null = nova; undefined = antiga sem data (grava sem conferir)
    let base=i<0?null:(c.atualizado||undefined);
    const mv=this.minhas[c.id]; if(base&&mv&&mv.velhas.has(base)) base=mv.ultima;
    c.atualizado=new Date().toISOString(); if(window.Nuvem&&Nuvem.usuario) c.por=Nuvem.usuario.email;
    const antes=i>=0?S.conc[i]:null; if(i>=0) S.conc[i]=c; else S.conc.push(c);
    if(this.kind==='db'){
      try{ await this.db.doc('concretagens/'+c.id).set(JSON.parse(JSON.stringify(c)),forcar?{forcar:true}:{base});
        const m=this.minhas[c.id]||(this.minhas[c.id]={velhas:new Set(),ultima:null}); if(base) m.velhas.add(base); if(m.ultima) m.velhas.add(m.ultima); m.ultima=c.atualizado;
        try{ avisarReprovados(antes,c) }catch(e){ console.warn('reprovados',e) } }
      catch(e){
        if(e&&e.code==='conflito'){ this.conflito(c,e); return null }   // null: a tela de conflito já abriu
        const j=S.conc.findIndex(x=>x.id===c.id); if(j>=0){ if(antes) S.conc[j]=antes; else S.conc.splice(j,1) }
        this.writeErr(e); afterDataChange(false); return false }
    } else this.persistLocal();
    return true;
  },
  // Outra pessoa salvou a mesma concretagem: mostra a versão dela e deixa escolher.
  conflito(minha,e){
    const j=S.conc.findIndex(x=>x.id===minha.id);
    if(e.atual){ if(j>=0) S.conc[j]=clone(e.atual); else S.conc.push(clone(e.atual)) } else if(j>=0) S.conc.splice(j,1);
    afterDataChange(false);
    const quem=e.por?(Nuvem.pessoas?Nuvem.pessoas.nome(e.por):String(e.por).split('@')[0]):'outra pessoa';
    const hora=e.em?new Date(e.em).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'';
    openSheet('Alteração ao mesmo tempo',`<p style="margin-top:0">Esta concretagem ${e.atual?'foi alterada':'foi excluída'} por <b>${esc(quem)}</b>${hora?' às '+hora:''}, enquanto você editava.</p>
      <p class="muted">A tela já mostra a versão de ${esc(quem)}. Você pode manter essa versão ou gravar a sua por cima dela.</p>`,
      `<button class="btn ghost" id="cfMinha">Gravar a minha por cima</button><button class="btn" id="cfDele">Manter a de ${esc(quem)}</button>`);
    $('cfDele').onclick=()=>{ closeSheet(); toast('Mantida a versão de '+quem+'.') };
    $('cfMinha').onclick=async()=>{ $('cfMinha').disabled=true; if(await Store.saveConc(clone(minha),true)){ closeSheet(); afterDataChange(false); toast('Sua versão foi gravada.') } else if($('cfMinha')) $('cfMinha').disabled=false };   // sem sinal: a escolha continua na tela
  },
  // revisões: cópias guardadas do mapa de um pavimento (não se editam, só se criam e apagam)
  async saveRev(r){ const i=S.revs.findIndex(x=>x.id===r.id); if(i>=0) S.revs[i]=r; else S.revs.push(r);
    if(this.kind==='db'){ try{ await this.db.doc('revisoes/'+r.id).set(clone(r)) }catch(e){ S.revs=S.revs.filter(x=>x.id!==r.id); this.writeErr(e); return false } }
    else this.persistLocal();
    return true },
  async removeRev(id){ const antes=S.revs; S.revs=S.revs.filter(x=>x.id!==id);
    if(this.kind==='db'){ try{ await this.db.doc('revisoes/'+id).delete() }catch(e){ S.revs=antes; this.writeErr(e); return false } }
    else this.persistLocal();
    return true },
  async removeConc(id){
    if(S.rev){ toast('Você está vendo uma revisão. Volte à versão atual para editar.',5000); return false }
    if(this.kind==='db'){ try{ await this.db.doc('concretagens/'+id).delete() }catch(e){ this.writeErr(e); return false } }
    S.conc=S.conc.filter(x=>x.id!==id); delete this.minhas[id]; if(this.kind!=='db') this.persistLocal();
    return true;
  },
  async saveCfg(){ if(S.semLer){ roMsg(); return } if(this.kind==='db'){ try{ await this.db.doc('config/obra').set(clone(S.cfg)) }catch(e){ this.writeErr(e) } } else this.persistLocal() },
  async saveBg(key){ if(S.semLer){ roMsg(); return } const v=S.bgs[key]; if(this.kind==='db'){ try{ if(v) await this.db.doc('fundos/'+key).set(clone(v)); else await this.db.doc('fundos/'+key).delete() }catch(e){ this.writeErr(e) } } else this.persistLocal() },
  writeErr(e){
    const c=e&&e.code;
    if(c==='invalid_argument'||c==='permission_denied'){ S.readOnly=S.roBase=true; toast('Você só tem acesso de leitura a este painel. Peça acesso de edição ao responsável.') }
    else if(c==='quota_exceeded') toast('O espaço de dados do painel acabou. Exporte o Excel e remova concretagens antigas.');
    else toast('Não foi possível salvar. Confira a internet e tente de novo.',6000);
  },
  async saveFile(name,data,mime){
    if(this.downloads){
      try{ await this.downloads.save({filename:name,data}); return }catch(e){ const c=e&&e.code; if(c==='declined') return; if(c==='rate_limited'){ toast('Já há um download aguardando confirmação.'); return } if(c!=='unavailable'&&c!=='not_granted'&&c!=='capability_disabled'&&c!=='capability_removed'){ toast('Não foi possível baixar o arquivo ('+c+').'); return } }
    }
    try{ const b=data instanceof Blob?data:new Blob([data],{type:mime||'application/octet-stream'}); const u=URL.createObjectURL(b); const a=document.createElement('a'); a.href=u; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),4000) }
    catch(e){ toast('O navegador bloqueou o download.') }
  }
};
// IndexedDB (cache do IFC e das imagens no modo local)
function idb(){return new Promise((res,rej)=>{let r; try{r=indexedDB.open('pavei_concretagem',1)}catch(e){rej(e);return} r.onupgradeneeded=()=>{const d=r.result; if(!d.objectStoreNames.contains('f')) d.createObjectStore('f')}; r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error)})}
async function idbPut(k,v){const d=await idb(); return new Promise((res,rej)=>{const t=d.transaction('f','readwrite'); t.objectStore('f').put(v,k); t.oncomplete=res; t.onerror=()=>rej(t.error)})}
async function idbGet(k){const d=await idb(); return new Promise(res=>{const r=d.transaction('f').objectStore('f').get(k); r.onsuccess=()=>res(r.result||null); r.onerror=()=>res(null)})}
async function idbDel(k){const d=await idb(); return new Promise(res=>{const t=d.transaction('f','readwrite'); t.objectStore('f').delete(k); t.oncomplete=res; t.onerror=res})}

/* ======================= concreto abaixo do fck: aviso e pendência ======================= */
// compara a versão anterior com a gravada: caminhão que acabou de ficar "reprovado" gera aviso
function avisarReprovados(antes,c){
  if(Store.kind!=='db'||!window.Nuvem) return;
  const novos=[]; for(const t of c.caminhoes||[]){ if(truckStatus(c,t).st!=='bad') continue; const t0=antes&&(antes.caminhoes||[]).find(x=>x.id===t.id); if(t0&&truckStatus(antes,t0).st==='bad') continue; novos.push(t) }
  if(!novos.length) return;
  const res=t=>AGES.map(a=>{ const s=ageState(c,t,a); return s&&s.r.length?a+' dias: '+s.r.map(v=>f1(v)).join(' / ')+' MPa':'' }).filter(Boolean).join('; ');
  const linhas=novos.map(t=>'C'+(t.ordem||'?')+(t.nf?' · NF '+t.nf:'')+' · fck '+(t.fck||'?')+' MPa · '+res(t));
  const titulo='Concreto abaixo do fck · '+(c.pav||'')+' · '+fmtD(c.data);
  Nuvem.cliente.rpc('aviso_concreto',{p_obra:Nuvem.obraId,p_titulo:titulo,p_corpo:linhas.join('\n')}).then(()=>{},()=>{});
  if(Nuvem.cargo!=='engenharia') { toast('Resultado abaixo do fck: a Engenharia foi avisada.',6000); return }
  openSheet('Concreto abaixo do fck',`<p style="margin-top:0">${novos.length>1?'Estes caminhões ficaram':'Este caminhão ficou'} com resultado abaixo do fck de projeto:</p>
    <ul style="margin:.2em 0 .8em;padding-left:1.2em;line-height:1.5">${linhas.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>
    <p class="muted">Quer abrir uma pendência para a Engenharia acompanhar (contraprova, extração, consulta ao projetista)? Ela entra em Pendências de obra com prioridade alta.</p>`,
    `<button class="btn ghost" id="crN">Agora não</button><button class="btn" id="crS">Abrir pendência</button>`);
  $('crN').onclick=closeSheet;
  $('crS').onclick=async()=>{ $('crS').disabled=true;
    const hoje=new Date(); const prazo=new Date(hoje.getFullYear(),hoje.getMonth(),hoje.getDate()+3);
    const row={id:(crypto.randomUUID?crypto.randomUUID():uid('p-')),obra:Nuvem.obraId,pavimento:c.pav||'—',local_tipo:'Outro',unidade:novos.map(t=>'C'+(t.ordem||'?')).join(', ')+' · '+fmtD(c.data),
      tipo:'Concreto abaixo do fck',disciplina:'Engenharia',prioridade:'alta',seguranca:false,
      descricao:(c.descricao?c.descricao+'. ':'')+linhas.join('; '),causador:c.fornecedor||null,prazo:iso(prazo),observacoes:'Aberta pelo Mapa de Concretagem.'};
    const {error}=await Nuvem.cliente.from('pendencias').insert(row);
    closeSheet(); toast(error?'Não foi possível abrir a pendência: '+error.message:'Pendência aberta em Pendências de obra.',6000) };
}

/* ======================= regras dos corpos de prova ======================= */
function ageState(c,t,a){
  const cp=t.cps&&t.cps[a]; if(!cp||!cp.on) return null;
  const r=(cp.r||[]).filter(x=>x!=null&&!isNaN(x));
  const due=addDays(t.data||c.data,+a);
  if(r.length){ const mx=Math.max(...r); return {a,due,r,mx,st:!(+t.fck>0)?'semfck':mx>=+t.fck?'ok':'bad'} }
  return {a,due,r,mx:null,st:today()>=due?'pend':'wait'};
}
function truckStatus(c,t){
  const ages=AGES.map(a=>ageState(c,t,a)).filter(Boolean);
  if(!ages.length) return {st:'none',label:'Sem CP',ages};
  const ctrl=ages.find(x=>x.a==='28')||ages[ages.length-1];
  const later=ages.filter(x=>+x.a>+ctrl.a);
  const pend=ages.some(x=>x.st==='pend');
  let st,label;
  if(ctrl.st==='ok'){st='ok';label='Aprovado'}
  else if(ctrl.st==='bad'){ const l=later.find(x=>x.st==='ok'); if(l){st='ok';label='Aprovado aos '+l.a+' d'} else if(later.some(x=>x.st==='wait'||x.st==='pend')){st='bad';label='Abaixo do fck aos '+ctrl.a+' d'} else {st='bad';label='Reprovado'} }
  else if(ctrl.st==='semfck'){st='pend';label='Falta o fck para avaliar'}
  else if(ctrl.st==='pend'){st='pend';label='Falta resultado'}
  else { st=pend?'pend':'wait'; label=pend?'Falta resultado':'Aguardando '+ctrl.a+' d' }
  if(pend&&st!=='pend') label+=' · falta resultado';
  return {st,label,ages,pend};
}
function pendings(){
  const out=[];
  for(const c of S.conc) for(const t of c.caminhoes||[]) for(const a of AGES){ const s=ageState(c,t,a); if(s&&s.st==='pend') out.push({c,t,a,due:s.due,late:daysBetween(s.due,today())}) }
  return out.sort((x,y)=>x.due<y.due?-1:1);
}

/* ======================= dados auxiliares ======================= */
const concById=id=>S.conc.find(c=>c.id===id);
const truckById=(c,id)=>(c.caminhoes||[]).find(t=>t.id===id);
const sortedConc=()=>S.conc.slice().sort((a,b)=>a.data<b.data?1:a.data>b.data?-1:(a.id<b.id?1:-1));
const visibleConc=()=>S.conc.filter(c=>!S.until||c.data<=S.until);
const palColor=o=>PAL[(((o||1)-1)%PAL.length+PAL.length)%PAL.length];
function truckColorRaw(c,t,ds){
  if(S.color==='res'){ const s=truckStatus(c,t).st; return css({ok:'--ok',bad:'--bad',pend:'--warn',wait:'--wait',none:'--muted'}[s]) }
  if(S.color==='date'){ const i=ds.indexOf(c.data); const n=Math.max(1,ds.length-1); const k=Math.max(0,i)/n;
    const a=[159,204,226], b=[7,55,92]; return 'rgb('+a.map((v,j)=>Math.round(v+(b[j]-v)*k)).join(',')+')' }
  return t.cor||palColor(t.ordem);
}
/* índice dos dados (recalculado só quando dados, cores, data-limite ou tema mudam) */
let DV=0, DI=null;
function bboxOf(pts){ let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const p of pts){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])} return [x0,y0,x1,y1] }
function dataIdx(){
  if(DI) return DI;
  const ds=[...new Set(S.conc.map(x=>x.data))].sort(); const colors=new Map(), items=new Map(), owner=new Map();
  const colorOf=(c,t)=>{ let k=colors.get(t.id); if(!k){ k=truckColorRaw(c,t,ds); colors.set(t.id,k) } return k };
  DI={ds,colors,items,owner,colorOf};
  const vis=visibleConc().slice().sort((a,b)=>a.data<b.data?-1:a.data>b.data?1:0);
  for(const c of vis) for(const t of (c.caminhoes||[]).slice().sort((a,b)=>a.ordem-b.ordem)){
    if(S.res) (t.areas||[]).forEach((a,ai)=>{ let l=items.get(a.pav); if(!l) items.set(a.pav,l=[]); const pts=a.pts.map(abs2m); const holes=(a.holes||[]).map(h=>h.map(abs2m)); const path=new Path2D(); for(const r of [pts,...holes]){ r.forEach((q,i)=>i?path.lineTo(q[0],q[1]):path.moveTo(q[0],q[1])); path.closePath() } l.push({c,t,ai,pts,holes,path,bb:bboxOf(pts),area:polyArea(pts)-holes.reduce((s,h)=>s+polyArea(h),0),color:colorOf(c,t)}) });
    for(const p of t.pilares||[]){ const e=pilEl(p); if(e){ const o=owner.get(e); if(!o||c.data>=o.c.data) owner.set(e,{c,t}) } } }
  return DI;
}
function invalidateData(){ DI=null; DV++ }
const truckColor=(c,t)=>dataIdx().colorOf(c,t);
const truckLabel=t=>'C'+(t.ordem||'?');

/* ======================= modelo ======================= */
const abs2m=p=>[p[0]-S.res.origin[0],p[1]-S.res.origin[1]];
const m2abs=p=>[+(p[0]+S.res.origin[0]).toFixed(3),+(p[1]+S.res.origin[1]).toFixed(3)];
function setupModel(res,name,isDemo){
  S.res=res; S.modelName=name; S.isDemo=isDemo;
  const sts=res.storeys.slice().sort((a,b)=>a.elev-b.elev);
  // nomes únicos
  const seen={}; S.storeys=sts.map(s=>{let n=String(s.name||'Pavimento').trim(); if(seen[n]){seen[n]++; n+=' ('+seen[n]+')'} else seen[n]=1; return {id:s.id,name:n,elev:s.elev,els:[],drawn:[],cols:[],bb:null}});
  S.stById=new Map(S.storeys.map(s=>[s.id,s])); S.stByName=new Map(S.storeys.map(s=>[s.name,s]));
  S.els=[];
  for(const e of res.elements){ if(!e.pos) continue; const st=S.stById.get(e.storey)||S.storeys[0]; if(!st) continue;
    e.st=st; e.per=PER_EL.has(e.type); e.label=e.name||e.tag||tname(e.type); st.els.push(e); (e.per?st.cols:st.drawn).push(e); S.els.push(e) }
  for(const st of S.storeys){ let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const e of st.els){x0=Math.min(x0,e.bb[0]);y0=Math.min(y0,e.bb[1]);x1=Math.max(x1,e.bb[3]);y1=Math.max(y1,e.bb[4])} st.bb=st.els.length?[x0-.5,y0-.5,x1+.5,y1+.5]:[-1,-1,1,1]; st.grid=null }
  S.storeys=S.storeys.filter(s=>s.els.length);
  S.byGid=new Map(S.els.map(e=>[e.gid,e])); S.perByName=new Map(); for(const e of S.els) if(e.per){ for(const n of [e.name,e.tag]){ const k=(e.st.name)+'|'+norm(n); if(n&&!S.perByName.has(k)) S.perByName.set(k,e); const g='*|'+norm(n); if(n&&!S.perByName.has(g)) S.perByName.set(g,e) } }
  $('empty').hidden=true; invalidateData(); build3D(); fillPavSelect();
  if(!S.pav||!S.stByName.get(S.pav)) S.pav=(S.storeys.find(s=>S.conc.some(c=>c.pav===s.name))||S.storeys[Math.floor(S.storeys.length/2)]||{}).name||null;
  $('selPav').value=S.pav||''; applyCut();
  resolvePillars(); invalidateVol();
}
// geometria 2D por elemento (faces de cima)
function geo2(e){
  if(e.g2) return e.g2;
  const p=e.pos; const tris=[]; let any=false;
  for(let pass=0;pass<2&&!any;pass++) for(let i=0;i<p.length;i+=9){
    const ax=p[i],ay=p[i+1],bx=p[i+3],by=p[i+4],cx=p[i+6],cy=p[i+7]; const nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(pass===0?nz>1e-7:Math.abs(nz)>1e-7){tris.push(ax,ay,bx,by,cx,cy); any=true} }
  const path=new Path2D(); for(let i=0;i<tris.length;i+=6){path.moveTo(tris[i],tris[i+1]); path.lineTo(tris[i+2],tris[i+3]); path.lineTo(tris[i+4],tris[i+5]); path.closePath()}
  // contorno: arestas que aparecem uma vez
  const cnt=new Map(); const k=(x,y)=>Math.round(x*500)+','+Math.round(y*500);
  for(let i=0;i<tris.length;i+=6){ const v=[[tris[i],tris[i+1]],[tris[i+2],tris[i+3]],[tris[i+4],tris[i+5]]];
    for(let j=0;j<3;j++){ const a=v[j],b=v[(j+1)%3]; const ka=k(a[0],a[1]),kb=k(b[0],b[1]); if(ka===kb) continue; const key=ka<kb?ka+'|'+kb:kb+'|'+ka; const o=cnt.get(key); if(o) o.n++; else cnt.set(key,{n:1,a,b}) } }
  const edge=new Path2D(); const segs=[]; for(const v of cnt.values()) if(v.n===1){edge.moveTo(v.a[0],v.a[1]); edge.lineTo(v.b[0],v.b[1]); segs.push(v.a[0],v.a[1],v.b[0],v.b[1])}
  // furos (aberturas do IFC): projeção em planta, descontada no desenho, no volume e na marcação
  let vtris=null, vpath=null, vbb=null, varea=0;
  if(e.voids&&e.voids.length){ vtris=[]; vpath=new Path2D(); vbb=[];
    for(const f of e.voids){ const vt=[]; for(let pass=0;pass<2&&!vt.length;pass++) for(let i=0;i<f.length;i+=9){ const ax=f[i],ay=f[i+1],bx=f[i+3],by=f[i+4],cx=f[i+6],cy=f[i+7]; const nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax); if(pass===0?nz>1e-7:Math.abs(nz)>1e-7){ vt.push(ax,ay,bx,by,cx,cy) } }
      if(!vt.length) continue; let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(let i=0;i<vt.length;i+=2){x0=Math.min(x0,vt[i]);x1=Math.max(x1,vt[i]);y0=Math.min(y0,vt[i+1]);y1=Math.max(y1,vt[i+1])}
      vtris.push(vt); vbb.push([x0,y0,x1,y1]); for(let i=0;i<vt.length;i+=6){ vpath.moveTo(vt[i],vt[i+1]); vpath.lineTo(vt[i+2],vt[i+3]); vpath.lineTo(vt[i+4],vt[i+5]); vpath.closePath(); varea+=Math.abs((vt[i+2]-vt[i])*(vt[i+5]-vt[i+1])-(vt[i+3]-vt[i+1])*(vt[i+4]-vt[i]))/2 }
      // contorno do furo (caixa) para o imã
      segs.push(x0,y0,x1,y0, x1,y0,x1,y1, x1,y1,x0,y1, x0,y1,x0,y0); edge.rect(x0,y0,x1-x0,y1-y0) }
    if(!vtris.length){vtris=null; vpath=null} }
  e.g2={tris,path,edge,segs,vtris,vbb,vpath,varea}; return e.g2;
}
function inTris(tris,x,y){ for(let i=0;i<tris.length;i+=6){ const ax=tris[i],ay=tris[i+1],bx=tris[i+2],by=tris[i+3],cx=tris[i+4],cy=tris[i+5];
  const d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy); if(Math.abs(d)<1e-12) continue; const l1=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/d, l2=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/d; if(l1>=-1e-6&&l2>=-1e-6&&l1+l2<=1+1e-6) return true } return false }
function inVoid(e,x,y){ const g=geo2(e); if(!g.vtris) return false; for(let i=0;i<g.vtris.length;i++){ const b=g.vbb[i]; if(x<b[0]||x>b[2]||y<b[1]||y>b[3]) continue; if(inTris(g.vtris[i],x,y)) return true } return false }
const inElem=(e,x,y)=>inTris(geo2(e).tris,x,y)&&!inVoid(e,x,y);
function zHits(e,x,y){ // intervalos verticais do elemento no ponto
  if(e.voids&&inVoid(e,x,y)) return null;
  const p=e.pos; let z0=Infinity,z1=-Infinity;
  for(let i=0;i<p.length;i+=9){ const ax=p[i],ay=p[i+1],bx=p[i+3],by=p[i+4],cx=p[i+6],cy=p[i+7];
    const d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy); if(Math.abs(d)<1e-10) continue;
    const l1=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/d, l2=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/d, l3=1-l1-l2;
    if(l1<-1e-7||l2<-1e-7||l3<-1e-7) continue; const z=l1*p[i+2]+l2*p[i+5]+l3*p[i+8]; if(z<z0) z0=z; if(z>z1) z1=z }
  return z1>z0?[z0,z1]:null;
}
function elVolume(e){ if(e.vol!=null) return e.vol; const p=e.pos; let v=0; for(let i=0;i<p.length;i+=9){ v+=p[i]*(p[i+4]*p[i+8]-p[i+5]*p[i+7])-p[i+1]*(p[i+3]*p[i+8]-p[i+5]*p[i+6])+p[i+2]*(p[i+3]*p[i+7]-p[i+4]*p[i+6]) } v=Math.abs(v/6); if(e.voids){ const g=geo2(e); v=Math.max(0,v-g.varea*(e.bb[5]-e.bb[2])) } e.vol=v; return e.vol }
function stGrid(st){ if(st.grid) return st.grid; const g=new Map(); for(const e of st.drawn){ for(let x=Math.floor(e.bb[0]);x<=Math.floor(e.bb[3]);x++) for(let y=Math.floor(e.bb[1]);y<=Math.floor(e.bb[4]);y++){const k=x+','+y; let l=g.get(k); if(!l) g.set(k,l=[]); l.push(e)} } st.grid=g; return g }
function inPoly(pts,x,y){ let c=false; for(let i=0,j=pts.length-1;i<pts.length;j=i++){ const a=pts[i],b=pts[j]; if(((a[1]>y)!==(b[1]>y))&&(x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])) c=!c } return c }
const areaOf=a=>polyArea(a.pts)-(a.holes||[]).reduce((s,h)=>s+polyArea(h),0);
function polyArea(pts){ let a=0; for(let i=0,j=pts.length-1;i<pts.length;j=i++) a+=(pts[j][0]+pts[i][0])*(pts[j][1]-pts[i][1]); return Math.abs(a/2) }
function polyVolume(st,pts,holes){ holes=holes||[]; // volume de concreto sob o polígono (união dos intervalos verticais)
  const g=stGrid(st); let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const p of pts){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])}
  x0=Math.max(x0,st.bb[0]); y0=Math.max(y0,st.bb[1]); x1=Math.min(x1,st.bb[2]); y1=Math.min(y1,st.bb[3]); if(!(x1>x0&&y1>y0)) return 0;
  const h=Math.max(.05,Math.sqrt((x1-x0)*(y1-y0)/60000)); let v=0;
  for(let y=y0+h/2;y<y1;y+=h) for(let x=x0+h/2;x<x1;x+=h){ const l=g.get(Math.floor(x)+','+Math.floor(y)); if(!l) continue; if(!inPoly(pts,x,y)||holes.some(h=>inPoly(h,x,y))) continue;
    const iv=[]; for(const e of l){ if(x<e.bb[0]||x>e.bb[3]||y<e.bb[1]||y>e.bb[4]) continue; const z=zHits(e,x,y); if(z) iv.push(z) }
    if(!iv.length) continue; iv.sort((a,b)=>a[0]-b[0]); let s=0,c0=iv[0][0],c1=iv[0][1]; for(let i=1;i<iv.length;i++){ if(iv[i][0]<=c1) c1=Math.max(c1,iv[i][1]); else {s+=c1-c0; c0=iv[i][0]; c1=iv[i][1]} } s+=c1-c0; v+=s*h*h }
  return v;
}
const volCache=new Map(); const invalidateVol=()=>volCache.clear();
const volKey=t=>t.id+'|'+JSON.stringify(t.areas||[]).length+'|'+(t.areas||[]).map(a=>a.pts.length).join(',')+'|'+(t.pilares||[]).map(p=>p.gid||p.nome).join(',');
const volPeek=t=>S.res?(volCache.has(volKey(t))?volCache.get(volKey(t)):undefined):null;
let volT=null; function scheduleVol(c,t){ clearTimeout(volT); volT=setTimeout(()=>{ truckVolume(c,t); renderDetail() },60) }
function truckVolume(c,t){
  if(!S.res) return null; const key=t.id+'|'+JSON.stringify(t.areas||[]).length+'|'+(t.areas||[]).map(a=>a.pts.length).join(',')+'|'+(t.pilares||[]).map(p=>p.gid||p.nome).join(',');
  if(volCache.has(key)) return volCache.get(key);
  let v=0,n=0; for(const a of t.areas||[]){ const st=S.stByName.get(a.pav); if(!st) continue; v+=polyVolume(st,a.pts.map(abs2m),(a.holes||[]).map(h=>h.map(abs2m))); n++ }
  for(const p of t.pilares||[]){ const e=pilEl(p); if(e){v+=elVolume(e); n++} }
  const r=n?v:null; volCache.set(key,r); return r;
}
function pilEl(p){ if(!S.res||!S.byGid) return null; if(p.gid){ const e=S.byGid.get(p.gid); if(e) return e } return S.perByName.get((p.pav||'')+'|'+norm(p.nome))||(S.stByName.get(p.pav)?null:S.perByName.get('*|'+norm(p.nome)))||null }
function resolvePillars(){ for(const c of S.conc) for(const t of c.caminhoes||[]) for(const p of t.pilares||[]){ const e=pilEl(p); p._ok=!!e } }
const colOwner=e=>dataIdx().owner.get(e)||null; // caminhão que concretou o elemento (por elemento)
function coverage(e){ // que caminhões cobrem a área do elemento
  const st=e.st; const g=geo2(e); const areas=[]; for(const c of visibleConc()) for(const t of c.caminhoes||[]) for(const a of t.areas||[]) if(a.pav===st.name) areas.push({c,t,pts:a.pts.map(abs2m),holes:(a.holes||[]).map(h=>h.map(abs2m))});
  if(!areas.length) return {tot:0,list:[]};
  const h=Math.max(.05,Math.min(.25,Math.sqrt((e.bb[3]-e.bb[0])*(e.bb[4]-e.bb[1])/4000))); const cnt=new Map(); let tot=0;
  for(let y=e.bb[1]+h/2;y<e.bb[4];y+=h) for(let x=e.bb[0]+h/2;x<e.bb[3];x+=h){ if(!inTris(g.tris,x,y)||inVoid(e,x,y)) continue; tot++;
    for(let i=areas.length-1;i>=0;i--){ if(inPoly(areas[i].pts,x,y)&&!areas[i].holes.some(h=>inPoly(h,x,y))){ const k=areas[i].t.id; const o=cnt.get(k); if(o) o.n++; else cnt.set(k,{c:areas[i].c,t:areas[i].t,n:1}); break } } }
  return {tot,list:[...cnt.values()].sort((a,b)=>b.n-a.n)};
}

/* ======================= 3D ======================= */
const views=$('views'), c3d=$('c3d'), cplan=$('cplan');
const renderer=new THREE.WebGLRenderer({canvas:c3d,antialias:true,preserveDrawingBuffer:false});
renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));
const scene=new THREE.Scene(); const cam=new THREE.PerspectiveCamera(38,1,.1,5000);
const ctl=new THREE.OrbitControls(cam,c3d); ctl.enableDamping=true; ctl.dampingFactor=.12; ctl.screenSpacePanning=true;
// navegação como no AutoCAD: roda = zoom no cursor, botão do meio = mover (Shift + meio = orbitar), esquerdo = orbitar
ctl.mouseButtons={LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.PAN};
scene.add(new THREE.HemisphereLight(0xffffff,0x5d6872,.88)); const dl=new THREE.DirectionalLight(0xffffff,.5); dl.position.set(-40,80,30); scene.add(dl);
const world=new THREE.Group(); world.rotation.x=-Math.PI/2; scene.add(world);
const hiGroup=new THREE.Group(); world.add(hiGroup);
cam.position.set(-40,40,60);
let need3D=true; const req3D=()=>{need3D=true};
ctl.addEventListener('change',req3D);
function resize(){ const r=views.getBoundingClientRect(); if(!r.width||!r.height) return; renderer.setSize(r.width,r.height,false); cam.aspect=r.width/r.height; cam.updateProjectionMatrix(); req3D(); sizePlan(); reqPlan() }
new ResizeObserver(resize).observe(views);
(function loop(){ requestAnimationFrame(loop); const moved=ctl.update(); if(S.view==='3d'&&(need3D||moved)){ need3D=false; renderer.setClearColor(new THREE.Color(css('--canvas-bg'))); renderer.render(scene,cam) } if(S.view==='plan'&&needPlan){ needPlan=false; drawPlan() } })();
const GREY={IFCSLAB:[.64,.66,.68],IFCBEAM:[.57,.6,.62],IFCCOLUMN:[.52,.55,.58],IFCFOOTING:[.5,.52,.54],IFCPILE:[.48,.5,.52]};
const matEl=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
function paintMat(st){
  const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  m.userData.u={uPaint:{value:st.tex},uMin:{value:new THREE.Vector2(st.bb[0],st.bb[1])},uMax:{value:new THREE.Vector2(st.bb[2],st.bb[3])}};
  m.onBeforeCompile=sh=>{ Object.assign(sh.uniforms,m.userData.u);
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vMXY;').replace('#include <begin_vertex>','#include <begin_vertex>\nvMXY=position.xy;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vMXY;\nuniform sampler2D uPaint;\nuniform vec2 uMin;\nuniform vec2 uMax;')
      .replace('#include <color_fragment>','#include <color_fragment>\n{ vec2 uv=(vMXY-uMin)/(uMax-uMin); if(uv.x>=0.0&&uv.x<=1.0&&uv.y>=0.0&&uv.y<=1.0){ vec4 tp=texture2D(uPaint,uv); diffuseColor.rgb=mix(diffuseColor.rgb,tp.rgb,tp.a); } }') };
  m.customProgramCacheKey=()=>'paint-v1'; return m;
}
function build3D(){
  for(const ch of [...world.children]) if(ch!==hiGroup){ world.remove(ch); ch.traverse&&ch.traverse(o=>{if(o.geometry) o.geometry.dispose()}) }
  for(const st of S.storeys){
    const grp=new THREE.Group(); st.group=grp; world.add(grp);
    // textura de pintura do pavimento
    const W=Math.max(16,Math.min(4096,Math.round((st.bb[2]-st.bb[0])*40))), H=Math.max(16,Math.min(4096,Math.round((st.bb[3]-st.bb[1])*40)));
    st.texCv=document.createElement('canvas'); st.texCv.width=W; st.texCv.height=H; st.tex=new THREE.CanvasTexture(st.texCv); st.tex.flipY=false; st.tex.minFilter=THREE.LinearFilter;
    st.meshes=[];
    for(const [list,mat] of [[st.drawn,paintMat(st)],[st.cols,matEl]]){
      if(!list.length) continue; let n=0; for(const e of list) n+=e.pos.length;
      const pos=new Float32Array(n), col=new Float32Array(n); let off=0;
      for(const e of list){ pos.set(e.pos,off); e.vs=off/3; e.vc=e.pos.length/3; off+=e.pos.length; const c=GREY[e.type]||[.6,.62,.64]; for(let v=e.vs;v<e.vs+e.vc;v++){col[v*3]=c[0];col[v*3+1]=c[1];col[v*3+2]=c[2]} }
      const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3)); g.computeVertexNormals(); g.computeBoundingSphere();
      const m=new THREE.Mesh(g,mat); m.userData={st,els:list,per:list===st.cols}; list.forEach(e=>e.mesh=m); grp.add(m); st.meshes.push(m);
      if(n<1.5e6){ const ed=new THREE.LineSegments(new THREE.EdgesGeometry(g,35),new THREE.LineBasicMaterial({color:0x51606c,transparent:true,opacity:.28})); grp.add(ed) }
    }
  }
  paintAll(); applyCut(); fit3D();
}
function paintStoreyTex(st){
  const cv=st.texCv, x=cv.getContext('2d'); x.setTransform(1,0,0,1,0,0); x.clearRect(0,0,cv.width,cv.height);
  const sx=cv.width/(st.bb[2]-st.bb[0]), sy=cv.height/(st.bb[3]-st.bb[1]);
  x.setTransform(sx,0,0,sy,-st.bb[0]*sx,-st.bb[1]*sy); // v=(y-ymin)/(ymax-ymin) sem inversão (flipY=false)
  const its=areaItems(st.name); if(!its.length&&!st.texDirty){ st.tex.needsUpdate=false; return } st.texDirty=its.length>0;
  x.globalAlpha=.95; for(const it of its){ x.fillStyle=it.color; x.fill(it.path,'evenodd') }
  x.globalAlpha=1; st.tex.needsUpdate=true;
}
const NOITEMS=[]; const areaItems=pav=>dataIdx().items.get(pav)||NOITEMS;
function paintCols(){
  for(const st of S.storeys) for(const m of st.meshes) if(m.userData.per){ const col=m.geometry.attributes.color.array;
    for(const e of m.userData.els){ const o=colOwner(e); let c=GREY[e.type]||[.7,.7,.7]; if(o){ const cc=new THREE.Color(truckColor(o.c,o.t)); c=[cc.r,cc.g,cc.b] } for(let v=e.vs;v<e.vs+e.vc;v++){col[v*3]=c[0];col[v*3+1]=c[1];col[v*3+2]=c[2]} }
    m.geometry.attributes.color.needsUpdate=true }
}
function paintAll(){ invalidateData(); if(!S.res) return; S.storeys.forEach(paintStoreyTex); paintCols(); req3D(); reqPlan() }
function applyCut(){ const st=S.stByName.get(S.pav); for(const s of S.storeys) if(s.group) s.group.visible=!(S.cut&&st)||s.elev<=st.elev+0.01; req3D() }
function fit3D(){ scene.updateMatrixWorld(true); const b=new THREE.Box3(); for(const s of S.storeys) if(s.group&&s.group.visible) b.expandByObject(s.group); if(b.isEmpty()) return;
  const c=b.getCenter(new THREE.Vector3()), sz=b.getSize(new THREE.Vector3()); const r=Math.max(sz.x,sz.y,sz.z)*.85+2;
  ctl.target.copy(c); cam.position.set(c.x-r*.95,c.y+r*.75,c.z+r*1.05); cam.near=Math.max(.05,r/2000); cam.far=r*30; cam.updateProjectionMatrix(); req3D() }
$('bFit').onclick=fit3D;
$('bCut').onclick=()=>{S.cut=!S.cut; $('bCut').setAttribute('aria-pressed',S.cut); applyCut()};
function highlight3D(){ hiGroup.clear(); const e=S.sel&&S.sel.k==='e'?S.sel.el:null; const list=e?[e]:[];
  if(S.sel&&S.sel.k==='t'){ const c=concById(S.sel.cid), t=c&&truckById(c,S.sel.tid); if(t) for(const p of t.pilares||[]){ const x=pilEl(p); if(x) list.push(x) } }
  for(const x of list){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(x.pos,3));
    const ed=new THREE.LineSegments(new THREE.EdgesGeometry(g,30),new THREE.LineBasicMaterial({color:new THREE.Color(css('--accent')),depthTest:false})); ed.renderOrder=6; hiGroup.add(ed);
    if(x===e){ const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:new THREE.Color(css('--accent')),transparent:true,opacity:.35,depthTest:false,side:THREE.DoubleSide})); m.renderOrder=5; hiGroup.add(m) } }
  req3D() }
// seleção no 3D
const ray=new THREE.Raycaster(); let downAt=null;
const visMeshes=()=>{ const m=[]; for(const s of S.storeys) if(s.group&&s.group.visible) m.push(...s.meshes); return m };
let zp=null;
views.addEventListener('wheel',ev=>{ if(ev.target!==c3d) return; ev.preventDefault(); ev.stopPropagation();
  const r=c3d.getBoundingClientRect(); const k=Math.exp(wheelDelta(ev)*(ev.ctrlKey?0.006:0.0013));
  const now=performance.now(); let P=null;
  if(zp&&now-zp.t<250&&Math.hypot(zp.x-ev.clientX,zp.y-ev.clientY)<4) P=zp.p;
  else { ray.setFromCamera(new THREE.Vector2(((ev.clientX-r.left)/r.width)*2-1,-((ev.clientY-r.top)/r.height)*2+1),cam); const h=ray.intersectObjects(visMeshes(),false)[0];
    if(h) P=h.point.clone(); else { const n=cam.getWorldDirection(new THREE.Vector3()); P=ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n,ctl.target),new THREE.Vector3()) } }
  if(!P) return; zp={t:now,x:ev.clientX,y:ev.clientY,p:P};
  if(k<1&&cam.position.distanceTo(P)<.4) return;
  cam.position.sub(P).multiplyScalar(k).add(P); ctl.target.sub(P).multiplyScalar(k).add(P); req3D() },{capture:true,passive:false});
c3d.addEventListener('mousedown',ev=>{ if(ev.button===1) ev.preventDefault() });
c3d.addEventListener('auxclick',ev=>{ if(ev.button===1&&ev.detail>=2) fit3D() });
c3d.addEventListener('pointerdown',ev=>{downAt=[ev.clientX,ev.clientY]});
c3d.addEventListener('pointerup',ev=>{ if(!downAt||ev.button!==0) {downAt=null; return} const d=Math.hypot(ev.clientX-downAt[0],ev.clientY-downAt[1]); downAt=null; if(d>6) return; pick3D(ev) });
function pick3D(ev){
  const r=c3d.getBoundingClientRect(); const m=new THREE.Vector2(((ev.clientX-r.left)/r.width)*2-1,-((ev.clientY-r.top)/r.height)*2+1);
  ray.setFromCamera(m,cam);
  const hit=ray.intersectObjects(visMeshes(),false)[0]; if(!hit){ if(!S.mode) select(null); return }
  const md=hit.object.userData; const vi=hit.faceIndex*3; const e=md.els.find(x=>vi>=x.vs&&vi<x.vs+x.vc); if(!e) return;
  if(S.mode&&S.mode.k==='pil'){ togglePil(e); return }
  if(S.pav!==e.st.name){ S.pav=e.st.name; $('selPav').value=S.pav; applyCut(); renderTower() }
  select({k:'e',el:e});
}

/* ======================= planta ======================= */
const P={s:20,tx:0,ty:0,dpr:1,W:0,H:0,lastMove:0}; let needPlan=true; const reqPlan=()=>{needPlan=true};
function sizePlan(){ const r=views.getBoundingClientRect(); P.dpr=Math.min(2,window.devicePixelRatio||1); P.W=r.width; P.H=r.height; cplan.width=Math.max(1,Math.round(r.width*P.dpr)); cplan.height=Math.max(1,Math.round(r.height*P.dpr)) }
function fitPlan(){ const st=S.stByName.get(S.pav); if(!st||!P.W) return; const w=st.bb[2]-st.bb[0], h=st.bb[3]-st.bb[1]; const padB=70;
  P.s=Math.min((P.W-24)/w,(P.H-padB-24)/h); P.fitS=P.s; P.tx=P.W/2-(st.bb[0]+w/2)*P.s; P.ty=(P.H-padB)/2+12+(st.bb[1]+h/2)*P.s; reqPlan() }
const toM=(px,py)=>[(px-P.tx)/P.s,-(py-P.ty)/P.s];
const toS=(x,y)=>[x*P.s+P.tx,-y*P.s+P.ty];
const paintCv=document.createElement('canvas'), maskCv=document.createElement('canvas'), baseCv=document.createElement('canvas');
// PAPEL: desenho para a prancha (null = tela). {bg:true} inclui o mapa em papel.
let PAPEL=null;
let baseKey='', baseView=null, settleT=null;
function stPaths(st){ if(st.pp) return st.pp; const slab=new Path2D(),beam=new Path2D(),mask=new Path2D(),edge=new Path2D();
  const voids=new Path2D(); let hasV=false;
  for(const e of st.drawn){ const g=geo2(e); (e.type==='IFCSLAB'?slab:beam).addPath(g.path); mask.addPath(g.path); edge.addPath(g.edge); if(g.vpath){ voids.addPath(g.vpath); hasV=true } }
  st.pp={slab,beam,mask,edge,voids:hasV?voids:null}; return st.pp }
const selKey=()=>S.sel?(S.sel.k==='t'?'t'+S.sel.tid:S.sel.k==='e'?'e'+S.sel.el.gid:'c'):'-';
function drawPlan(){
  const ctx=cplan.getContext('2d'); const st=S.stByName.get(S.pav); const D=P.dpr;
  const fixed=[S.pav,DV,selKey(),cplan.width,cplan.height,st?JSON.stringify(S.bgs[bgKey(st)]||0)+((bgImgs.get(bgKey(st))||{}).naturalWidth||0):''].join('|');
  const moving=performance.now()-P.lastMove<160;
  if(moving&&baseView&&baseView.fixed===fixed&&P.s/baseView.s<6&&P.s/baseView.s>1/6){
    // durante zoom/arraste: reaproveita a imagem pronta, só reposicionada (fluido em modelos grandes)
    const k=P.s/baseView.s; ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle=css('--plan-bg'); ctx.fillRect(0,0,cplan.width,cplan.height);
    ctx.setTransform(k,0,0,k,D*(P.tx-baseView.tx*k),D*(P.ty-baseView.ty*k)); ctx.drawImage(baseCv,0,0);
    clearTimeout(settleT); settleT=setTimeout(reqPlan,170);
  } else {
    const key=fixed+'|'+P.s+'|'+P.tx+'|'+P.ty;
    if(key!==baseKey){ renderBase(st); baseKey=key; baseView={s:P.s,tx:P.tx,ty:P.ty,fixed} }
    ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(baseCv,0,0);
  }
  drawOverlay(ctx);
}
function renderBase(st){
  if(baseCv.width!==cplan.width||baseCv.height!==cplan.height){baseCv.width=cplan.width; baseCv.height=cplan.height}
  const ctx=baseCv.getContext('2d');
  ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle=css('--plan-bg'); ctx.fillRect(0,0,baseCv.width,baseCv.height);
  if(!st) return;
  const D=P.dpr, M=[D*P.s,0,0,-D*P.s,D*P.tx,D*P.ty]; const pp=stPaths(st);
  // mapa em papel
  const bg=(PAPEL&&!PAPEL.bg)?null:S.bgs[bgKey(st)]; const bimg=bg&&bgImgs.get(bgKey(st));
  const hasBg=!!(bg&&bimg&&bimg.complete&&bimg.naturalWidth);
  if(hasBg){ ctx.save(); ctx.setTransform(...M); ctx.translate(bg.cx-S.res.origin[0],bg.cy-S.res.origin[1]); ctx.rotate(-(bg.rot||0)*Math.PI/180); const w=bg.w, h=w*bimg.naturalHeight/bimg.naturalWidth; ctx.scale(1,-1); ctx.globalAlpha=bg.op??.5; ctx.drawImage(bimg,-w/2,-h/2,w,h); ctx.restore() }
  // estrutura
  ctx.save(); ctx.setTransform(...M); ctx.globalAlpha=hasBg?.55:1;
  ctx.fillStyle=css('--slab'); ctx.fill(pp.slab); ctx.fillStyle=css('--beam'); ctx.fill(pp.beam); if(pp.voids){ ctx.globalAlpha=1; ctx.fillStyle=css('--plan-bg'); ctx.fill(pp.voids) }
  ctx.globalAlpha=1; ctx.restore();
  // pintura (recortada pela estrutura)
  const items=areaItems(st.name);
  if(items.length){
    if(paintCv.width!==baseCv.width||paintCv.height!==baseCv.height){paintCv.width=baseCv.width; paintCv.height=baseCv.height; maskCv.width=baseCv.width; maskCv.height=baseCv.height}
    const px=paintCv.getContext('2d'); px.setTransform(1,0,0,1,0,0); px.clearRect(0,0,paintCv.width,paintCv.height); px.setTransform(...M); px.globalAlpha=.88;
    for(const it of items){ px.fillStyle=it.color; px.fill(it.path,'evenodd') }
    px.globalAlpha=1;
    const mk=maskCv.getContext('2d'); mk.setTransform(1,0,0,1,0,0); mk.clearRect(0,0,maskCv.width,maskCv.height); mk.setTransform(...M); mk.fillStyle='#000'; mk.fill(pp.mask); if(pp.voids){ mk.globalCompositeOperation='destination-out'; mk.fill(pp.voids); mk.globalCompositeOperation='source-over' }
    px.setTransform(1,0,0,1,0,0); px.globalCompositeOperation='destination-in'; px.drawImage(maskCv,0,0); px.globalCompositeOperation='source-over';
    ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(paintCv,0,0);
  }
  ctx.save(); ctx.setTransform(...M);
  ctx.strokeStyle=css('--edge'); ctx.lineWidth=1/P.s; ctx.stroke(pp.edge);
  if(items.length){ ctx.setLineDash([4/P.s,3/P.s]); ctx.lineWidth=1.4/P.s; for(const it of items){ ctx.strokeStyle=it.color; ctx.stroke(it.path) } ctx.setLineDash([]) }
  // pilares (agrupados por cor: poucas chamadas de desenho)
  const cC=css('--col'); const byCol=new Map(); const free=new Path2D(), freeEdge=new Path2D(), ownEdge=new Path2D();
  for(const e of st.cols){ const o=colOwner(e); const g=geo2(e); if(o){ const c=truckColor(o.c,o.t); let q=byCol.get(c); if(!q) byCol.set(c,q=new Path2D()); q.addPath(g.path); ownEdge.addPath(g.edge) } else { free.addPath(g.path); freeEdge.addPath(g.edge) } }
  ctx.fillStyle=cC; ctx.fill(free); ctx.strokeStyle=css('--plan-bg'); ctx.lineWidth=.8/P.s; ctx.stroke(freeEdge);
  for(const [c,q] of byCol){ ctx.fillStyle=c; ctx.fill(q) } ctx.strokeStyle=cC; ctx.lineWidth=1.6/P.s; ctx.stroke(ownEdge);
  // seleção
  const selT=S.sel&&S.sel.k==='t'?S.sel.tid:null;
  if(selT){ ctx.strokeStyle=css('--ink'); ctx.lineWidth=3/P.s; for(const it of items) if(it.t.id===selT) ctx.stroke(it.path);
    const c=concById(S.sel.cid), t=c&&truckById(c,selT); if(t) for(const p of t.pilares||[]){ const e=pilEl(p); if(e&&e.st===st) ctx.stroke(geo2(e).edge) } }
  if(S.sel&&S.sel.k==='e'&&S.sel.el.st===st){ ctx.strokeStyle=css('--accent'); ctx.lineWidth=3/P.s; ctx.stroke(geo2(S.sel.el).edge) }
  ctx.restore();
  // rótulos
  ctx.setTransform(D,0,0,D,0,0); ctx.textAlign='center'; ctx.textBaseline='middle';
  const vx0=-P.tx/P.s, vx1=(P.W-P.tx)/P.s, vy1=P.ty/P.s, vy0=(P.ty-P.H)/P.s; const inView=b=>b[3]>=vx0&&b[0]<=vx1&&b[4]>=vy0&&b[1]<=vy1;
  if(P.s>14){ ctx.font='500 '+Math.min(12,P.s*.45)+'px "IBM Plex Mono",monospace'; ctx.fillStyle=css('--muted');
    for(const e of st.drawn) if(e.type==='IFCSLAB'&&(e.bb[3]-e.bb[0])*P.s>34&&inView(e.bb)){ const [sx,sy]=toS((e.bb[0]+e.bb[3])/2,(e.bb[1]+e.bb[4])/2); ctx.fillText(e.label,sx,sy+Math.min(16,P.s*.7)) } }
  if(P.s>18){ ctx.font='600 '+Math.min(11,P.s*.4)+'px "IBM Plex Mono",monospace'; ctx.fillStyle=css('--ink'); ctx.globalAlpha=.8; for(const e of st.cols){ if(!inView(e.bb)) continue; const [sx,sy]=toS((e.bb[0]+e.bb[3])/2,(e.bb[1]+e.bb[4])/2); ctx.fillText(e.label,sx,sy-Math.max(9,(e.bb[4]-e.bb[1])*P.s/2+7)) } ctx.globalAlpha=1 }
  // número do caminhão (como no mapa em papel)
  const many=S.color!=='truck'||new Set(items.map(i=>i.c.id)).size>1;
  const big=new Map(); for(const it of items){ const k=it.t.id; const o=big.get(k); if(!o||it.area>o.area) big.set(k,it) }
  for(const it of big.values()){ if(!it.lp) it.lp=labelPoint(it.pts,it.holes); const [sx,sy]=toS(it.lp[0],it.lp[1]); if(sx<-40||sy<-40||sx>P.W+40||sy>P.H+40) continue; const sz=Math.max(18,Math.min(30,P.s*1.1));
    ctx.fillStyle='#fff'; ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=1; roundRect(ctx,sx-sz*.55,sy-sz*.6,sz*1.1,sz*1.2,4); ctx.fill(); ctx.stroke();
    ctx.fillStyle=it.color; ctx.font='700 '+Math.round(sz*.82)+'px "Titillium Web",sans-serif'; ctx.fillText(String(it.t.ordem||'?'),sx,sy+1);
    if(many){ ctx.font='600 10px "IBM Plex Mono",monospace'; ctx.fillStyle=css('--ink'); ctx.fillText(fmtDs(it.c.data),sx,sy+sz*.6+9) } }
  // escala
  const len=niceLen(80/P.s); const lw=len*P.s; ctx.fillStyle=css('--muted'); ctx.strokeStyle=css('--muted'); ctx.lineWidth=1.5; const bx=P.W-lw-16, by=P.H-14;
  if(!PAPEL&&!(window.innerWidth<640)){ ctx.beginPath(); ctx.moveTo(bx,by-4); ctx.lineTo(bx,by); ctx.lineTo(bx+lw,by); ctx.lineTo(bx+lw,by-4); ctx.stroke(); ctx.font='500 11px "IBM Plex Mono",monospace'; ctx.fillText(len+' m',bx+lw/2,by-10) }
}
function drawOverlay(ctx){
  const D=P.dpr; ctx.setTransform(D,0,0,D,0,0);
  if(S.mode&&S.mode.k==='draw'&&S.mode.hover&&S.mode.snap&&!S.mode.pts.length){ const s=toS(S.mode.hover[0],S.mode.hover[1]); ctx.strokeStyle=css('--ink'); ctx.lineWidth=2; ctx.strokeRect(s[0]-6,s[1]-6,12,12) }
  if(S.mode&&S.mode.k==='draw'&&S.mode.pts.length){ const m=S.mode; const c=concById(m.cid); const t=c&&truckById(c,m.tid); const col=t?truckColor(c,t):css('--accent');
    ctx.strokeStyle=col; ctx.fillStyle=col; ctx.lineWidth=2.5; ctx.beginPath(); m.pts.forEach((p,i)=>{const s=toS(p[0],p[1]); i?ctx.lineTo(s[0],s[1]):ctx.moveTo(s[0],s[1])}); if(m.hover&&m.tool==='pts'){const s=toS(m.hover[0],m.hover[1]); ctx.lineTo(s[0],s[1])} ctx.stroke();
    ctx.globalAlpha=.25; ctx.fill(); ctx.globalAlpha=1;
    if(m.hover&&m.snap){ const s=toS(m.hover[0],m.hover[1]); ctx.strokeStyle=css('--ink'); ctx.lineWidth=2; ctx.strokeRect(s[0]-6,s[1]-6,12,12) }
    if(m.tool==='pts') m.pts.forEach((p,i)=>{const s=toS(p[0],p[1]); ctx.beginPath(); ctx.arc(s[0],s[1],i===0?7:4.5,0,Math.PI*2); ctx.fillStyle=i===0?'#fff':col; ctx.fill(); ctx.strokeStyle=col; ctx.lineWidth=2; ctx.stroke()}) }
}
function niceLen(v){ const p=Math.pow(10,Math.floor(Math.log10(v))); for(const k of [1,2,5,10]) if(k*p>=v) return k*p; return 10*p }
function roundRect(c,x,y,w,h,r){ c.beginPath(); c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r); c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath() }
function labelPoint(pts,holes){ holes=holes||[]; // ponto interno longe da borda (busca em grade)
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const p of pts){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])}
  let best=null; const n=14; for(let i=0;i<=n;i++) for(let j=0;j<=n;j++){ const x=x0+(x1-x0)*i/n, y=y0+(y1-y0)*j/n; if(!inPoly(pts,x,y)||holes.some(h=>inPoly(h,x,y))) continue; let d=1e9; for(let k=0,l=pts.length-1;k<pts.length;l=k++) d=Math.min(d,segDist(x,y,pts[l],pts[k])); if(!best||d>best[2]) best=[x,y,d] }
  return best||[(x0+x1)/2,(y0+y1)/2];
}
function segDist(x,y,a,b){ const dx=b[0]-a[0],dy=b[1]-a[1]; const l=dx*dx+dy*dy; let t=l?((x-a[0])*dx+(y-a[1])*dy)/l:0; t=Math.max(0,Math.min(1,t)); return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy) }
// interação na planta
const ptrs=new Map(); let gest=null, freeDrawing=false, tapStart=null, hoverEv=null, hoverRaf=0;
cplan.addEventListener('pointerdown',ev=>{ if(ev.button===1) ev.preventDefault(); cplan.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId,[ev.offsetX,ev.offsetY]);
  if(ev.pointerType==='mouse'&&(ev.button===1||ev.button===2)){ tapStart=null; startGesture(); return } // botão do meio/direito: mover a vista, mesmo desenhando
  if(ptrs.size===2){ tapStart=null; startGesture(); return }
  tapStart={x:ev.offsetX,y:ev.offsetY,t:Date.now(),btn:ev.button};
  if(S.mode&&S.mode.k==='bg'&&ev.button===0){ gest={bgMove:true,x:ev.offsetX,y:ev.offsetY}; return }
  startGesture();
});
function dropPtr(id){ ptrs.delete(id); if(!ptrs.size){ gest=null; tapStart=null } else startGesture() }
cplan.addEventListener('pointermove',ev=>{
  // botão solto fora do painel (o navegador não avisou): encerra o arraste em vez de seguir o mouse
  if(ev.pointerType==='mouse'&&ptrs.has(ev.pointerId)&&ev.buttons===0){ dropPtr(ev.pointerId) }
  if(ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId,[ev.offsetX,ev.offsetY]);
  if(gest&&gest.bgMove){ const st=S.stByName.get(S.pav); const bg=S.bgs[bgKey(st)]; if(bg){ bg.cx+=(ev.offsetX-gest.x)/P.s; bg.cy-=(ev.offsetY-gest.y)/P.s; gest.x=ev.offsetX; gest.y=ev.offsetY; reqPlan() } return }
  if(gest&&ptrs.size){ moveGesture(); return }
  if(ev.pointerType==='mouse'){ hoverEv=ev; if(!hoverRaf) hoverRaf=requestAnimationFrame(()=>{ hoverRaf=0; if(hoverEv) hoverTip(hoverEv) }) }
});
function endPtr(ev){
  if(!ptrs.has(ev.pointerId)) return;
  ptrs.delete(ev.pointerId);
  if(gest&&gest.bgMove){ gest=null; const st=S.stByName.get(S.pav); saveBgDebounced(bgKey(st)); return }
  if(ptrs.size>=1){ startGesture(); return }
  gest=null;
  if(tapStart&&ev.type==='pointerup'){ const d=Math.hypot(ev.offsetX-tapStart.x,ev.offsetY-tapStart.y); if(d<6&&Date.now()-tapStart.t<600&&tapStart.btn===0) planTap(ev.offsetX,ev.offsetY) }
  tapStart=null;
}
cplan.addEventListener('pointerup',endPtr); cplan.addEventListener('pointercancel',endPtr);
cplan.addEventListener('lostpointercapture',ev=>{ if(ptrs.has(ev.pointerId)) dropPtr(ev.pointerId) });
window.addEventListener('blur',()=>{ ptrs.clear(); gest=null; tapStart=null });
cplan.addEventListener('pointerleave',()=>{hoverEv=null; $('tip').hidden=true});
cplan.addEventListener('auxclick',ev=>{ if(ev.button===1&&ev.detail>=2) fitPlan() });
cplan.addEventListener('contextmenu',ev=>ev.preventDefault());
const wheelDelta=ev=>{ let d=ev.deltaY*(ev.deltaMode===1?33:ev.deltaMode===2?400:1); return Math.max(-120,Math.min(120,d)) };
cplan.addEventListener('wheel',ev=>{ ev.preventDefault(); const k=Math.exp(-wheelDelta(ev)*(ev.ctrlKey?0.006:0.0012));
  if(S.mode&&S.mode.k==='bg'&&ev.shiftKey){ const st=S.stByName.get(S.pav); const bg=S.bgs[bgKey(st)]; if(bg){ bg.w*=k; reqPlan(); saveBgDebounced(bgKey(st)); syncBgForm() } return }
  zoomAt(ev.offsetX,ev.offsetY,k) },{passive:false});
const sLim=()=>{ const f=P.fitS||20; return [Math.max(1,f*.35),Math.min(500,Math.max(f*30,60))] };
function zoomAt(x,y,k){ const m=toM(x,y); const [a,b]=sLim(); P.s=Math.max(a,Math.min(b,P.s*k)); P.tx=x-m[0]*P.s; P.ty=y+m[1]*P.s; P.lastMove=performance.now(); reqPlan() }
function startGesture(){ const v=[...ptrs.values()]; if(!v.length){gest=null;return} if(v.length===1) gest={lx:v[0][0],ly:v[0][1]}; else { const c=[(v[0][0]+v[1][0])/2,(v[0][1]+v[1][1])/2]; gest={pinch:true,c,d:Math.hypot(v[0][0]-v[1][0],v[0][1]-v[1][1]),s:P.s,tx:P.tx,ty:P.ty,m:toM(c[0],c[1])} } }
function moveGesture(){ const v=[...ptrs.values()];
  if(gest.pinch&&v.length>=2){ const c=[(v[0][0]+v[1][0])/2,(v[0][1]+v[1][1])/2]; const d=Math.hypot(v[0][0]-v[1][0],v[0][1]-v[1][1]); { const [a,b2]=sLim(); P.s=Math.max(a,Math.min(b2,gest.s*d/Math.max(1,gest.d))) } P.tx=c[0]-gest.m[0]*P.s; P.ty=c[1]+gest.m[1]*P.s; P.lastMove=performance.now(); reqPlan(); return }
  if(!gest.pinch&&v.length===1){ P.tx+=v[0][0]-gest.lx; P.ty+=v[0][1]-gest.ly; gest.lx=v[0][0]; gest.ly=v[0][1]; P.lastMove=performance.now(); reqPlan() } }
function simplify(pts,tol){ if(pts.length<4) return pts; const keep=new Uint8Array(pts.length); keep[0]=keep[pts.length-1]=1; const st=[[0,pts.length-1]];
  while(st.length){ const [a,b]=st.pop(); let md=0,mi=-1; for(let i=a+1;i<b;i++){ const d=segDist(pts[i][0],pts[i][1],pts[a],pts[b]); if(d>md){md=d;mi=i} } if(md>tol){keep[mi]=1; st.push([a,mi],[mi,b])} }
  return pts.filter((p,i)=>keep[i]).map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]) }
function hitPlan(x,y){ const st=S.stByName.get(S.pav); if(!st) return {}; const [mx,my]=toM(x,y);
  const tol=6/P.s; let col=null; for(const e of st.cols) if(mx>=e.bb[0]-tol&&mx<=e.bb[3]+tol&&my>=e.bb[1]-tol&&my<=e.bb[4]+tol){col=e;break}
  let area=null; const items=areaItems(st.name); for(let i=items.length-1;i>=0;i--){ const b=items[i].bb; if(mx<b[0]||mx>b[2]||my<b[1]||my>b[3]) continue; if(inPoly(items[i].pts,mx,my)&&!items[i].holes.some(h=>inPoly(h,mx,my))){area=items[i];break} }
  let el=null; const cand=st.drawn.filter(e=>mx>=e.bb[0]&&mx<=e.bb[3]&&my>=e.bb[1]&&my<=e.bb[4]).sort((a,b)=>(a.type==='IFCSLAB')-(b.type==='IFCSLAB')); for(const e of cand) if(inElem(e,mx,my)){el=e;break}
  return {col,area,el,mx,my} }
function hoverTip(ev){ if(S.mode&&S.mode.k==='draw'){ const [mx,my]=toM(ev.offsetX,ev.offsetY); const chk=drawPointCheck(mx,my); cplan.style.cursor=chk.ok?'crosshair':'not-allowed'; if(S.mode.tool==='pts'){ S.mode.hover=chk.ok?[chk.x,chk.y]:null; S.mode.snap=!!chk.snap; reqPlan() } const tip=$('tip'); if(chk.ok&&!chk.snap){tip.hidden=true} else if(chk.ok){ tip.textContent=chk.why||'encaixa'; tip.style.left=ev.offsetX+'px'; tip.style.top=ev.offsetY+'px'; tip.hidden=false } else { tip.textContent=chk.short; tip.style.left=ev.offsetX+'px'; tip.style.top=ev.offsetY+'px'; tip.hidden=false } return }
  cplan.style.cursor=''; const h=hitPlan(ev.offsetX,ev.offsetY); const tip=$('tip');
  let t=''; if(h.col) t=h.col.label+(S.mode&&S.mode.k==='pil'?' · toque para marcar':''); else if(h.area) t=truckLabel(h.area.t)+' · NF '+h.area.t.nf+(h.el?' · '+h.el.label:''); else if(h.el) t=h.el.label+' · '+tname(h.el.type);
  if(!t){tip.hidden=true; return} tip.textContent=t; tip.style.left=ev.offsetX+'px'; tip.style.top=ev.offsetY+'px'; tip.hidden=false }
function planTap(x,y){
  if(S.mode&&S.mode.k==='draw'){ const p=toM(x,y); const m=S.mode;
    if(m.pts.length>=3){ const f=toS(m.pts[0][0],m.pts[0][1]); if(Math.hypot(f[0]-x,f[1]-y)<14){ finishArea(m.pts.slice()); return } }
    const chk=drawPointCheck(p[0],p[1]); if(!chk.ok){ toast(chk.msg,2600); return }
    m.pts.push([+chk.x.toFixed(3),+chk.y.toFixed(3)]); renderDrawbar(); reqPlan(); return }
  const h=hitPlan(x,y);
  if(S.mode&&S.mode.k==='pil'){ if(h.col) togglePil(h.col); else toast('Toque em cima de um pilar.'); return }
  if(S.mode) return;
  if(h.col){ select({k:'e',el:h.col}); return }
  if(h.area&&!(h.el&&S.sel&&S.sel.k==='t'&&S.sel.tid===h.area.t.id)){ select({k:'t',cid:h.area.c.id,tid:h.area.t.id}); return }
  if(h.el){ select({k:'e',el:h.el}); return }
  select(null);
}
function setView(v){ S.view=v; $('v3d').setAttribute('aria-pressed',v==='3d'); $('vPlan').setAttribute('aria-pressed',v==='plan'); c3d.hidden=v!=='3d'; cplan.hidden=v!=='plan'; $('vb3d').hidden=v!=='3d'; $('vbPlan').hidden=v!=='plan'; $('tip').hidden=true; if(v==='plan'){ sizePlan(); if(!P.fitted||P.fitted!==S.pav){fitPlan(); P.fitted=S.pav} reqPlan() } else req3D(); renderLegend() }
$('v3d').onclick=()=>{ if(S.mode&&S.mode.k==='draw'){toast('Conclua ou cancele o desenho antes de trocar de vista.'); return} setView('3d') };
$('vPlan').onclick=()=>setView('plan');
$('bPFit').onclick=fitPlan;
$('demoChip').onclick=()=>$('bIfc').click();

/* ======================= modos: desenhar área / marcar pilares ======================= */
function startDraw(cid,tid){ const c=concById(cid); const t=c&&truckById(c,tid); if(!t) return; if(S.readOnly){roMsg();return}
  if(!S.stByName.get(c.pav)){ toast('O pavimento "'+c.pav+'" não existe no modelo carregado. Edite a concretagem e escolha um pavimento.'); return }
  S.pav=c.pav; $('selPav').value=S.pav; applyCut(); renderTower(); S.mode={k:'draw',cid,tid,tool:'pts',pts:[]};
  setView('plan'); fitPlan(); P.fitted=S.pav; select({k:'t',cid,tid},true); renderDrawbar() }
function startPil(cid,tid){ const c=concById(cid); const t=c&&truckById(c,tid); if(!t) return; if(S.readOnly){roMsg();return}
  const pav=S.stByName.get(c.pav)?c.pav:S.pav; S.pav=pav; $('selPav').value=pav; applyCut(); renderTower(); S.mode={k:'pil',cid,tid}; if(S.view==='plan'){fitPlan(); P.fitted=S.pav} select({k:'t',cid,tid},true); renderDrawbar() }
function endMode(){ S.mode=null; cplan.style.cursor=''; $('drawbar').hidden=true; $('legend').hidden=false; $('tip').hidden=true; reqPlan(); req3D(); renderLegend() }
function renderDrawbar(){ const b=$('drawbar'); const m=S.mode; if(!m||m.k==='bg'){b.hidden=true;return}
  const c=concById(m.cid), t=c&&truckById(c,m.tid); if(!t){endMode();return} const col=truckColor(c,t);
  if(m.k==='draw'){
    b.innerHTML=`<div class="who"><span class="sw" style="background:${col}"></span>Desenhando a área do ${esc(truckLabel(t))} · NF ${esc(t.nf||'—')} · ${esc(c.pav)}</div>
      <span class="muted" style="font-size:.8rem">Clique nos cantos da área, sempre sobre a estrutura · ${m.pts.length} ponto${m.pts.length===1?'':'s'}</span>
      <button class="ibtn" id="dUndo" ${m.pts.length?'':'disabled'}>Desfazer ponto</button><button class="btn sm" id="dClose" ${m.pts.length>=3?'':'disabled'}>Fechar área</button>
      <button class="btn sm ghost" id="dEnd">Concluir</button>`;
    if($('dUndo')) $('dUndo').onclick=()=>{m.pts.pop(); renderDrawbar(); reqPlan()};
    if($('dClose')) $('dClose').onclick=()=>finishArea(m.pts.slice());
  } else {
    const n=(t.pilares||[]).length;
    b.innerHTML=`<div class="who"><span class="sw" style="background:${col}"></span>Marcando pilares do ${esc(truckLabel(t))} · NF ${esc(t.nf||'—')}</div><span class="muted" style="font-size:.82rem">Toque nos pilares na planta ou no 3D · <b>${n}</b> marcado${n===1?'':'s'}</span><button class="btn sm" id="dEnd">Concluir</button>`;
  }
  $('dEnd').onclick=()=>endMode(); b.hidden=false; $('legend').hidden=true;
}
/* regras do desenho: pontos só sobre a estrutura; área nova não sobrepõe as já registradas */
function onStructure(st,x,y){ const g=stGrid(st).get(Math.floor(x)+','+Math.floor(y)); if(!g) return null; for(const e of g){ if(x<e.bb[0]||x>e.bb[3]||y<e.bb[1]||y>e.bb[4]) continue; if(inElem(e,x,y)) return e } return null }
function rawAreasOn(pav){ const out=[]; for(const c of S.conc) for(const t of c.caminhoes||[]) for(const a of t.areas||[]) if(a.pav===pav) out.push({c,t,pts:a.pts.map(abs2m),holes:(a.holes||[]).map(h=>h.map(abs2m))}); return out }
function snapPoint(pav,x,y){ const tolV=10/P.s, tolE=7/P.s; let best=null;
  for(const a of rawAreasOn(pav)) for(const r of [a.pts,...a.holes]) for(let i=0,j=r.length-1;i<r.length;j=i++){ const d=Math.hypot(r[i][0]-x,r[i][1]-y); if(d<tolV&&(!best||best.v===false||d<best.d)) best={x:r[i][0],y:r[i][1],d,v:true} }
  if(best) return best;
  for(const a of rawAreasOn(pav)) for(const r of [a.pts,...a.holes]) for(let i=0,j=r.length-1;i<r.length;j=i++){ const A=r[j],B=r[i]; const dx=B[0]-A[0],dy=B[1]-A[1]; const l=dx*dx+dy*dy; if(!l) continue; let t=((x-A[0])*dx+(y-A[1])*dy)/l; t=Math.max(0,Math.min(1,t)); const px=A[0]+t*dx,py=A[1]+t*dy; const d=Math.hypot(px-x,py-y); if(d<tolE&&(!best||d<best.d)) best={x:px,y:py,d,v:false} }
  return best }
function snapStructure(st,x,y){ const tolV=10/P.s, tolE=8/P.s; const g=stGrid(st); const seen=new Set(); let bv=null, be=null;
  for(let cx=Math.floor(x-tolV);cx<=Math.floor(x+tolV);cx++) for(let cy=Math.floor(y-tolV);cy<=Math.floor(y+tolV);cy++){ const l=g.get(cx+','+cy); if(!l) continue;
    for(const e of l){ if(seen.has(e)) continue; seen.add(e); if(x<e.bb[0]-tolV||x>e.bb[3]+tolV||y<e.bb[1]-tolV||y>e.bb[4]+tolV) continue; const s=geo2(e).segs;
      for(let i=0;i<s.length;i+=4){ const ax=s[i],ay=s[i+1],bx=s[i+2],by=s[i+3];
        for(const [vx,vy] of [[ax,ay],[bx,by]]){ const d=Math.hypot(vx-x,vy-y); if(d<tolV&&(!bv||d<bv.d)) bv={x:vx,y:vy,d} }
        const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy; if(!l2) continue; let t=((x-ax)*dx+(y-ay)*dy)/l2; t=Math.max(0,Math.min(1,t)); const px=ax+t*dx,py=ay+t*dy; const d=Math.hypot(px-x,py-y); if(d<tolE&&(!be||d<be.d)) be={x:px,y:py,d} } } }
  return bv?Object.assign(bv,{corner:true}):be }
function drawPointCheck(x,y){
  const st=S.stByName.get(S.pav); if(!st) return {ok:false,msg:'Escolha um pavimento.',short:'—'};
  const sn=snapPoint(st.name,x,y); if(sn) return {ok:true,x:sn.x,y:sn.y,snap:true,why:'encaixa na área vizinha'};
  let px=x, py=y, snap=false, why='';
  const ss=snapStructure(st,x,y); if(ss){ px=ss.x; py=ss.y; snap=true; why=ss.corner?'encaixa no canto':'encaixa na borda' }
  else if(!onStructure(st,x,y)) return {ok:false,msg:'Clique sobre a estrutura (laje, viga ou escada) do pavimento.',short:'fora da estrutura'};
  for(const a of rawAreasOn(st.name)) if(inPoly(a.pts,px,py)&&!a.holes.some(h=>inPoly(h,px,py))) return {ok:false,msg:'Esse ponto já está na área do '+truckLabel(a.t)+' de '+fmtDs(a.c.data)+'. A área registrada antes tem prioridade.',short:'já é área do '+truckLabel(a.t)};
  return {ok:true,x:px,y:py,snap,why};
}
const ringC=pts=>{ const r=pts.map(p=>[p[0],p[1]]); const f=r[0], l=r[r.length-1]; if(f[0]!==l[0]||f[1]!==l[1]) r.push([f[0],f[1]]); return r };
const unC=r=>{ const o=r.slice(); if(o.length>1&&o[0][0]===o[o.length-1][0]&&o[0][1]===o[o.length-1][1]) o.pop(); return o };
function stFootprint(st){
  if(st.fp!==undefined) return st.fp;
  try{ const per=[]; for(const e of st.drawn){ const t=geo2(e).tris; const tri=[]; for(let i=0;i<t.length;i+=6) tri.push([[[t[i],t[i+1]],[t[i+2],t[i+3]],[t[i+4],t[i+5]],[t[i],t[i+1]]]]); if(tri.length) per.push(tri.length>1?polygonClipping.union(...tri):tri[0]) }
    st.fp=per.length?polygonClipping.union(...per):null }catch(e){ console.warn('contorno do pavimento',e); st.fp=null }
  return st.fp;
}
function elOutline(e){ const t=geo2(e).tris; const tri=[]; for(let i=0;i<t.length;i+=6) tri.push([[[t[i],t[i+1]],[t[i+2],t[i+3]],[t[i+4],t[i+5]],[t[i],t[i+1]]]]);
  if(!tri.length) return []; let u; try{ u=window.polygonClipping?(tri.length>1?polygonClipping.union(...tri):tri[0]):null }catch(err){ u=null }
  if(!u){ const b=e.bb; return [{pts:[[b[0],b[1]],[b[3],b[1]],[b[3],b[4]],[b[0],b[4]]],holes:[]}] }
  return u.map(poly=>({pts:unC(poly[0]),holes:poly.slice(1).map(unC)})) }
function clipNewArea(st,ptsM,pav,holesM){
  const subj=[ringC(ptsM),...(holesM||[]).map(ringC)]; let res=[subj];
  if(window.polygonClipping&&st){
    try{ const others=rawAreasOn(pav).map(a=>[ringC(a.pts),...a.holes.map(ringC)]); if(others.length&&res.length) res=polygonClipping.difference(res,...others);
    }catch(e){ console.warn('recorte',e); res=[subj] } }
  const parts=[]; for(const poly of res){ const pts=unC(poly[0]); const holes=poly.slice(1).map(unC); const ar=polyArea(pts)-holes.reduce((s,h)=>s+polyArea(h),0); if(pts.length>=3&&ar>0.1) parts.push({pts:pts.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]),holes:holes.map(h=>h.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)])),ar}) }
  const total=parts.reduce((s,q)=>s+q.ar,0); parts.cut=Math.abs(total-(polyArea(ptsM)-(holesM||[]).reduce((s,h)=>s+polyArea(h),0)))>0.05; return parts;
}
async function finishArea(ptsM){
  const m=S.mode; if(!m) return; const c=concById(m.cid); const t=c&&truckById(c,m.tid); if(!t) return;
  const st=S.stByName.get(c.pav); const parts=clipNewArea(st,ptsM,c.pav);
  const feito=m.pts; m.pts=[]; m.hover=null; renderDrawbar(); reqPlan();
  if(!parts.length){ toast('A área ficou vazia: ela cai toda sobre áreas já registradas.',4500); return }
  const nc=clone(c); const nt=truckById(nc,t.id); nt.areas=nt.areas||[];
  for(const q of parts) nt.areas.push(Object.assign({pav:c.pav,pts:q.pts.map(m2abs)},q.holes.length?{holes:q.holes.map(h=>h.map(m2abs))}:{}));
  toast(parts.cut?'Salvando… a parte que ficava sobre uma área já registrada foi recortada.':'Salvando a área…',2500);
  const ok=await Store.saveConc(nc);
  if(!ok){ if(ok===false&&S.mode===m){ if(!m.pts.length) m.pts=feito.length?feito:ptsM; renderDrawbar(); reqPlan(); toast('A área não foi salva e continua na tela. Quando a internet voltar, feche a área de novo.',7000) } return }
  invalidateVol(); afterDataChange(true); renderDrawbar();
  setTimeout(()=>{ const c2=concById(nc.id), t2=c2&&truckById(c2,nt.id); if(!t2) return; const v=truckVolume(c2,t2); toast('Área salva. Volume estimado do '+truckLabel(t2)+': '+f2(v)+' m³'+(t2.vol?' (NF: '+f1(t2.vol)+' m³)':'')+'.'); renderDetail() },30);
}
async function togglePil(e){ const m=S.mode; const c=concById(m.cid); const t=c&&truckById(c,m.tid); if(!t) return; if(!e.per){ toast(e.label+' é '+tname(e.type).toLowerCase()+': desenhe a área na planta.'); return }
  const nc=clone(c); const nt=truckById(nc,t.id); nt.pilares=nt.pilares||[];
  const i=nt.pilares.findIndex(p=>pilEl(p)===e);
  if(i>=0) nt.pilares.splice(i,1); else nt.pilares.push({nome:e.label,pav:e.st.name,gid:e.gid});
  if(!await Store.saveConc(nc)) return; invalidateVol(); afterDataChange(true); renderDrawbar(); toast((i>=0?'Desmarcado: ':'Marcado: ')+e.label,1600) }

/* ======================= seleção e ficha ======================= */
function select(s,keepMode){ S.sel=s; if(!keepMode&&S.mode&&S.mode.k!=='bg'&&s&&s.k==='t'&&(s.tid!==S.mode.tid)) endMode(); renderDetail(); renderList(); highlight3D(); reqPlan() }
function cpBoxes(c,t){
  return '<div class="cpg">'+AGES.map(a=>{ const s=ageState(c,t,a); if(!s) return '';
    const v=s.r.length?s.r.map(f1).join(' · '):'—'; const lab={ok:'Atingiu o fck',bad:'Abaixo do fck',pend:'Venceu em '+fmtDs(s.due),wait:'Rompe em '+fmtDs(s.due),semfck:'Sem fck: não dá para avaliar'}[s.st];
    return `<div class="cpb ${s.st==='semfck'?'pend':s.st}"><span class="ag">${a} dias</span><span class="v">${v}</span><span class="s" style="color:var(--${s.st==='ok'?'ok':s.st==='bad'?'bad':s.st==='pend'||s.st==='semfck'?'warn':'muted'})">${lab}</span></div>` }).join('')+'</div>' }
function renderDetail(){
  const d=$('detail'); const s=S.sel; if(!s){ d.hidden=true; d.innerHTML=''; return } d.hidden=false;
  if(s.k==='t'){ const c=concById(s.cid), t=c&&truckById(c,s.tid); if(!t){S.sel=null; d.hidden=true; return}
    const st=truckStatus(c,t); const vp=volPeek(t); if(vp===undefined) scheduleVol(c,t); const v=vp===undefined?null:vp; const col=truckColor(c,t);
    const diff=v!=null&&t.vol?((v-t.vol)/t.vol*100):null;
    const pils=(t.pilares||[]).map(p=>p.nome+(p._ok===false?'?':'')).join(', ');
    d.innerHTML=`<h2><span>Caminhão</span><button class="btn sm ghost" id="dX" aria-label="Fechar ficha">Fechar</button></h2>
      <div class="fhead"><span class="num" style="background:${col}">${t.ordem||'?'}</span><div><h3>${esc(truckLabel(t))} · NF <span class="mono">${esc(t.nf||'—')}</span></h3><small>${fmtD(c.data)} · ${esc(c.pav||'sem pavimento')} · ${esc(c.descricao||'')}</small></div></div>
      <span class="pill ${st.st}">${esc(st.label)}</span>
      ${cpBoxes(c,t)}
      <div class="volrow"><div><b>${f1(t.vol)} m³</b><span>Volume da nota</span></div><div><b>${vp===undefined?'…':v==null?'—':f2(v)+' m³'}</b><span>${vp===undefined?'Calculando…':v==null?'Desenhe a área para estimar':'Estimado pelo modelo'+(diff!=null?' ('+(diff>0?'+':'')+f1(diff)+'%)':'')}</span></div></div>
      <dl class="kv"><dt>fck de projeto</dt><dd>${t.fck?esc(t.fck)+' MPa':'—'}</dd><dt>Traço</dt><dd>${esc(t.traco||'—')}</dd><dt>Slump</dt><dd>${t.slump!=null&&t.slump!==''?esc(t.slump)+' cm':'—'}</dd>
      <dt>Horários</dt><dd>${t.hChegada||t.hInicio||t.hFim?`chegada ${esc(t.hChegada||'—')} · descarga ${esc(t.hInicio||'—')}–${esc(t.hFim||'—')}`:'—'}</dd>
      <dt>Áreas</dt><dd>${(t.areas||[]).length?(t.areas.length+' desenhada'+(t.areas.length>1?'s':'')+' · '+f1(t.areas.reduce((s,a)=>s+areaOf(a),0))+' m²'):'<span class="pill nodraw">sem desenho</span>'}</dd>
      <dt>Pilares</dt><dd>${pils?esc(pils):'—'}</dd>${t.pecas?`<dt>Peças (planilha)</dt><dd>${esc(t.pecas)}</dd>`:''}${t.obs?`<dt>Observações</dt><dd>${esc(t.obs)}</dd>`:''}</dl>
      <p class="muted" style="margin:.6em 0 0;font-size:.78rem">Na planta, toque de novo na área para ver a laje ou viga e todos os caminhões que a concretaram. Áreas novas não podem sobrepor as já registradas.</p>
      ${(t.pilares||[]).some(p=>p._ok===false)?'<p class="muted" style="margin:.5em 0 0">? = pilar não encontrado no modelo carregado.</p>':''}
      ${S.readOnly?'':`<div class="acts"><button class="btn sm" id="dEd">Editar dados</button><button class="btn sm ghost" id="dDraw">Desenhar área</button><button class="btn sm ghost" id="dPil">Marcar pilares</button>${(t.areas||[]).length?'<button class="btn sm danger" id="dDelA">Apagar áreas</button>':''}</div>`}`;
    if($('dEd')){ $('dEd').onclick=()=>truckForm(c.id,t.id); $('dDraw').onclick=()=>startDraw(c.id,t.id); $('dPil').onclick=()=>startPil(c.id,t.id) }
    if($('dDelA')) $('dDelA').onclick=()=>confirmSheet('Apagar as áreas do '+truckLabel(t)+'?','As '+t.areas.length+' área(s) desenhada(s) deste caminhão saem do mapa. Os dados do caminhão continuam.','Apagar áreas',async()=>{ const nc=clone(c); truckById(nc,t.id).areas=[]; await Store.saveConc(nc); invalidateVol(); afterDataChange(true) });
  } else if(s.k==='e'){ const e=s.el; const own=e.per?colOwner(e):null; const cov=e.per?null:coverage(e);
    let tc='';
    if(own) tc=covBtn(own.c,own.t,'elemento inteiro');
    if(cov&&cov.list.length) tc=cov.list.map(x=>covBtn(x.c,x.t,Math.round(x.n/cov.tot*100)+'% da área')).join('');
    const rest=cov&&cov.tot?Math.round((cov.tot-cov.list.reduce((s,x)=>s+x.n,0))/cov.tot*100):0;
    d.innerHTML=`<h2><span>${esc(tname(e.type))}</span><button class="btn sm ghost" id="dX">Fechar</button></h2>
      <div class="fhead"><div><h3>${esc(e.label)}</h3><small>${esc(e.st.name)}${e.objType?' · '+esc(e.objType):''}</small></div></div>
      <dl class="kv"><dt>Volume (modelo)</dt><dd>${f2(elVolume(e))} m³</dd><dt>Dimensões</dt><dd class="mono">${f2(e.bb[3]-e.bb[0])} × ${f2(e.bb[4]-e.bb[1])} × ${f2(e.bb[5]-e.bb[2])} m</dd>${e.tag&&e.tag!==e.label?`<dt>Marca</dt><dd>${esc(e.tag)}</dd>`:''}<dt>GlobalId</dt><dd class="mono" style="font-size:.74rem">${esc(e.gid)}</dd></dl>
      <div style="margin-top:10px"><span class="lbl">Concretado por</span><div class="cov">${tc||'<span class="muted">Nenhum caminhão registrado neste elemento'+(S.until?' até a data escolhida':'')+'.</span>'}</div>${rest>0&&cov.list.length?`<p class="muted" style="margin:.4em 0 0">${rest}% da área ainda sem caminhão desenhado.</p>`:''}</div>
      <details style="margin-top:10px" id="dProps"><summary>Propriedades do IFC</summary><div class="props" id="propsBox"></div></details>`;
    $('dProps').addEventListener('toggle',()=>{ if(!$('dProps').open) return; let pr=[]; try{pr=S.res.props(e.eid)}catch(x){} $('propsBox').innerHTML=pr.length?'<table>'+pr.map(p=>`<tr><td>${esc(p.k)}</td><td>${esc(p.v)}</td></tr>`).join('')+'</table>':'<span class="muted">Sem propriedades no arquivo.</span>' });
    d.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const [cid,tid]=b.dataset.go.split('|'); select({k:'t',cid,tid})});
  }
  $('dX').onclick=()=>{ if(S.mode) endMode(); select(null) };
  if(window.MAPA_FICHA) MAPA_FICHA(d,s);
  if(window.innerWidth<1000&&s) setTimeout(()=>{ try{ d.scrollIntoView({block:'nearest',behavior:'smooth'}) }catch(e){} },30);
}
function covBtn(c,t,txt){ const st=truckStatus(c,t); return `<button data-go="${esc(c.id)}|${esc(t.id)}"><span class="num" style="background:${truckColor(c,t)}">${t.ordem||'?'}</span><span>${fmtDs(c.data)} · NF <span class="mono">${esc(t.nf||'—')}</span><br><small class="muted">${esc(txt)}</small></span><span class="pill ${st.st}">${esc(st.label)}</span></button>` }

/* ======================= listas ======================= */
function renderList(){
  const L=$('clist'); const cs=sortedConc();
  const ex=(!S.res||S.isDemo)&&Store.kind!=='db';
  if(!cs.length){ L.innerHTML=`<div class="empty-s"><span class="muted">Nenhuma concretagem registrada ainda. Cadastre a primeira${ex?' ou carregue o exemplo com dados da planilha de rastreio (20 concretagens, do 2º pavimento ao forro, com as áreas digitalizadas dos mapas)':''}.</span><div class="acts"><button class="btn sm" id="eNew">+ Nova concretagem</button>${ex?'<button class="btn sm ghost" id="eDemo">Carregar exemplo</button>':''}</div></div>`;
    $('eNew').onclick=()=>concForm(null); if($('eDemo')) $('eDemo').onclick=loadExample; return }
  const selC=S.sel&&(S.sel.k==='t'||S.sel.k==='c')?S.sel.cid:null;
  L.innerHTML=cs.map(c=>{ const ts=(c.caminhoes||[]).slice().sort((a,b)=>a.ordem-b.ordem); const vol=ts.reduce((s,t)=>s+(+t.vol||0),0);
    const open=c.id===selC||S.open.has(c.id); const hid=S.until&&c.data>S.until;
    return `<div class="conc${c.teste?' teste':''}" style="${hid?'opacity:.5':''}"><header data-c="${esc(c.id)}" role="button" tabindex="0" aria-expanded="${open}"><span class="d">${fmtD(c.data)} · ${esc(c.pav||'—')}</span><span class="n">${ts.length} cam. · ${f1(vol)} m³</span><span class="p">${esc(c.descricao||'')}</span></header>
      ${open?ts.map(t=>{const st=truckStatus(c,t); const nd=!(t.areas||[]).length&&!(t.pilares||[]).length; return `<button class="tk" data-t="${esc(c.id)}|${esc(t.id)}" aria-current="${S.sel&&S.sel.tid===t.id}"><span class="num" style="background:${truckColor(c,t)}">${t.ordem||'?'}</span><span class="m">NF <b>${esc(t.nf||'—')}</b> · ${f1(t.vol)} m³<small>${(t.areas||[]).length?(t.areas.length+' área'+(t.areas.length>1?'s':'')):''}${(t.areas||[]).length&&(t.pilares||[]).length?' · ':''}${(t.pilares||[]).length?(t.pilares.length+' pilar'+(t.pilares.length>1?'es':'')):''}${nd?'<span class="pill nodraw">sem desenho</span>':''}</small></span><span class="pill ${st.st}">${esc(st.label)}</span></button>`}).join('')+
      `<div class="cfoot"><button class="btn sm" data-add="${esc(c.id)}">+ Caminhão</button><button class="btn sm ghost" data-ed="${esc(c.id)}">Editar concretagem</button><button class="btn sm ghost" data-go="${esc(c.id)}">Ver na planta</button></div>`:''}</div>` }).join('');
  L.querySelectorAll('header[data-c]').forEach(h=>{ const f=()=>{ const id=h.dataset.c; const was=S.open.has(id)||selC===id; if(was){S.open.delete(id); if(selC===id){S.sel=null; renderDetail(); highlight3D(); reqPlan()}} else S.open.add(id); renderList() }; h.onclick=f; h.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();f()}} });
  L.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{ const [cid,tid]=b.dataset.t.split('|'); const c=concById(cid); S.open.add(cid); if(c.pav&&S.stByName.get(c.pav)&&S.pav!==c.pav){S.pav=c.pav; $('selPav').value=S.pav; applyCut(); renderTower(); if(S.view==='plan'){fitPlan(); P.fitted=S.pav}} select({k:'t',cid,tid}) });
  L.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>truckForm(b.dataset.add,null));
  L.querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>concForm(b.dataset.ed));
  L.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{ const c=concById(b.dataset.go); if(c.pav&&S.stByName.get(c.pav)){ S.pav=c.pav; $('selPav').value=S.pav; applyCut(); renderTower() } setView('plan'); fitPlan(); P.fitted=S.pav });
}
function renderPend(){
  const p=pendings(); $('hPend').hidden=!p.length; $('hPendN').textContent=p.length; $('pendCard').hidden=!p.length; $('pendN').textContent=p.length;
  $('pendList').innerHTML=p.slice(0,30).map(x=>`<div class="pi"><span class="a">${x.a} d</span><span class="t">${esc(truckLabel(x.t))} · NF <span class="mono">${esc(x.t.nf||'—')}</span> · ${fmtDs(x.c.data)}<small>${esc(x.c.pav||'')} · rompimento venceu em ${fmtDs(x.due)}${x.late>0?' (há '+x.late+' dia'+(x.late>1?'s':'')+')':' (hoje)'}</small></span><button class="btn sm" data-r="${esc(x.c.id)}|${esc(x.t.id)}">Lançar</button></div>`).join('')+(p.length>30?`<p class="muted">+ ${p.length-30} outros</p>`:'');
  $('pendList').querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{const [cid,tid]=b.dataset.r.split('|'); truckForm(cid,tid,true)});
}
$('hPend').onclick=()=>{ $('pendCard').scrollIntoView({behavior:'smooth',block:'start'}) };
// no celular a lista fica embaixo do modelo: atalho para ela
document.querySelectorAll('[data-lista]').forEach(b=>b.onclick=()=>$('concCard').scrollIntoView({behavior:'smooth',block:'start'}));
function fillPavSelect(){ $('selPav').innerHTML=S.storeys.slice().reverse().map(s=>`<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('') }
$('selPav').onchange=()=>{ if(S.mode&&S.mode.k==='draw'){ toast('Conclua o desenho antes de trocar de pavimento.'); $('selPav').value=S.pav; return } S.pav=$('selPav').value; applyCut(); renderTower(); if(S.view==='plan'){fitPlan(); P.fitted=S.pav} reqPlan() };
function renderTower(){
  renderRevs();
  const T=$('tower'); if(!S.storeys.length){ T.innerHTML='<span class="muted">Carregue um modelo IFC.</span>'; return }
  T.innerHTML=S.storeys.slice().reverse().map(st=>{ const items=areaItems(st.name); const cols=st.cols.filter(e=>colOwner(e)).length;
    const tot=st.drawn.filter(e=>e.type==='IFCSLAB').reduce((s,e)=>s+Math.abs((e.bb[3]-e.bb[0])*(e.bb[4]-e.bb[1])),0)||1;
    const segs=items.map(it=>`<i style="width:${Math.min(100,it.area/tot*100).toFixed(1)}%;background:${it.color}"></i>`).join('');
    const n=new Set(items.map(i=>i.t.id)).size;
    return `<button class="tr" data-s="${esc(st.name)}" aria-current="${st.name===S.pav}"><span>${esc(st.name)}</span><span class="b">${segs}</span><span class="c">${n||cols?(n+(cols?'+'+cols+'P':'')):'·'}</span></button>` }).join('');
  T.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{ if(S.mode&&S.mode.k==='draw') return; S.pav=b.dataset.s; $('selPav').value=S.pav; applyCut(); renderTower(); if(S.view==='plan'){fitPlan(); P.fitted=S.pav} reqPlan() });
}
function renderLegend(){
  const L=$('legend'); let h='';
  if(S.color==='truck'){ const os=[...new Set(visibleConc().flatMap(c=>(c.caminhoes||[]).map(t=>t.ordem||1)))].sort((a,b)=>a-b); const show=(os.length?os:[1,2,3,4,5]).slice(0,20);
    h='<b class="lbl">Caminhão</b>'+show.map(o=>`<span><i style="background:${palColor(o)}"></i>${o}</span>`).join('')+'<span class="muted">· cinza = sem registro</span>' }
  else if(S.color==='date'){ const ds=[...new Set(visibleConc().map(c=>c.data))].sort(); h='<b class="lbl">Data</b><span><i style="background:rgb(159,204,226)"></i>'+(ds[0]?fmtDs(ds[0]):'mais antiga')+'</span><span><i style="background:rgb(7,55,92)"></i>'+(ds.length?fmtDs(ds[ds.length-1]):'mais recente')+'</span>' }
  else h='<b class="lbl">Resultado</b>'+[['ok','Aprovado'],['bad','Reprovado'],['warn','Falta resultado'],['wait','Aguardando idade']].map(([k,t])=>`<span><i style="background:var(--${k})"></i>${t}</span>`).join('');
  if(window.matchMedia('(pointer:fine)').matches) h+='<span class="muted" style="width:100%">Roda: zoom no cursor · botão do meio: mover'+(S.view==='3d'?' (Shift + meio: girar)':'')+' · duplo clique no meio: enquadrar</span>';
  L.innerHTML=h; $('demoChip').hidden=!(S.res&&S.isDemo);
}
document.querySelectorAll('[data-c]').forEach(b=>{ if(b.tagName!=='BUTTON'||!b.closest('.sbar')) return; b.onclick=()=>{ S.color=b.dataset.c; document.querySelectorAll('.sbar [data-c]').forEach(x=>x.setAttribute('aria-pressed',x===b)); paintAll(); renderList(); renderTower(); renderLegend(); renderDetail() } });
// linha do tempo
function setupTimeline(){ const ds=[...new Set(S.conc.map(c=>c.data))].sort(); const r=$('tl'); r.max=String(ds.length); if(!S.until||!ds.includes(S.until)) { r.value=String(ds.length); S.until=null } else r.value=String(ds.indexOf(S.until)); r._ds=ds; $('tlOut').textContent=S.until?fmtDs(S.until):'hoje' }
$('tl').oninput=()=>{ const r=$('tl'); const i=+r.value; S.until=i>=r._ds.length?null:r._ds[i]; $('tlOut').textContent=S.until?fmtDs(S.until):'hoje'; paintAll(); renderTower(); renderList(); renderLegend() };

function afterDataChange(local){ resolvePillars(); setupTimeline(); paintAll(); renderList(); renderPend(); renderTower(); renderDetail(); renderLegend(); if(S.mode) renderDrawbar(); highlight3D() }

/* ======================= formulários ======================= */
function openSheet(title,body,foot){ $('ovlT').textContent=title; $('ovlB').innerHTML=body; $('ovlF').innerHTML=foot; $('ovl').hidden=false; setTimeout(()=>{const f=$('ovlB').querySelector('input,select,textarea'); if(f&&window.innerWidth>700) f.focus()},30) }
function closeSheet(){ $('ovl').hidden=true; $('ovlB').innerHTML=''; $('ovlF').innerHTML='' }
$('ovl').addEventListener('click',ev=>{ if(ev.target===$('ovl')) closeSheet() });
document.addEventListener('keydown',ev=>{ if(ev.key==='Escape'){ if(!$('ovl').hidden) closeSheet(); else if(S.mode){ if(S.mode.k==='draw'&&S.mode.pts.length){S.mode.pts=[]; reqPlan(); renderDrawbar()} else endMode() } } });
function confirmSheet(title,text,okTxt,fn){ openSheet(title,`<p style="margin:0">${esc(text)}</p>`,`<button class="btn ghost" id="cNo">Cancelar</button><button class="btn danger" id="cOk">${esc(okTxt)}</button>`); $('cNo').onclick=closeSheet; $('cOk').onclick=async()=>{ closeSheet(); await fn() } }
const pavOptions=sel=>S.storeys.slice().reverse().map(s=>`<option ${s.name===sel?'selected':''}>${esc(s.name)}</option>`).join('')+(sel&&!S.stByName.get(sel)?`<option selected>${esc(sel)}</option>`:'');
function concForm(cid){
  if(S.readOnly){roMsg();return}
  const c=cid?concById(cid):{id:uid('c-'),data:today(),pav:S.pav,descricao:'',fornecedor:S.cfg.fornecedor||'',obs:'',caminhoes:[]};
  openSheet(cid?'Editar concretagem':'Nova concretagem',`<form id="fC" class="fg" autocomplete="off">
    <div class="fld"><label for="cData">Data</label><input type="date" id="cData" value="${esc(c.data)}" required></div>
    <div class="fld"><label for="cPav">Pavimento</label><select id="cPav">${pavOptions(c.pav)}</select></div>
    <div class="fld full"><label for="cDesc">Local de aplicação</label><input id="cDesc" value="${esc(c.descricao)}" placeholder="Ex.: Vigas e Lajes 7º pav (frente), Pilares 6º pav"></div>
    <div class="fld"><label for="cForn">Fornecedor</label><input id="cForn" value="${esc(c.fornecedor||'')}" placeholder="Concreteira"></div>
    <div class="fld full"><label for="cObs">Observações</label><textarea id="cObs">${esc(c.obs||'')}</textarea></div></form>`,
    `${cid?'<button class="btn danger" id="cDel" style="margin-right:auto">Excluir</button>':''}<button class="btn ghost" id="cCan">Cancelar</button><button class="btn" id="cSave">${cid?'Salvar':'Criar e adicionar caminhão'}</button>`);
  $('cCan').onclick=closeSheet;
  $('cSave').onclick=async()=>{ const n=clone(c); delete n._open; n.data=$('cData').value||today(); n.pav=$('cPav').value; n.descricao=$('cDesc').value.trim(); n.fornecedor=$('cForn').value.trim(); n.obs=$('cObs').value.trim();
    if(n.fornecedor&&n.fornecedor!==S.cfg.fornecedor){S.cfg.fornecedor=n.fornecedor; Store.saveCfg()}
    for(const t of n.caminhoes||[]){ t.data=n.data; for(const a of t.areas||[]) if(c.pav!==n.pav&&a.pav===c.pav) a.pav=n.pav }
    $('cSave').disabled=true; const ok=await Store.saveConc(n);
    if(ok===false){ $('cSave').disabled=false; toast('Não foi salvo. O que você preencheu continua aqui: confira a internet e salve de novo.',7000); return }
    if(ok){ closeSheet(); S.open.add(n.id); afterDataChange(true); if(!cid) truckForm(n.id,null) } };
  if($('cDel')) $('cDel').onclick=()=>confirmSheet('Excluir a concretagem de '+fmtD(c.data)+'?','Os '+(c.caminhoes||[]).length+' caminhões, as áreas desenhadas e os resultados de rompimento desta concretagem serão apagados. Exporte o Excel antes se quiser guardar uma cópia.','Excluir',async()=>{ if(!await Store.removeConc(c.id)) return; if(S.sel&&S.sel.cid===c.id) S.sel=null; afterDataChange(true) });
}
function truckForm(cid,tid,focusRes){
  if(S.readOnly){roMsg();return}
  const c=concById(cid); if(!c) return; const ts=c.caminhoes||[];
  const t=tid?truckById(c,tid):{id:uid('t-'),ordem:(ts.reduce((m,x)=>Math.max(m,x.ordem||0),0)+1),nf:'',vol:8,fck:(ts[ts.length-1]||{}).fck||30,traco:(ts[ts.length-1]||{}).traco||'',slump:null,hChegada:'',hInicio:'',hFim:'',pecas:'',obs:'',cps:{'7':{on:true,n:2,r:[]},'28':{on:true,n:2,r:[]},'63':{on:false,n:2,r:[]}},areas:[],pilares:[]};
  const cps=clone(t.cps||{}); AGES.forEach(a=>{ cps[a]=cps[a]||{on:false,n:2,r:[]} });
  const ageCard=a=>{ const cp=cps[a]; const due=addDays(c.data,+a); const n=Math.max(1,Math.min(6,+cp.n||2));
    return `<div class="agec ${cp.on?'on':''}" data-a="${a}"><label class="h"><input type="checkbox" ${cp.on?'checked':''} data-on="${a}">${a} dias</label><span class="due">Rompe em ${fmtD(due)}${today()>=due?' · já pode lançar':''}</span>
      <div class="qty" ${cp.on?'':'hidden'}><label for="q${a}">CPs moldados</label><input type="number" min="1" max="6" id="q${a}" value="${n}" data-n="${a}"></div>
      <div class="res" ${cp.on?'':'hidden'}>${Array.from({length:n},(_,i)=>`<input inputmode="decimal" placeholder="MPa" aria-label="Resultado ${i+1} aos ${a} dias" id="r${a}_${i}" value="${cp.r&&cp.r[i]!=null?String(cp.r[i]).replace('.',','):''}">`).join('')}</div></div>` };
  openSheet((tid?'Caminhão ':'Novo caminhão ')+'C'+t.ordem+' · '+fmtD(c.data),`<form id="fT" class="fg" autocomplete="off">
    <div class="fsec">Nota fiscal e concreto</div>
    <div class="fld"><label for="tOrd">Caminhão (série)</label><input type="number" min="1" id="tOrd" value="${t.ordem}"></div>
    <div class="fld"><label for="tNf">Número da nota fiscal</label><input id="tNf" inputmode="numeric" value="${esc(t.nf)}"></div>
    <div class="fld"><label for="tVol">Volume da nota (m³)</label><input id="tVol" inputmode="decimal" value="${t.vol!=null?String(t.vol).replace('.',','):''}"></div>
    <div class="fld"><label for="tFck">fck de projeto (MPa)</label><input id="tFck" inputmode="decimal" value="${esc(t.fck??'')}"></div>
    <div class="fld"><label for="tTr">Traço</label><input id="tTr" value="${esc(t.traco||'')}" placeholder="Ex.: C30 · brita 1 · slump 10±2 · a/c ≤ 0,55"></div>
    <div class="fld"><label for="tSl">Slump medido (cm)</label><input id="tSl" inputmode="decimal" value="${t.slump!=null?esc(t.slump):''}"></div>
    <div class="fsec">Horários</div>
    <div class="fld"><label for="tH1">Chegada na obra</label><input type="time" id="tH1" value="${esc(t.hChegada||'')}"></div>
    <div class="fld"><label for="tH2">Início da descarga</label><input type="time" id="tH2" value="${esc(t.hInicio||'')}"></div>
    <div class="fld"><label for="tH3">Fim da descarga</label><input type="time" id="tH3" value="${esc(t.hFim||'')}"></div>
    <div class="fsec" id="secCP">Corpos de prova · marque até duas idades</div>
    <div class="agecards" id="ageCards">${AGES.map(ageCard).join('')}</div>
    <div class="fsec">Cor no mapa</div>
    <div class="full"><div class="sw20" id="tCor" role="group" aria-label="Cor no mapa"></div><p class="muted" style="margin:.4em 0 0;font-size:.78rem">“Automática” usa a cor do número do caminhão (20 cores padrão).</p></div>
    <div class="fsec">Peças</div>
    <div class="fld full"><label for="tPec">Peças concretadas (texto)</label><input id="tPec" value="${esc(t.pecas||'')}" placeholder="Ex.: Conforme mapeamento · P12 - P21"></div>
    <div class="fld full"><label for="tObs">Observações</label><textarea id="tObs">${esc(t.obs||'')}</textarea></div>
    </form>`,
    `${tid?'<button class="btn danger" id="tDel" style="margin-right:auto">Excluir</button>':''}<span class="msg" id="tMsg"></span><button class="btn ghost" id="tCan">Cancelar</button>${tid?'':'<button class="btn ghost" id="tSaveDraw">Salvar e desenhar</button>'}<button class="btn" id="tSave">Salvar</button>`);
  let cor=t.cor||'';
  const renderCor=()=>{ const o=parseInt($('tOrd').value)||t.ordem; $('tCor').innerHTML=`<button type="button" class="auto" data-cor="" aria-pressed="${!cor}"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${palColor(o)};vertical-align:-1px;margin-right:5px"></span>Automática</button>`+PAL.map((c,i)=>`<button type="button" data-cor="${c}" style="background:${c}" aria-pressed="${cor===c}" aria-label="Cor ${i+1}">${i+1}</button>`).join('');
    $('tCor').querySelectorAll('[data-cor]').forEach(b=>b.onclick=()=>{ cor=b.dataset.cor; renderCor() }) };
  renderCor(); $('tOrd').addEventListener('input',renderCor);
  const box=$('ageCards');
  const readCps=()=>{ AGES.forEach(a=>{ const on=box.querySelector(`[data-on="${a}"]`).checked; const n=+(box.querySelector(`[data-n="${a}"]`)||{}).value||cps[a].n||2; const r=[]; for(let i=0;i<n;i++){ const el=$('r'+a+'_'+i); const v=el?numBR(el.value):null; if(v!=null) r.push(v) } cps[a]={on,n,r} }) };
  const rer=()=>{ readCps(); box.innerHTML=AGES.map(ageCard).join(''); bind() };
  function bind(){ box.querySelectorAll('[data-on]').forEach(cb=>cb.onchange=()=>{ const on=AGES.filter(a=>box.querySelector(`[data-on="${a}"]`).checked); if(on.length>2){ cb.checked=false; $('tMsg').textContent='Marque no máximo duas idades.'; $('tMsg').className='msg err'; return } $('tMsg').textContent=''; rer() }); box.querySelectorAll('[data-n]').forEach(i=>i.onchange=rer) }
  bind();
  if(focusRes) setTimeout(()=>{ const s=AGES.map(a=>ageState(c,t,a)).find(x=>x&&x.st==='pend'); const el=s&&$('r'+s.a+'_0'); $('secCP').scrollIntoView({block:'start'}); if(el) el.focus() },60);
  $('tCan').onclick=closeSheet;
  let horaVista='';   // depois da meia-noite o fim fica mesmo menor: avisa uma vez e deixa salvar
  const save=async(thenDraw)=>{
    readCps(); const nc=clone(c); delete nc._open; let nt=tid?truckById(nc,tid):null; if(!nt){ nt=clone(t); nc.caminhoes=nc.caminhoes||[]; nc.caminhoes.push(nt) }
    nt.ordem=Math.max(1,parseInt($('tOrd').value)||t.ordem); nt.nf=$('tNf').value.trim(); nt.vol=numBR($('tVol').value); nt.fck=numBR($('tFck').value); nt.traco=$('tTr').value.trim(); nt.slump=numBR($('tSl').value);
    nt.hChegada=$('tH1').value; nt.hInicio=$('tH2').value; nt.hFim=$('tH3').value; nt.pecas=$('tPec').value.trim(); nt.obs=$('tObs').value.trim(); nt.cps=cps; nt.data=nc.data; if(cor) nt.cor=cor; else delete nt.cor;
    if(nc.caminhoes.some(x=>x!==nt&&x.ordem===nt.ordem)){ $('tMsg').textContent='Já existe o C'+nt.ordem+' nesta concretagem.'; $('tMsg').className='msg err'; return }
    if(nt.nf&&S.conc.some(cc=>(cc.caminhoes||[]).some(x=>x.nf===nt.nf&&x.id!==nt.id))){ $('tMsg').textContent='Esta nota fiscal já está em outro caminhão.'; $('tMsg').className='msg err'; return }
    const hs=[nt.hInicio,nt.hFim].join(); if(nt.hInicio&&nt.hFim&&nt.hFim<nt.hInicio&&horaVista!==hs){ horaVista=hs; $('tMsg').textContent='O fim da descarga ('+nt.hFim+') está antes do início ('+nt.hInicio+'). Corrija. Se passou da meia-noite, toque em Salvar de novo.'; $('tMsg').className='msg err'; $('tH3').focus(); return }
    const trava=v=>{ $('tSave').disabled=v; if($('tSaveDraw')) $('tSaveDraw').disabled=v }; trava(true); $('tMsg').textContent='Salvando…'; $('tMsg').className='msg'; const ok=await Store.saveConc(nc);
    if(ok===false){ trava(false); $('tMsg').textContent='Não foi salvo. O que você preencheu continua aqui: confira a internet e salve de novo.'; $('tMsg').className='msg err'; return }
    if(ok){ if(!$('ovlT').textContent.startsWith('Concreto abaixo')) closeSheet(); S.open.add(nc.id); invalidateVol(); afterDataChange(true); select({k:'t',cid:nc.id,tid:nt.id}); if(thenDraw) startDraw(nc.id,nt.id) } };
  $('tSave').onclick=()=>save(false); if($('tSaveDraw')) $('tSaveDraw').onclick=()=>save(true);
  if($('tDel')) $('tDel').onclick=()=>confirmSheet('Excluir o '+truckLabel(t)+' (NF '+(t.nf||'—')+')?','O caminhão, suas áreas desenhadas e os resultados de rompimento serão apagados.','Excluir',async()=>{ const nc=clone(c); nc.caminhoes=nc.caminhoes.filter(x=>x.id!==t.id); if(S.sel&&S.sel.tid===t.id) S.sel=null; await Store.saveConc(nc); afterDataChange(true) });
}
$('bNewC').onclick=()=>concForm(null);

/* ======================= mapa em papel (imagem de fundo) ======================= */
const bgImgs=new Map(); const bgKey=st=>st?norm(st.name).replace(/ /g,'-')||'pav':'pav';
async function loadBgImage(key){ const bg=S.bgs[key]; if(!bg) return; let src=null;
  if(bg.asset){ if(window.Nuvem) src=await Nuvem.blobUrl(bg.asset).catch(()=>null) } else { const b=await idbGet('bg:'+key).catch(()=>null); if(b) src=URL.createObjectURL(b) }
  if(!src) return; const im=new Image(); im.onload=reqPlan; im.src=src; bgImgs.set(key,im) }
let bgT=null; function saveBgDebounced(key){ clearTimeout(bgT); bgT=setTimeout(()=>Store.saveBg(key),700) }
function syncBgForm(){ const st=S.stByName.get(S.pav); const bg=S.bgs[bgKey(st)]; if(!bg||!$('bgW')) return; $('bgW').value=bg.w; $('bgWo').textContent=f1(bg.w)+' m'; $('bgR').value=bg.rot||0; $('bgRo').textContent=(bg.rot||0)+'°'; $('bgO').value=Math.round((bg.op??.5)*100); $('bgOo').textContent=Math.round((bg.op??.5)*100)+'%' }
$('bBg').onclick=()=>{
  const st=S.stByName.get(S.pav); if(!st) return; const key=bgKey(st); const bg=S.bgs[key];
  openSheet('Mapa em papel · '+st.name,`<p class="muted" style="margin-top:0">Coloque a foto ou o escaneamento do mapeamento feito à mão por baixo da planta e desenhe as áreas por cima. Depois de ajustar, toque em “Mover a imagem” e arraste-a até casar com a estrutura.</p>
    <div class="fg"><div class="fld full"><label for="bgF">Imagem (JPG ou PNG)</label><input type="file" id="bgF" accept="image/*"></div></div>
    ${bg?`<div style="display:grid;gap:10px;margin-top:12px"><div class="rng"><label for="bgW">Largura</label><input type="range" id="bgW" min="5" max="120" step="0.1" value="${bg.w}"><output id="bgWo">${f1(bg.w)} m</output></div>
    <div class="rng"><label for="bgR">Rotação</label><input type="range" id="bgR" min="-180" max="180" step="0.5" value="${bg.rot||0}"><output id="bgRo">${bg.rot||0}°</output></div>
    <div class="rng"><label for="bgO">Transparência</label><input type="range" id="bgO" min="10" max="100" step="5" value="${Math.round((bg.op??.5)*100)}"><output id="bgOo">${Math.round((bg.op??.5)*100)}%</output></div></div>`:''}`,
    `${bg?'<button class="btn danger" id="bgDel" style="margin-right:auto">Remover imagem</button><button class="btn ghost" id="bgMove">Mover a imagem</button>':''}<button class="btn" id="bgOk">Fechar</button>`);
  $('bgOk').onclick=closeSheet;
  $('bgF').onchange=async ev=>{ const f=ev.target.files[0]; if(!f) return; const w=Math.round((st.bb[2]-st.bb[0])*10)/10; const nb={w,rot:0,op:.5,cx:(st.bb[0]+st.bb[2])/2+S.res.origin[0],cy:(st.bb[1]+st.bb[3])/2+S.res.origin[1],nome:f.name};
    if(Store.kind==='db'&&Store.assets){ try{ const r=await Store.assets.upload(f); nb.asset=r.id }catch(e){ toast('Não foi possível enviar a imagem ('+(e&&e.code||'erro')+'). Ela ficará só neste navegador.'); await idbPut('bg:'+key,f).catch(()=>{}) } }
    else await idbPut('bg:'+key,f).catch(()=>{});
    S.bgs[key]=nb; await Store.saveBg(key); await loadBgImage(key); closeSheet(); setView('plan'); $('bBg').click() };
  if(bg){ const upd=()=>{ bg.w=+$('bgW').value; bg.rot=+$('bgR').value; bg.op=+$('bgO').value/100; syncBgForm(); reqPlan(); saveBgDebounced(key) }; ['bgW','bgR','bgO'].forEach(i=>$(i).oninput=upd);
    $('bgMove').onclick=()=>{ closeSheet(); S.mode={k:'bg'}; const b=$('drawbar'); b.innerHTML='<div class="who">Arraste a imagem até casar com a estrutura · Shift + roda do mouse muda o tamanho</div><button class="btn sm" id="dEnd">Pronto</button>'; b.hidden=false; $('legend').hidden=true; $('dEnd').onclick=endMode };
    $('bgDel').onclick=async()=>{ const a=bg.asset; delete S.bgs[key]; bgImgs.delete(key); await Store.saveBg(key); idbDel('bg:'+key).catch(()=>{}); if(a&&Store.assets) Store.assets.delete(a).catch(()=>{}); closeSheet(); reqPlan() } }
};
/* ======================= revisões ======================= */
// Uma revisão guarda uma cópia das concretagens que tocam o pavimento (áreas, pilares,
// caminhões e resultados) como estavam no momento. Pode ser reaberta, exportada ou restaurada.
const tocaPav=(c,pav)=>c.pav===pav||(c.caminhoes||[]).some(t=>(t.areas||[]).some(a=>a.pav===pav)||(t.pilares||[]).some(p=>p.pav===pav));
const revsOf=pav=>S.revs.filter(r=>r.pav===pav).sort((a,b)=>(parseInt(a.rev,10)||0)-(parseInt(b.rev,10)||0)||String(a.criado).localeCompare(String(b.criado)));
const lastRev=pav=>{ const l=revsOf(pav); return l[l.length-1]||null };
const nextRevNum=pav=>{ const l=revsOf(pav); return pad(l.length?Math.max(...l.map(r=>parseInt(r.rev,10)||0))+1:1) };
const STRIPK=new Set(['atualizado','criado','por']);
function stable(o){ if(Array.isArray(o)) return '['+o.map(stable).join(',')+']'; if(o&&typeof o==='object') return '{'+Object.keys(o).filter(k=>!STRIPK.has(k)&&k[0]!=='_').sort().map(k=>JSON.stringify(k)+':'+stable(o[k])).join(',')+'}'; return JSON.stringify(o) }
const liveConc=()=>S.concLive||S.conc;
const concOfPav=pav=>liveConc().filter(c=>tocaPav(c,pav));
const sigConc=l=>stable(l.slice().sort((a,b)=>a.id<b.id?-1:1));
function changedSince(pav){ const r=lastRev(pav); if(!r) return true; return sigConc(concOfPav(pav))!==sigConc(r.conc||[]) }
const curRev=()=>S.rev?S.revs.find(r=>r.id===S.rev)||null:null;
// vendo uma revisão: a tela mostra as concretagens dela no pavimento (somente leitura)
function aplicarRev(){ const r=curRev();
  if(!r){ if(S.concLive){ S.conc=S.concLive; S.concLive=null } S.readOnly=S.roBase; return }
  if(!S.concLive) S.concLive=S.conc;
  S.conc=S.concLive.filter(c=>!tocaPav(c,r.pav)).concat(clone(r.conc||[])); S.readOnly=true }
function renderRevs(){ const C=$('revList'); if(!C) return; const pav=S.pav; $('revTtl').textContent='Revisões'+(pav?' · '+pav:'');
  if(!pav||!S.res){ C.innerHTML='<span class="muted">Carregue um modelo IFC.</span>'; $('bRev').disabled=true; renderRevBar(); return }
  const l=revsOf(pav).slice().reverse(); const lr=lastRev(pav); const ch=changedSince(pav);
  C.innerHTML=`<button class="rv" data-r="" aria-current="${!S.rev}"><b>Atual</b><span class="pill ${lr&&!ch?'ok':'pend'}">${lr?(ch?'alterada desde a R'+esc(lr.rev):'igual à R'+esc(lr.rev)):'nenhuma revisão emitida'}</span></button>`+
    l.map(r=>{ const nc=(r.conc||[]).length, nt=(r.conc||[]).reduce((s,c)=>s+(c.caminhoes||[]).length,0);
      return `<button class="rv" data-r="${esc(r.id)}" aria-current="${S.rev===r.id}"><b>R${esc(r.rev)}</b><span class="mono">${fmtD(r.data)}</span><small>${esc(r.desc||'Sem descrição')} · ${nc} concretage${nc===1?'m':'ns'} · ${nt} caminh${nt===1?'ão':'ões'}</small></button>` }).join('');
  C.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>viewRev(b.dataset.r||null));
  $('bRev').disabled=!!S.rev||S.roBase; renderRevBar() }
function renderRevBar(){ const b=$('revbar'); const r=curRev(); if(!r){ b.hidden=true; b.innerHTML=''; return } b.hidden=false;
  b.innerHTML=`<span>Vendo a <b>R${esc(r.rev)}</b> de ${fmtD(r.data)} · ${esc(r.pav)} · somente leitura</span><button class="btn sm" id="rvBack">Voltar à atual</button>${S.roBase?'':'<button class="btn sm ghost" id="rvRest">Restaurar esta revisão</button><button class="btn sm danger" id="rvDel">Excluir</button>'}`;
  $('rvBack').onclick=()=>viewRev(null); if($('rvRest')) $('rvRest').onclick=()=>restoreRev(r.id); if($('rvDel')) $('rvDel').onclick=()=>deleteRev(r.id) }
function viewRev(id){ if(S.mode) endMode(); S.rev=id||null; aplicarRev(); const r=curRev();
  if(r&&S.pav!==r.pav&&S.stByName.get(r.pav)){ S.pav=r.pav; $('selPav').value=r.pav; applyCut() }
  S.sel=null; invalidateData(); invalidateVol(); afterDataChange(true); if(S.view==='plan') fitPlan() }
async function emitRev(pav,n,data,desc){ const strip=o=>{ const c=clone(o); delete c.atualizado; delete c.por; return c };
  const r={id:uid('r-'),pav,rev:n,data,desc:desc||'',conc:concOfPav(pav).map(strip),criado:new Date().toISOString()};
  const ok=await Store.saveRev(r);
  if(ok){ const pk=bgKey(S.stByName.get(pav)||{name:pav}); S.cfg.pranchas=S.cfg.pranchas||{}; S.cfg.pranchas[pk]=Object.assign({},S.cfg.pranchas[pk]||{},{revisao:n,data}); Store.saveCfg() }
  afterDataChange(false); return ok?r:null }
function revForm(){
  if(S.readOnly){ toast(S.rev?'Você está vendo uma revisão. Volte à versão atual para emitir outra.':'Acesso somente leitura.'); return }
  const pav=S.pav; if(!pav) return; const lr=lastRev(pav); const l=concOfPav(pav); const nt=l.reduce((s,c)=>s+(c.caminhoes||[]).length,0); const same=lr&&!changedSince(pav);
  openSheet('Emitir revisão · '+pav,`<p class="muted" style="margin-top:0">Guarda uma cópia do mapa deste pavimento como está agora (${l.length} concretage${l.length===1?'m':'ns'} e ${nt} caminh${nt===1?'ão':'ões'}, com áreas, pilares e resultados). A revisão pode ser reaberta, exportada ou restaurada depois, e aparece no quadro de revisões da prancha.</p>
    ${same?`<p class="muted" style="color:var(--warn)">Nada mudou desde a R${esc(lr.rev)}.</p>`:''}
    <form class="fg" id="fR" autocomplete="off"><div class="fld"><label for="rNum">Revisão</label><input id="rNum" value="${nextRevNum(pav)}"></div><div class="fld"><label for="rDat">Data</label><input type="date" id="rDat" value="${today()}"></div>
    <div class="fld full"><label for="rDesc">O que mudou</label><input id="rDesc" placeholder="Ex.: concretagem da laje (fundos)" value="${lr?'':'Emissão inicial'}"></div></form>`,
    `<span class="msg" id="rMsg"></span><button class="btn ghost" id="rC">Cancelar</button><button class="btn" id="rOk">Emitir</button>`);
  $('rC').onclick=closeSheet;
  $('rOk').onclick=async()=>{ const n=$('rNum').value.trim(); const msg=$('rMsg'); if(!n){ msg.textContent='Informe o número da revisão.'; msg.className='msg err'; return } if(revsOf(pav).some(r=>r.rev===n)){ msg.textContent='Já existe a R'+n+' neste pavimento.'; msg.className='msg err'; return }
    const dt=$('rDat').value||today(), desc=$('rDesc').value.trim(); closeSheet(); if(await emitRev(pav,n,dt,desc)) toast('Revisão R'+n+' emitida.') } }
function restoreRev(id){ const r=S.revs.find(x=>x.id===id); if(!r||S.roBase) return; const nc=(r.conc||[]).length;
  confirmSheet('Restaurar a R'+r.rev+'?','As concretagens do '+r.pav+' voltam a ser as da R'+r.rev+' ('+nc+' concretage'+(nc===1?'m':'ns')+'), inclusive as áreas que elas tenham em outros pavimentos. As revisões emitidas continuam guardadas; se quiser manter o estado atual, emita uma revisão dele antes.','Restaurar',async()=>{
    const em=new Date().toISOString(), N=(r.conc||[]).map(c=>Object.assign(clone(c),{atualizado:em})), ids=new Set(N.map(c=>c.id)); const X=concOfPav(r.pav).filter(c=>!ids.has(c.id)).map(c=>c.id);
    toast('Restaurando…',20000); const res=Store.kind==='db'?await Store.trocar(N.map(c=>['concretagens',c]),[['concretagens',X]]):'ok';
    if(res==='nada'){ toast('A R'+r.rev+' não foi restaurada: o mapa atual continua como estava. Confira a internet e tente de novo.',8000); return }
    S.rev=null; aplicarRev(); if(res==='ok') X.forEach(id=>ids.add(id)); S.conc=S.conc.filter(c=>!ids.has(c.id)).concat(N); if(Store.kind!=='db') Store.persistLocal();
    S.sel=null; invalidateData(); invalidateVol(); afterDataChange(true); toast(res==='ok'?'R'+r.rev+' restaurada como versão atual.':'As concretagens da R'+r.rev+' voltaram, mas a internet caiu antes de tirar as que não estavam nela. Restaure de novo para terminar.',res==='ok'?4000:9000) }) }
function deleteRev(id){ const r=S.revs.find(x=>x.id===id); if(!r||S.roBase) return;
  confirmSheet('Excluir a R'+r.rev+'?','A cópia guardada desta revisão do '+r.pav+' é apagada. O mapa atual não muda.','Excluir',async()=>{ if(S.rev===id){ S.rev=null; aplicarRev(); invalidateData(); invalidateVol() } await Store.removeRev(id); afterDataChange(true) }) }
$('bRev').onclick=revForm;

/* ======================= prancha (PDF e imagem) ======================= */
const FMT={A4:[297,210],A3:[420,297],A2:[594,420],A1:[841,594]};
const ESCALAS=[50,75,100,125,150,200,250,500];
const PAPER_TK={'--plan-bg':'#ffffff','--slab':'#eceff1','--beam':'#d3d9de','--edge':'#7d8790','--col':'#59646e','--ink':'#1b2733','--muted':'#4a5966','--accent':'#074669'};
let logoImg=null;
async function loadLogo(){ const l=S.cfg.logo; logoImg=null; if(!l) return; let src=null;
  if(l.asset){ if(window.Nuvem) src=await Nuvem.blobUrl(l.asset).catch(()=>null) } else { const b=await idbGet('logo').catch(()=>null); if(b) src=URL.createObjectURL(b) }
  if(!src) return; await new Promise(r=>{ const im=new Image(); im.onload=()=>{logoImg=im; r()}; im.onerror=r; im.src=src }) }
// caminhões desenhados no pavimento (áreas ou pilares), na ordem da concretagem
function trucksOfPav(pav){ const out=[]; for(const c of visibleConc()) for(const t of c.caminhoes||[]) if((t.areas||[]).some(a=>a.pav===pav)||(t.pilares||[]).some(p=>p.pav===pav)) out.push({c,t});
  return out.sort((a,b)=>a.c.data<b.c.data?-1:a.c.data>b.c.data?1:(a.t.ordem||0)-(b.t.ordem||0)) }
function legendItems(pav){ return trucksOfPav(pav).map(({c,t})=>({cor:truckColor(c,t),t1:'C'+(t.ordem||'?'),
  t2:[fmtDs(c.data),t.nf?'NF '+t.nf:'',t.vol!=null?f1(t.vol)+' m³':'',S.color==='res'?truckStatus(c,t).label:''].filter(Boolean).join(' · ')})) }
function sheetDefaults(st){ const pk=bgKey(st); S.cfg.pranchas=S.cfg.pranchas||{}; const pr=S.cfg.pranchas[pk]||{}; const c=S.cfg.carimbo||{}; const e=S.cfg.exp||{};
  return {endereco:c.endereco||S.cfg.obra||'',proprietario:c.proprietario||'',execucao:c.execucao||'',projetista:c.projetista||'',
    desenho:pr.desenho||('MAPA DE CONCRETAGEM – '+st.name.toUpperCase()),numero:pr.numero||'01',revisao:pr.revisao||'01',data:pr.data||today(),
    fmt:e.fmt||'A3',esc:e.esc||'fit',quadro:e.quadro!==false,bg:!!e.bg,dpi:e.dpi||200} }
// folha base: moldura, legenda dos caminhões, carimbo e quadro de revisões; ppm = pixels por mm
function sheetBase(o,ppm,desenho,numero){
  const [Wmm,Hmm]=FMT[o.fmt]||FMT.A3; const k=Hmm/297; const cv=document.createElement('canvas'); cv.width=Math.round(Wmm*ppm); cv.height=Math.round(Hmm*ppm);
  const ctx=cv.getContext('2d'); const X=v=>v*ppm;
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
  const mL=25, mO=o.fmt==='A4'?7:10; const F=[mL,mO,Wmm-mO,Hmm-mO];
  const DISP='"Titillium Web","Segoe UI",Arial,sans-serif';
  const font=(w,sz,fam)=>w+' '+X(sz)+'px '+(fam||'"Source Sans 3","Segoe UI",Arial,sans-serif');
  const line=(x0,y0,x1,y1,c,w)=>{ ctx.beginPath(); ctx.moveTo(X(x0),X(y0)); ctx.lineTo(X(x1),X(y1)); ctx.strokeStyle=c||'#1b2733'; ctx.lineWidth=X(w||.25); ctx.stroke() };
  const rect=(x,y,w,h,c,lw)=>{ ctx.strokeStyle=c||'#1b2733'; ctx.lineWidth=X(lw||.25); ctx.strokeRect(X(x),X(y),X(w),X(h)) };
  const text=(t,x,y,sz,o2)=>{ o2=o2||{}; ctx.font=font(o2.w||400,sz,o2.fam); ctx.fillStyle=o2.c||'#1b2733'; ctx.textAlign=o2.al||'left'; ctx.textBaseline=o2.bl||'alphabetic'; let s=String(t||''); if(o2.max){ while(s.length>1&&ctx.measureText(s).width>X(o2.max)) s=s.slice(0,-2)+'…' } ctx.fillText(s,X(x),X(y)) };
  const cW=125*k, cH=62*k, gap=4*k; const cX=F[2]-cW, cY=F[3]-cH;
  const lg=o.legend||[]; const lgRh=4.6*k; const lgRows=Math.max(1,Math.floor((cH-9.5*k)/lgRh)); const lgCW=64*k;
  const maxCols=Math.max(1,Math.floor((cX-gap-F[0]-60*k)/lgCW)); const lgCols=Math.min(maxCols,Math.max(1,Math.ceil(lg.length/lgRows)));
  const lgW=lgCols*lgCW; const lgX=cX-gap-lgW, lgY=cY; const cap=lgCols*lgRows; const shown=lg.length>cap?cap-1:lg.length;
  const rR=(o.revRows||[]).slice(-4); const rh=4.2*k; const tabH=rR.length?rh*(rR.length+1):0; const tY=cY-tabH;
  const blocks=()=>{ ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle='#fff'; ctx.fillRect(X(lgX),X(lgY),X(F[2]-lgX),X(cH)); if(tabH) ctx.fillRect(X(cX),X(tY),X(cW),X(tabH));
    rect(F[0],F[1],F[2]-F[0],F[3]-F[1],'#1b2733',.5);
    // legenda: caminhões do pavimento
    const LC='#1aa3dc'; rect(lgX,lgY,lgW,cH,LC,.3); text(o.legTitle||'Caminhões:',lgX+lgW/2,lgY+7*k,4.6*k,{al:'center',c:LC,fam:DISP,max:lgW-4*k}); line(lgX,lgY+9.5*k,lgX+lgW,lgY+9.5*k,LC,.3);
    for(let c=1;c<lgCols;c++) line(lgX+c*lgCW,lgY+9.5*k,lgX+c*lgCW,lgY+cH,LC,.3);
    if(!lg.length) text('Nenhum caminhão desenhado neste pavimento.',lgX+2*k,lgY+15*k,2.2*k,{c:'#6b7a86',max:lgW-4*k});
    const sq=lgRh*.62;
    lg.slice(0,shown).forEach((it,i)=>{ const c=Math.floor(i/lgRows), r=i%lgRows; const x=lgX+c*lgCW+1.6*k, y=lgY+9.5*k+r*lgRh;
      ctx.fillStyle=it.cor; ctx.fillRect(X(x),X(y+(lgRh-sq)/2),X(sq),X(sq)); ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=X(.12); ctx.strokeRect(X(x),X(y+(lgRh-sq)/2),X(sq),X(sq));
      text(it.t1,x+sq+1.2*k,y+lgRh*.7,2.3*k,{w:700,max:8*k}); text(it.t2,x+sq+8.6*k,y+lgRh*.7,2.05*k,{c:'#33424f',max:lgCW-sq-11*k}) });
    if(shown<lg.length){ const i=shown, c=Math.floor(i/lgRows), r=i%lgRows; text('+ '+(lg.length-shown)+' caminhões (veja o quadro)',lgX+c*lgCW+1.6*k,lgY+9.5*k+r*lgRh+lgRh*.7,2.05*k,{c:'#6b7a86',max:lgCW-3*k}) }
    // carimbo
    rect(cX,cY,cW,cH,'#1b2733',.35); const rc=cW-31*k; const rows=[8,9,9,8,14,14].map(v=>v*k); let yy=cY; const Y=[]; rows.forEach(h=>{Y.push(yy); yy+=h});
    line(cX,Y[1],F[2],Y[1]); text(o.endereco,cX+rc/2,Y[0]+5.3*k,2.6*k,{al:'center',max:cW-4*k});
    for(let i=2;i<6;i++) line(cX,Y[i],cX+rc,Y[i]); line(cX+rc,Y[1],cX+rc,F[3]); [Y[2],Y[3],Y[4],Y[5]].forEach(v=>line(cX+rc,v,F[2],v));
    const lab=(t,x,y0)=>text(t,x+1*k,y0+2.6*k,1.7*k,{c:'#4a5966'});
    lab('PROPRIETÁRIO:',cX,Y[1]); text(o.proprietario,cX+22*k,Y[1]+6*k,2.6*k,{max:rc-24*k});
    lab('PROJETO:',cX,Y[2]); text('MAPA DE CONCRETAGEM',cX+rc/2,Y[2]+7*k,3.4*k,{al:'center',w:600,max:rc-4*k});
    lab('EXECUÇÃO:',cX,Y[3]); text(o.execucao,cX+20*k,Y[3]+6*k,2.6*k,{max:rc-22*k});
    text(desenho,cX+rc/2,Y[4]+9*k,3.6*k,{al:'center',w:600,max:rc-4*k});
    if(logoImg){ const h=rows[5]-3*k, w=Math.min(rc-6*k,h*logoImg.naturalWidth/logoImg.naturalHeight); ctx.drawImage(logoImg,X(cX+rc/2-w/2),X(Y[5]+1.5*k),X(w),X(h)) }
    const rx=cX+rc; lab('DATA:',rx,Y[1]); text(fmtD(o.data),rx+2*k,Y[1]+7*k,2.6*k);
    lab('PROJETISTA:',rx,Y[2]); text(o.projetista,rx+2*k,Y[2]+7*k,2.4*k,{max:27*k});
    lab('ESCALA:',rx,Y[3]); text(o.esc==='fit'?'Sem escala':'1:'+o.esc,rx+2*k,Y[3]+6.4*k,2.6*k);
    lab('NÚMERO DO DESENHO:',rx,Y[4]); text(numero,rx+3*k,Y[4]+10.5*k,3.6*k);
    text('REVISÃO '+o.revisao,rx+15.5*k,Y[5]+9*k,3.2*k,{al:'center'});
    // quadro de revisões
    if(tabH){ rect(cX,tY,cW,tabH,'#1b2733',.3); const c1=13*k, c2=c1+20*k; line(cX+c1,tY,cX+c1,tY+tabH); line(cX+c2,tY,cX+c2,tY+tabH);
      [['REV.',0],['DATA',c1],['DESCRIÇÃO',c2]].forEach(([t,x])=>text(t,cX+x+1.2*k,tY+rh*.68,1.7*k,{c:'#4a5966'}));
      rR.slice().reverse().forEach((r,i)=>{ const y=tY+rh*(i+1); line(cX,y,F[2],y,'#1b2733',.2); text(r.rev,cX+1.5*k,y+rh*.72,2.2*k); text(fmtD(r.data),cX+c1+1.5*k,y+rh*.72,2.2*k); text(r.desc||'—',cX+c2+1.5*k,y+rh*.72,2.2*k,{max:cW-c2-3*k}) }) } };
  return {cv,ctx,X,k,F,cX,cY,cW,cH,lgX,gap,text,line,blocks,tabH,DISP};
}
// desenha a planta do pavimento com as cores de papel, usando o mesmo desenho da tela
// Wc, Hc em px de tela; D = px do canvas por px de tela; s = px de tela por metro
function renderPlanPapel(st,Wc,Hc,D,s,tx,ty,opt){
  const sv={dpr:P.dpr,W:P.W,H:P.H,s:P.s,tx:P.tx,ty:P.ty}, cw=cplan.width, ch=cplan.height, tk=TK, sel=S.sel;
  try{ PAPEL=opt||{}; P.dpr=D; P.W=Wc; P.H=Hc; P.s=s; P.tx=tx; P.ty=ty; S.sel=null; TK=Object.assign({},PAPER_TK);
    cplan.width=Math.max(1,Math.round(Wc*D)); cplan.height=Math.max(1,Math.round(Hc*D));
    renderBase(st);
    const out=document.createElement('canvas'); out.width=baseCv.width; out.height=baseCv.height; out.getContext('2d').drawImage(baseCv,0,0); return out;
  } finally { PAPEL=null; Object.assign(P,sv); cplan.width=cw; cplan.height=ch; TK=tk; S.sel=sel; baseKey=''; baseView=null; reqPlan() }
}
function buildSheet(st,o,ppm){
  const B=sheetBase(o,ppm,o.desenho,o.numero); const {ctx,X,k,F,cY}=B;
  const pd=5*k; const [x0,y0,x1,y1]=st.bb; const mg=1.5; const bw=x1-x0+2*mg, bh=y1-y0+2*mg;
  const A=[F[0]+pd,F[1]+pd,F[2]-pd,cY-B.tabH-pd], Bq=[F[0]+pd,F[1]+pd,B.lgX-pd,F[3]-pd];
  const fitIn=R=>Math.min((R[2]-R[0])/bw,(R[3]-R[1])/bh);
  let R=fitIn(A)>=fitIn(Bq)?A:Bq; let smm;
  if(o.esc==='fit') smm=fitIn(R);
  else { smm=1000/+o.esc; const fits=Rr=>bw*smm<=Rr[2]-Rr[0]+.5&&bh*smm<=Rr[3]-Rr[1]+.5; if(fits(A)) R=A; else if(fits(Bq)) R=Bq; else return {err:'Na escala 1:'+o.esc+' a planta não cabe na folha '+o.fmt+'. Escolha uma escala menor (número maior) ou uma folha maior.'} }
  const PXMM=96/25.4; const Wc=(R[2]-R[0])*PXMM, Hc=(R[3]-R[1])*PXMM, D=ppm/PXMM, s=smm*PXMM;
  const img=renderPlanPapel(st,Wc,Hc,D,s,Wc/2-(x0+x1)/2*s,Hc/2+(y0+y1)/2*s,{bg:o.bg});
  ctx.drawImage(img,X(R[0]),X(R[1]),X(R[2]-R[0]),X(R[3]-R[1]));
  B.blocks();
  return {cv:B.cv,scale:smm};
}
// segunda folha: quadro das concretagens do pavimento (caminhões, notas e corpos de prova)
function buildQuadro(st,o,ppm){
  const B=sheetBase(o,ppm,'QUADRO DE CONCRETAGENS – '+st.name.toUpperCase(),o.numero+'.2'); const {ctx,X,k,F,cY,text,line}=B;
  const cs=visibleConc().filter(c=>tocaPav(c,st.name)).sort((a,b)=>a.data<b.data?-1:a.data>b.data?1:0);
  const pd=6*k; const qx=F[0]+pd, qy=F[1]+pd, qw=F[2]-F[0]-2*pd, qh=cY-B.tabH-F[1]-2*pd;
  text('QUADRO DE CONCRETAGENS · '+st.name.toUpperCase(),qx,qy+5*k,4.2*k,{w:700,fam:B.DISP});
  text('Resultados dos corpos de prova em MPa. Situação: “Aprovado” quando o maior resultado do par atinge o fck; “Falta resultado” quando a idade já passou e o resultado não foi lançado.',qx,qy+10*k,2.1*k,{c:'#4a5966',max:qw});
  const top=qy+14*k, avail=qh-14*k;
  const COLS=[['Cam.',.07],['Nota fiscal',.13],['Volume',.08],['fck',.07],['Slump',.07],['Chegada',.08],['7 dias',.12],['28 dias',.12],['63 dias',.12],['Situação',.14]];
  const xs=[]; let acc=0; for(const [,f] of COLS){ xs.push(qx+acc*qw); acc+=f }
  const rowsQ=[]; for(const c of cs){ rowsQ.push({h:c}); const ts=(c.caminhoes||[]).slice().sort((a,b)=>(a.ordem||0)-(b.ordem||0)); if(!ts.length) rowsQ.push({none:true}); for(const t of ts) rowsQ.push({c,t}) }
  let fs=2.6*k; for(let f=2.6*k; f>=1.4*k; f-=.1*k){ fs=f; const lh=f*1.6, hh=f*2.3; const tot=f*2.2+rowsQ.reduce((s,r)=>s+(r.h?hh:lh),0); if(tot<=avail) break }
  const lh=fs*1.6, hh=fs*2.3; let y=top;
  COLS.forEach(([t],i)=>text(t,xs[i]+.8*k,y+fs*1.3,fs*.85,{c:'#4a5966',w:600})); y+=fs*2.2; line(qx,y,qx+qw,y,'#1b2733',.25);
  const ageTxt=(c,t,a)=>{ const s=ageState(c,t,a); if(!s) return '—'; if(s.r.length) return s.r.map(v=>f1(v)).join(' / '); return (s.st==='pend'?'falta · ':'rompe ')+fmtDs(s.due) };
  let cut=0;
  for(let i=0;i<rowsQ.length;i++){ const r=rowsQ[i]; const h=r.h?hh:lh; if(y+h>top+avail){ cut=rowsQ.length-i; break }
    if(r.h){ const c=r.h; const vol=(c.caminhoes||[]).reduce((s,t)=>s+(+t.vol||0),0);
      text(fmtD(c.data)+' · '+(c.descricao||'Concretagem')+(c.fornecedor?' · '+c.fornecedor:'')+' · '+(c.caminhoes||[]).length+' caminh'+((c.caminhoes||[]).length===1?'ão':'ões')+(vol?' · '+f1(vol)+' m³':''),qx,y+fs*1.7,fs*1.02,{w:700,max:qw});
      line(qx,y+hh-fs*.25,qx+qw,y+hh-fs*.25,'#c9d1d7',.15) }
    else if(r.none) text('sem caminhões cadastrados',xs[1]+.8*k,y+fs*1.15,fs*.9,{c:'#6b7a86'});
    else { const {c,t}=r; const st2=truckStatus(c,t); const sq=fs*.95;
      ctx.fillStyle=truckColor(c,t); ctx.fillRect(X(xs[0]+.8*k),X(y+(lh-sq)/2),X(sq),X(sq));
      const cells=['C'+(t.ordem||'?'),t.nf||'—',t.vol!=null?f1(t.vol)+' m³':'—',t.fck!=null&&t.fck!==''?t.fck+' MPa':'—',t.slump!=null&&t.slump!==''?String(t.slump).replace('.',',')+' cm':'—',t.hChegada||'—',ageTxt(c,t,'7'),ageTxt(c,t,'28'),ageTxt(c,t,'63'),st2.label];
      cells.forEach((v,j)=>{ const x=xs[j]+.8*k+(j===0?sq+.8*k:0); const w=(COLS[j][1]*qw)-1.6*k-(j===0?sq+.8*k:0);
        text(v,x,y+fs*1.15,fs*.9,{max:w,c:j===9?({ok:'#23804a',bad:'#c23b2f',pend:'#b86e00'}[st2.st]||'#4a5966'):'#1b2733',w:j===0||j===9?600:400}) }) }
    y+=h }
  if(!rowsQ.length) text('Nenhuma concretagem neste pavimento.',qx,top+fs*4,2.4*k,{c:'#6b7a86'});
  if(cut) text('+ '+cut+' linha(s) não couberam nesta folha; use uma folha maior.',qx,top+avail+3*k,2*k,{c:'#c23b2f'});
  B.blocks();
  return {cv:B.cv};
}
function exportSheet(kind){
  const st=S.stByName.get(S.pav); if(!st){ toast('Carregue um modelo e escolha um pavimento.'); return }
  const o=sheetDefaults(st); const n=trucksOfPav(st.name).length; const nq=visibleConc().filter(c=>tocaPav(c,st.name)).length;
  const r0=curRev(); const lr=lastRev(st.name); const ch=!r0&&changedSince(st.name);
  o.revisao=r0?r0.rev:(lr&&!ch?lr.rev:nextRevNum(st.name)); o.data=r0?r0.data:(lr&&!ch?lr.data:today());
  const legend=legendItems(st.name);
  const legTitle=({truck:'Caminhões',date:'Caminhões · cor pela data',res:'Caminhões · cor pelo resultado'}[S.color]||'Caminhões')+(S.until?' até '+fmtDs(S.until):'')+':';
  let registered=false;
  openSheet('Exportar prancha · '+st.name,`<form class="fg" id="fE" autocomplete="off">
    <div class="prevbox"><canvas id="ePrev" width="10" height="10" aria-label="Prévia da prancha"></canvas><canvas id="ePrev2" width="10" height="10" aria-label="Prévia do quadro de concretagens" hidden></canvas></div>
    ${n?'':'<p class="muted full" style="margin:0">Este pavimento ainda não tem áreas nem pilares desenhados; a prancha sai só com a planta.</p>'}
    <p class="muted full" style="margin:0">As cores seguem a opção escolhida em “Cores” (${esc(({truck:'caminhão',date:'data',res:'resultado'})[S.color]||'caminhão')})${S.until?' e só entram as concretagens até '+fmtD(S.until):''}.</p>
    ${r0?`<p class="muted full" style="margin:0">Exportando a <b>R${esc(r0.rev)}</b> emitida em ${fmtD(r0.data)}: a prancha sai com o mapa como estava nessa revisão.</p>`:''}
    ${ch&&!S.readOnly?`<div class="full" id="eRegBox" style="display:grid;gap:8px"><label class="chk"><input type="checkbox" id="eReg" checked><span>Registrar como revisão <b id="eRegN">R${esc(o.revisao)}</b> ao exportar (guarda uma cópia deste mapa e entra no quadro de revisões da prancha)</span></label>
      <div class="fld" id="eRegD"><label for="eRegT">O que mudou nesta revisão</label><input id="eRegT" value="${lr?'':'Emissão inicial'}" placeholder="Ex.: concretagem da laje (fundos)"></div></div>`:''}
    <div class="fsec">Folha</div>
    <div class="fld"><label for="eFmt">Formato</label><select id="eFmt">${Object.keys(FMT).map(f=>`<option ${f===o.fmt?'selected':''}>${f}</option>`).join('')}</select></div>
    <div class="fld"><label for="eEsc">Escala</label><select id="eEsc"><option value="fit" ${o.esc==='fit'?'selected':''}>Ajustar à folha (sem escala)</option>${ESCALAS.map(e=>`<option value="${e}" ${String(o.esc)===String(e)?'selected':''}>1:${e}</option>`).join('')}</select></div>
    <label class="chk full"><input type="checkbox" id="eQd" ${o.quadro?'checked':''}><span>Incluir uma segunda folha com o quadro de concretagens (caminhões, notas, volumes e resultados dos corpos de prova)</span></label>
    ${S.bgs[bgKey(st)]?`<label class="chk full"><input type="checkbox" id="eBg" ${o.bg?'checked':''}><span>Incluir o mapa em papel por baixo da planta</span></label>`:''}
    <div class="fsec">Carimbo</div>
    <div class="fld full"><label for="eEnd">Endereço da obra</label><input id="eEnd" value="${esc(o.endereco)}" placeholder="Ex.: Av. Exemplo, 100 – Porto Alegre/RS"></div>
    <div class="fld"><label for="eProp">Proprietário</label><input id="eProp" value="${esc(o.proprietario)}"></div>
    <div class="fld"><label for="eExe">Execução</label><input id="eExe" value="${esc(o.execucao)}"></div>
    <div class="fld"><label for="ePrj">Projetista</label><input id="ePrj" value="${esc(o.projetista)}"></div>
    <div class="fld"><label for="eDat">Data</label><input type="date" id="eDat" value="${esc(o.data)}"></div>
    <div class="fld full"><label for="eDes">Desenho</label><input id="eDes" value="${esc(o.desenho)}"></div>
    <div class="fld"><label for="eNum">Número do desenho</label><input id="eNum" value="${esc(o.numero)}"></div>
    <div class="fld"><label for="eRev">Revisão</label><input id="eRev" value="${esc(o.revisao)}"></div>
    <div class="fld full"><label for="eLogo">Logo da empresa ou da obra no carimbo (opcional)</label><input type="file" id="eLogo" accept="image/*">${S.cfg.logo?'<button type="button" class="btn sm ghost" id="eLogoX" style="justify-self:start">Remover logo</button>':''}</div>
    <div class="fsec">Imagem</div>
    <div class="fld"><label for="eDpi">Resolução da imagem</label><select id="eDpi">${[150,200,300].map(d=>`<option value="${d}" ${+o.dpi===d?'selected':''}>${d} dpi</option>`).join('')}</select></div>
    </form>`,
    `<span class="msg" id="eMsg"></span><button class="btn ghost" id="eC">Fechar</button><button class="btn ${kind==='pdf'?'ghost':''}" id="ePng">Baixar imagem (PNG)</button><button class="btn ${kind==='pdf'?'':'ghost'}" id="ePdf">Baixar PDF</button>`);
  setTimeout(()=>{ $('ovlB').scrollTop=0 },60);
  const regOn=()=>!registered&&$('eReg')&&$('eReg').checked;
  function revRowsFor(rv,dt){ const rn=parseInt(rv,10); const rows=revsOf(st.name).filter(r=>isNaN(rn)||(parseInt(r.rev,10)||0)<=rn).map(r=>({rev:r.rev,data:r.data,desc:r.desc}));
    if(regOn()&&rv&&!rows.some(r=>r.rev===rv)) rows.push({rev:rv,data:dt,desc:$('eRegT').value.trim()}); return rows }
  const read=()=>({endereco:$('eEnd').value.trim(),proprietario:$('eProp').value.trim(),execucao:$('eExe').value.trim(),projetista:$('ePrj').value.trim(),desenho:$('eDes').value.trim(),numero:$('eNum').value.trim(),revisao:$('eRev').value.trim(),data:$('eDat').value||today(),
    fmt:$('eFmt').value,esc:$('eEsc').value,quadro:$('eQd').checked,bg:$('eBg')?$('eBg').checked:false,dpi:+$('eDpi').value,legend,legTitle,revRows:revRowsFor($('eRev').value.trim(),$('eDat').value||today())});
  if($('eReg')){ $('eReg').onchange=()=>{ $('eRegD').style.display=$('eReg').checked?'':'none' }; $('eRev').addEventListener('input',()=>{ $('eRegN').textContent='R'+$('eRev').value.trim() }) }
  const prev=()=>{ if(!$('ePrev')) return; const v=read(); const r=buildSheet(st,v,1.6); const msg=$('eMsg'); if(r.err){ msg.textContent=r.err; msg.className='msg err'; return } msg.textContent=v.esc==='fit'?'Escala aproximada 1:'+Math.round(1000/r.scale):''; msg.className='msg';
    const c=$('ePrev'); c.width=r.cv.width; c.height=r.cv.height; c.getContext('2d').drawImage(r.cv,0,0);
    const c2=$('ePrev2'); const q=v.quadro&&nq; c2.hidden=!q; if(q){ const r2=buildQuadro(st,v,1.6); c2.width=r2.cv.width; c2.height=r2.cv.height; c2.getContext('2d').drawImage(r2.cv,0,0) } };
  let pt=null; const sched=()=>{ clearTimeout(pt); pt=setTimeout(prev,180) };
  $('fE').addEventListener('input',sched); $('fE').addEventListener('change',sched);
  $('eLogo').onchange=async ev=>{ const f=ev.target.files[0]; if(!f) return; const old=S.cfg.logo;
    if(Store.kind==='db'&&Store.assets){ try{ const r=await Store.assets.upload(f); S.cfg.logo={asset:r.id,nome:f.name}; if(old&&old.asset) Store.assets.delete(old.asset).catch(()=>{}) }catch(e){ toast('Não foi possível enviar o logo ('+(e&&e.code||'erro')+'). Ele ficará só neste navegador.'); await idbPut('logo',f).catch(()=>{}); S.cfg.logo={local:true,nome:f.name} } }
    else { await idbPut('logo',f).catch(()=>{}); S.cfg.logo={local:true,nome:f.name} }
    await Store.saveCfg(); await loadLogo(); prev() };
  if($('eLogoX')) $('eLogoX').onclick=async()=>{ const old=S.cfg.logo; S.cfg.logo=null; logoImg=null; if(old&&old.asset&&Store.assets) Store.assets.delete(old.asset).catch(()=>{}); idbDel('logo').catch(()=>{}); await Store.saveCfg(); $('eLogoX').remove(); prev() };
  $('eC').onclick=closeSheet;
  const remember=v=>{ S.cfg.carimbo={endereco:v.endereco,proprietario:v.proprietario,execucao:v.execucao,projetista:v.projetista}; S.cfg.pranchas=S.cfg.pranchas||{}; S.cfg.pranchas[bgKey(st)]={desenho:v.desenho,numero:v.numero,revisao:v.revisao,data:v.data}; S.cfg.exp={fmt:v.fmt,esc:v.esc,quadro:v.quadro,bg:v.bg,dpi:v.dpi}; if(!S.readOnly) Store.saveCfg() };
  const go=async kind=>{ let v=read(); const msg=$('eMsg');
    if(regOn()){ if(!v.revisao){ msg.textContent='Informe o número da revisão.'; msg.className='msg err'; return } if(revsOf(st.name).some(r=>r.rev===v.revisao)){ msg.textContent='Já existe a R'+v.revisao+' neste pavimento; use outro número ou desmarque o registro.'; msg.className='msg err'; return }
      msg.textContent='Registrando a R'+v.revisao+'…'; msg.className='msg'; const rr=await emitRev(st.name,v.revisao,v.data,$('eRegT').value.trim()); if(rr){ registered=true; $('eRegBox').hidden=true; v=read() } }
    remember(v); msg.textContent='Gerando…'; msg.className='msg'; await fontsReady(); await sleep(20);
    const [Wmm,Hmm]=FMT[v.fmt]; let dpi=kind==='pdf'?Math.max(200,v.dpi):v.dpi; while((Wmm/25.4*dpi)*(Hmm/25.4*dpi)>15e6&&dpi>90) dpi-=10;
    const r=buildSheet(st,v,dpi/25.4); if(r.err){ msg.textContent=r.err; msg.className='msg err'; return }
    const base='Mapa_de_concretagem_'+st.name.replace(/[^\wÀ-ú]+/g,'_')+'_R'+(v.revisao||'00').replace(/\W+/g,'');
    const r2=v.quadro&&nq?buildQuadro(st,v,dpi/25.4):null;
    if(kind==='png'){ const b=await new Promise(res=>r.cv.toBlob(res,'image/png')); if(!b){ msg.textContent='O navegador não conseguiu gerar a imagem.'; msg.className='msg err'; return } await Store.saveFile(base+'.png',b,'image/png');
      if(r2){ const b2=await new Promise(res=>r2.cv.toBlob(res,'image/png')); if(b2) await Store.saveFile(base+'_quadro.png',b2,'image/png') } }
    else { if(!window.jspdf){ msg.textContent='Carregando o gerador de PDF…'; await libOk('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js') } if(!window.jspdf){ msg.textContent='A biblioteca de PDF não carregou. Verifique a conexão e tente de novo.'; msg.className='msg err'; return }
      const pdf=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:[Wmm,Hmm],compress:true}); pdf.setProperties({title:'Mapa de concretagem – '+st.name,subject:'Mapa de concretagem',creator:'Mapa de Concretagem'});
      pdf.addImage(r.cv,'PNG',0,0,Wmm,Hmm,undefined,'FAST'); if(r2){ pdf.addPage([Wmm,Hmm],'landscape'); pdf.addImage(r2.cv,'PNG',0,0,Wmm,Hmm,undefined,'FAST') } await Store.saveFile(base+'.pdf',pdf.output('blob'),'application/pdf') }
    msg.textContent=(kind==='pdf'?(r2?'PDF com 2 folhas gerado':'PDF gerado'):(r2?'Imagens da planta e do quadro geradas':'Imagem gerada'))+(dpi<v.dpi?' (resolução reduzida para '+dpi+' dpi pelo tamanho da folha)':'')+'.'; };
  $('ePng').onclick=()=>go('png'); $('ePdf').onclick=()=>go('pdf');
  fontsReady().then(prev);
}
async function fontsReady(){ try{ await Promise.all(['600 20px "Source Sans 3"','400 20px "Source Sans 3"','700 20px "Titillium Web"'].map(f=>document.fonts.load(f))) }catch(e){} }
$('bPdf').onclick=()=>exportSheet('pdf'); $('bImg').onclick=()=>exportSheet('png');

/* ======================= modelo IFC: carregar ======================= */
function setLoading(on,name,stage,p){ const L=$('loading'); L.hidden=!on; if(!on) return; if(name) $('ldName').textContent=name; if(stage!=null) $('ldStage').textContent=stage; if(p!=null) $('ldBar').style.width=Math.round(p*100)+'%' }
async function parseIFC(name,buf){
  setLoading(true,name,'Lendo arquivo…',0); await sleep(30);
  let text; try{ text=new TextDecoder('utf-8').decode(buf) }catch(e){ text=new TextDecoder('latin1').decode(buf) }
  if(!/ISO-10303-21/.test(text.slice(0,300))){ setLoading(false); toast(name+' não parece ser um arquivo IFC.'); return null }
  try{ return await IFCReader.readIFC(text,{onProgress:async(st,p)=>{ setLoading(true,null,st+'…',p); await sleep(0) }}) }
  catch(err){ console.error(err); setLoading(false); toast('Não foi possível ler '+name+'. '+(err&&err.message||'')); return null }
}
// bibliotecas e dados pesados: só são baixados quando usados
const LIBS={};
function lib(src){ return LIBS[src]||(LIBS[src]=new Promise((res,rej)=>{ const x=document.createElement('script'); x.src=src; x.onload=res; x.onerror=()=>{ delete LIBS[src]; rej(new Error('não carregou '+src)) }; document.head.appendChild(x) })) }
const libOk=src=>lib(src).catch(e=>console.warn(e));
async function loadDemo(){ if(!window.DEMO_IFC_GZ) await lib(RAIZ+'start.js'); const bin=Uint8Array.from(atob(window.DEMO_IFC_GZ),c=>c.charCodeAt(0)); const buf=await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); return buf }
async function openModel(name,buf,isDemo){ const res=await parseIFC(name,buf); if(!res) return false; S.ifcSrc=isDemo?null:{name,buf}; setupModel(res,name,isDemo); setLoading(false); afterDataChange(true); setView(S.view); return true }
$('bIfc').onclick=()=>{
  const info=S.res?`<dl class="kv"><dt>Modelo atual</dt><dd>${esc(S.modelName)}${S.isDemo?' (exemplo)':''}</dd><dt>Pavimentos</dt><dd>${S.storeys.length}</dd><dt>Elementos</dt><dd>${S.els.length} (${S.els.filter(e=>e.per).length} pilares/blocos)</dd></dl>`:'';
  openSheet('Modelo IFC da estrutura',`${info}${S.isDemo?'<p class="muted"><b>Este é um modelo de exemplo</b> simplificado: vigas com altura padrão de 50 cm e sem escadas, então os volumes estimados são aproximados.</p>':''}<p class="muted">Importe o IFC de estrutura exportado do projeto (TQS, Eberick, Revit…). As áreas desenhadas ficam guardadas em coordenadas do projeto e os pilares pelo nome e GlobalId, então continuam no lugar quando o modelo é atualizado.</p>
    ${Store.kind==='db'?'<p class="muted">O arquivo fica salvo na obra, para toda a equipe e para todas as ferramentas (é compactado antes do envio; limite de 50 MB compactado).</p>':'<p class="muted">O arquivo fica guardado neste navegador.</p>'}
    <div class="fg"><div class="fld full"><label for="ifcF">Arquivo .ifc</label><input type="file" id="ifcF" accept=".ifc"></div></div>`,
    `${(!S.isDemo||!S.res)&&Store.kind!=='db'?'<button class="btn ghost" id="ifcDemo" style="margin-right:auto">Abrir modelo de exemplo</button>':''}<button class="btn ghost" id="ifcC">Fechar</button>`);
  $('ifcC').onclick=closeSheet;
  if($('ifcDemo')) $('ifcDemo').onclick=async()=>{ closeSheet(); await openDemo() };
  $('ifcF').onchange=async ev=>{ const f=ev.target.files[0]; if(!f) return; closeSheet(); await importIfcFile(f) };
};
async function importIfcFile(f){ { const buf=await f.arrayBuffer(); if(!await openModel(f.name,buf,false)) return; S.cfg.semExemplo=false;
    if(Store.kind==='db'){ await salvarModeloNaObra(f,buf) }
    else { idbPut('ifc',{name:f.name,buf}).catch(()=>{}); Store.saveCfg(); toast('Modelo carregado e guardado neste navegador.') } }
}
// online: o modelo é da obra (vale para todas as ferramentas)
async function salvarModeloNaObra(f,buf){
  if(S.readOnly){ toast('O modelo abriu só para você. Quem tem acesso de leitura não pode trocar o modelo da equipe.'); return }
  let gz=null; try{ gz=await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'))).blob() }catch(e){ gz=null }
  const up=gz?new Blob([gz],{type:'application/gzip'}):new Blob([buf],{type:'application/octet-stream'});
  if(up.size>50*1024*1024){ toast('O modelo abriu, mas mesmo compactado passa de 50 MB e não pode ser salvo na obra.',6000); return }
  toast('Enviando o modelo para a obra…',8000);
  let r=null;
  try{ r=await Nuvem.obras.enviarModelo(S.obra.id,up); const old=S.obra.modelo;
    const modelo={asset:r.id,nome:f.name,bytes:f.size,gz:!!gz,em:new Date().toISOString()};
    const gravar=async forcar=>{ S.obra=await Nuvem.obras.trocarModelo(S.obra.id,modelo,forcar?undefined:S.obra.atualizado_em); toast('Modelo salvo na obra: vale para toda a equipe e todas as ferramentas.') };
    try{ await gravar(false) }
    catch(e){ if(e&&e.code!=='conflito') throw e;
      const quem=e.por?Nuvem.pessoas.nome(e.por):'outra pessoa'; if(e.atual) S.obra=e.atual;
      openSheet('Alteração ao mesmo tempo',`<p style="margin-top:0">A obra foi alterada por <b>${esc(quem)}</b> enquanto você estava com a página aberta.</p><p class="muted">Você pode gravar o seu modelo (${esc(f.name)}) como o modelo da obra, ou descartar o seu e recarregar a página com a versão atual.</p>`,
        `<button class="btn ghost" id="cfRec">Descartar o meu e recarregar</button><button class="btn" id="cfGr">Gravar o meu</button>`);
      $('cfRec').onclick=()=>{ Nuvem.obras.apagarArquivo(r.id).catch(()=>{}); location.reload() };
      $('cfGr').onclick=async()=>{ closeSheet(); try{ await gravar(true) }catch(e2){ Store.writeErr(e2) } };
    } }
  catch(e){ if(r) Nuvem.obras.apagarArquivo(r.id).catch(()=>{}); toast('O modelo abriu, mas não foi salvo na obra ('+(e&&e.message||e&&e.code||'erro')+'). Ele ficará só nesta sessão.',7000) }
}
async function openDemo(){ try{ if(await openModel('Modelo de exemplo.ifc',await loadDemo(),true)){
    if(Store.kind==='db'){ toast('Modelo de exemplo aberto só nesta tela. O modelo da obra não foi alterado.',6000); return }
    const old=S.cfg.modelo; S.cfg.modelo=null; S.cfg.semExemplo=false; await Store.saveCfg(); idbDel('ifc').catch(()=>{}); if(old&&old.asset&&Store.assets) Store.assets.delete(old.asset).catch(()=>{}) } }catch(e){ console.error(e); setLoading(false); toast('Não foi possível abrir o modelo de exemplo neste navegador.') } }
$('eIfc').onclick=()=>$('fIfc').click(); $('eDemoM').onclick=openDemo;
$('fIfc').onchange=ev=>{ const f=ev.target.files[0]; ev.target.value=''; if(f) importIfcFile(f) };
views.addEventListener('dragover',ev=>{ if([...ev.dataTransfer.items].some(i=>i.kind==='file')){ev.preventDefault(); views.classList.add('drop')} });
views.addEventListener('dragleave',()=>views.classList.remove('drop'));
views.addEventListener('drop',async ev=>{ ev.preventDefault(); views.classList.remove('drop'); const f=[...ev.dataTransfer.files][0]; if(!f) return; if(/\.ifc$/i.test(f.name)){ if(S.readOnly){roMsg();return} importIfcFile(f) } else if(/\.xlsx?$/i.test(f.name)) importExcel(f); else toast('Arraste um arquivo .ifc ou .xlsx.') });

/* ======================= Excel ======================= */
const XCOLS=['Data','Número da nota fiscal','Série','Vol. (m3)','Local de aplicação','Peças concretadas','FcK de projeto','Qtd. CPs moldados',
  'FcK aos 7 dias (1)','FcK aos 7 dias (2)','Status após 7 dias','FcK aos 28 dias (1)','FcK aos 28 dias (2)','Status após 28 dias','FcK aos 63 dias (1)','FcK aos 63 dias (2)','Status após 63 dias',
  'Pavimento (modelo)','Traço','Slump (cm)','Chegada','Início descarga','Fim descarga','Vol. estimado modelo (m3)','Áreas desenhadas (m²)','Pilares marcados','Outros resultados','Observações','ID concretagem','ID caminhão'];
// terceiro resultado em diante de cada idade: a planilha tem só duas colunas por idade
const outrosRes=t=>AGES.map(a=>{ const r=t.cps&&t.cps[a]&&t.cps[a].on?(t.cps[a].r||[]).slice(2):[]; return r.length?a+' dias: '+r.map(v=>String(v).replace('.',',')).join(' / '):'' }).filter(Boolean).join('; ');
const lerOutros=s=>{ const o={}; for(const m of String(s||'').matchAll(/(\d+) dias: ([\d.,/ ]+)/g)) o[m[1]]=m[2].split('/').map(numBR).filter(v=>v!=null); return o };
// importar nunca troca uma lista maior de resultados por uma menor
function juntarCps(velho,novo){ if(!velho) return novo; const out={}; const soma=c=>AGES.reduce((s,a)=>s+(c[a]&&c[a].on?+c[a].n||0:0),0), igual=soma(velho)===soma(novo);
  for(const a of AGES){ const v=velho[a], n=novo[a]||{on:false,n:2,r:[]}; if(!v){ out[a]=n; continue } const vr=v.r||[], r=n.r.concat(vr.slice(n.r.length));
    out[a]={on:n.on||r.length>0,n:Math.max(igual&&v.on?+v.n||1:n.n,r.length),r} } return out }
async function exportExcelBasic(){
  if(typeof XLSX==='undefined') await libOk('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  if(typeof XLSX==='undefined'){ toast('A biblioteca de Excel não carregou. Verifique a conexão.'); return }
  const rows=[['Obra:',S.cfg.obra||''],['Fornecedor:',S.cfg.fornecedor||''],['Gerado em:',fmtD(today())+' pelo Mapa de Concretagem'],[],XCOLS];
  const cs=S.conc.slice().sort((a,b)=>a.data<b.data?-1:1); const draw=[['ID caminhão','Pavimento','Tipo','Dados (JSON)']];
  for(const c of cs) for(const t of (c.caminhoes||[]).slice().sort((a,b)=>a.ordem-b.ordem)){
    const ag=a=>{ const s=ageState(c,t,a); const cp=t.cps&&t.cps[a]; return [cp&&cp.on?(cp.r[0]??''):'',cp&&cp.on?(cp.r[1]??''):'',s?{ok:'Aprovado',bad:'Reprovado',pend:'Pendente',wait:'Aguardando',semfck:'Sem fck'}[s.st]:''] };
    const ncp=AGES.reduce((s,a)=>s+(t.cps&&t.cps[a]&&t.cps[a].on?(+t.cps[a].n||0):0),0); const v=truckVolume(c,t);
    const pec=t.pecas||[(t.areas||[]).length?'Conforme mapeamento':'',(t.pilares||[]).map(p=>p.nome).join(' - ')].filter(Boolean).join(' - ');
    rows.push([parseD(c.data),t.nf&&/^\d+$/.test(t.nf)?+t.nf:t.nf,'C'+t.ordem,t.vol??'',c.descricao||'',pec,t.fck??'',ncp||'',...ag('7'),...ag('28'),...ag('63'),c.pav||'',t.traco||'',t.slump??'',t.hChegada||'',t.hInicio||'',t.hFim||'',v==null?'':+v.toFixed(2),(t.areas||[]).length?+(t.areas.reduce((s,a)=>s+areaOf(a),0)).toFixed(2):'',(t.pilares||[]).map(p=>p.nome).join(', '),outrosRes(t),[t.obs,c.obs].filter(Boolean).join(' | '),c.id,t.id]);
    for(const a of t.areas||[]) draw.push([t.id,a.pav,'área',JSON.stringify(a.holes&&a.holes.length?{pts:a.pts,holes:a.holes}:a.pts)]);
    for(const p of t.pilares||[]) draw.push([t.id,p.pav,'pilar',JSON.stringify({nome:p.nome,gid:p.gid||''})]);
  }
  const ws=XLSX.utils.aoa_to_sheet(rows,{cellDates:true}); ws['!cols']=XCOLS.map((h,i)=>({wch:i===4||i===5?34:i===0?11:Math.max(10,Math.min(22,h.length+2))}));
  for(let r=5;r<rows.length;r++){ const a=XLSX.utils.encode_cell({r,c:0}); if(ws[a]){ws[a].t='d'; ws[a].z='dd/mm/yyyy'} }
  ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:4,c:0},e:{r:Math.max(4,rows.length-1),c:XCOLS.length-1}})};
  const wd=XLSX.utils.aoa_to_sheet(draw); wd['!cols']=[{wch:22},{wch:16},{wch:8},{wch:80}];
  const pend=[['Caminhão','NF','Data concretagem','Pavimento','Idade (dias)','Vencimento','Dias em atraso']].concat(pendings().map(p=>[truckLabel(p.t),p.t.nf,parseD(p.c.data),p.c.pav,+p.a,parseD(p.due),p.late]));
  const wp=XLSX.utils.aoa_to_sheet(pend,{cellDates:true});
  const info=[['Mapa de Concretagem'],[],['Aba Rastreio: uma linha por caminhão, no mesmo formato da planilha de rastreio, com as três idades de rompimento (7, 28 e 63 dias).'],['Status: "Aprovado" quando o maior resultado do par atinge o fck de projeto; "Pendente" quando a idade de rompimento já passou e o resultado não foi lançado.'],['Aba Desenhos: áreas desenhadas (coordenadas do projeto, em metros) e pilares marcados. Mantenha esta aba para reimportar sem perder o mapeamento.'],['Para atualizar o painel, edite os dados na aba Rastreio e use "Importar Excel". As linhas são reconhecidas pelo ID do caminhão ou pelo número da nota fiscal.']];
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Rastreio'); XLSX.utils.book_append_sheet(wb,wp,'Pendências'); XLSX.utils.book_append_sheet(wb,wd,'Desenhos'); XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(info),'Leia-me');
  const out=XLSX.write(wb,{bookType:'xlsx',type:'array'}); Store.saveFile('Rastreio_concreto_'+today().replace(/-/g,'_')+'.xlsx',new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
}
/* exportação no layout da planilha de rastreio original (mesmo arquivo como molde: logo, estilos, bordas, cores condicionais) */
function loadScript(src){ return new Promise((res,rej)=>{ const x=document.createElement('script'); x.src=src; x.onload=res; x.onerror=rej; document.head.appendChild(x) }) }
const xesc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
const colL=n=>{ let s=''; n++; while(n>0){ const m=(n-1)%26; s=String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26) } return s }; // 0 -> A
const xlSerial=iso=>{ const d=parseD(iso); return Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(1899,11,30))/864e5) };
async function exportExcel(){
  const T=window.XLSX_TPL; if(!T){ exportExcelBasic(); return }
  if(!window.JSZip){ try{ await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js') }catch(e){} }
  if(!window.JSZip){ toast('Não foi possível carregar o gerador do layout original; exportando no formato simples.'); exportExcelBasic(); return }
  try{
    toast('Gerando a planilha…',1500);
    const zip=await JSZip.loadAsync(T.zip,{base64:true});
    const STY={ first:[39,40,40,41,74,74,40,40,62,62,94,111,46,47], mid:[2,3,3,4,64,64,3,3,56,56,38,97,6,7], last:[48,60,60,87,88,88,60,60,89,89,55,98,90,91], single:[81,82,82,83,84,84,82,82,85,85,86,141,142,143] };
    const TXT={first:74,mid:64,last:88,single:84}, NUM={first:41,mid:4,last:87,single:83};
    const EXTRA=[['Pavimento (modelo)',16,'t'],['Traço',30,'t'],['Slump (cm)',10,'n'],['Chegada',10,'t'],['Início descarga',11,'t'],['Fim descarga',11,'t'],['Vol. estimado modelo (m3)',13,'n'],['Áreas desenhadas (m²)',13,'n'],['Pilares marcados',40,'t'],['Outros resultados',22,'t'],['Cor no mapa',11,'t'],['Observações',40,'t'],['ID concretagem',22,'t'],['ID caminhão',22,'t']];
    const X0=18; // coluna S (A=0): R fica como espaço, como na original
    const rows=[], merges=['B2:E5','G3:L3','G4:L4'];
    const cell=(ref,s,v,kind)=>{ if(v==null||v===''){ return `<c r="${ref}" s="${s}"/>` }
      if(kind==='f') return `<c r="${ref}" s="${s}" t="str"><f>${xesc(v.f)}</f><v>${xesc(v.v)}</v></c>`;
      if(kind==='fn') return `<c r="${ref}" s="${s}"><f>${xesc(v.f)}</f><v>${v.v}</v></c>`;
      if(typeof v==='number'&&isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>` };
    const lastCol=X0+EXTRA.length-1, span='2:'+(lastCol+1);
    const rowX=(r,cells,thick)=>rows.push(`<row r="${r}" spans="${span}" ht="16.899999999999999" customHeight="1"${thick?' thickBot="1"':''} x14ac:dyDescent="${thick?'0.25':'0.2'}">${cells.join('')}</row>`);
    // cabeçalho (linhas 1 a 5): igual à original
    rowX(1,[],true);
    rowX(2,[cell('B2',189),cell('C2',190),cell('D2',190),cell('E2',191),cell('F2',15),cell('G2',16),cell('H2',18),cell('I2',18),cell('J2',17),cell('K2',17),cell('L2',19),cell('M2',17),cell('N2',17),cell('O2',20)]);
    const infoRow=(r,lab,val)=>rowX(r,[cell('B'+r,192),cell('C'+r,193),cell('D'+r,193),cell('E'+r,194),cell('F'+r,1,lab),cell('G'+r,188,val),...['H','I','J','K','L'].map(c=>cell(c+r,188)),cell('M'+r,95),cell('N'+r,21),cell('O'+r,22)]);
    infoRow(3,'Obra:',S.cfg.obra||''); infoRow(4,'Fornecedor:',S.cfg.fornecedor||'');
    rowX(5,[cell('B5',195),cell('C5',196),cell('D5',196),cell('E5',197),cell('F5',23),cell('G5',24),cell('H5',26),cell('I5',26),cell('J5',25),cell('K5',25),cell('L5',27),cell('M5',25),cell('N5',25),cell('O5',28)],true);
    // blocos: um cabeçalho para cada par de idades de rompimento (como 28/63 nas fundações e 7/28 na superestrutura)
    const items=[]; for(const c of S.conc.slice().sort((a,b)=>a.data<b.data?-1:a.data>b.data?1:0)){ const ts=(c.caminhoes||[]).slice().sort((a,b)=>(a.ordem||0)-(b.ordem||0));
      for(const t of ts){ const ag=AGES.filter(a=>t.cps&&t.cps[a]&&t.cps[a].on); items.push({c,t,a1:ag[0]||'',a2:ag[1]||''}) } }
    let r=6, curPair=null; const statusRows=[];
    const header=(a1,a2)=>{ const h=r, h2=r+1;
      const lab=a=>a?'FcK aos '+a+' dias':'FcK'; const st=a=>a?'Status após '+a+' dias':'Status';
      rowX(h,[cell('B'+h,182,'Data'),cell('C'+h,178,'Número da nota fiscal'),cell('D'+h,178,'Série'),cell('E'+h,184,'Vol. (m³)'),cell('F'+h,186,'Local de aplicação'),cell('G'+h,176,'Peças concretadas'),cell('H'+h,178,'FcK de projeto'),cell('I'+h,180,'Qtd. CPs moldados'),cell('J'+h,149,lab(a1)),cell('K'+h,150),cell('L'+h,175,st(a1)),cell('M'+h,149,a2?lab(a2):''),cell('N'+h,150),cell('O'+h,175,a2?st(a2):''),
        cell('P'+h,182,a1?'Rompimento '+a1+' dias':''),cell('Q'+h,182,a2?'Rompimento '+a2+' dias':''),...EXTRA.map((x,i)=>cell(colL(X0+i)+h,178,x[0]))]);
      rowX(h2,[cell('B'+h2,183),cell('C'+h2,179),cell('D'+h2,179),cell('E'+h2,185),cell('F'+h2,187),cell('G'+h2,177),cell('H'+h2,179),cell('I'+h2,181),cell('J'+h2,151),cell('K'+h2,152),cell('L'+h2,172),cell('M'+h2,151),cell('N'+h2,152),cell('O'+h2,171),cell('P'+h2,183),cell('Q'+h2,183),...EXTRA.map((x,i)=>cell(colL(X0+i)+h2,179))],true);
      for(const c of ['B','C','D','E','F','G','H','I','L','O','P','Q']) merges.push(c+h+':'+c+h2); merges.push('J'+h+':K'+h2,'M'+h+':N'+h2); EXTRA.forEach((x,i)=>{ const L=colL(X0+i); merges.push(L+h+':'+L+h2) });
      r+=2 };
    for(let i=0;i<items.length;i++){ const it=items[i]; const pair=it.a1+'|'+it.a2;
      if(pair!==curPair){ header(it.a1,it.a2); curPair=pair }
      const prev=items[i-1], next=items[i+1];
      const firstOf=!prev||prev.c.id!==it.c.id||(prev.a1+'|'+prev.a2)!==pair, lastOf=!next||next.c.id!==it.c.id||(next.a1+'|'+next.a2)!==pair;
      const k=firstOf&&lastOf?'single':firstOf?'first':lastOf?'last':'mid'; const sy=STY[k];
      const {c,t}=it; const res=a=>a?((t.cps[a].r)||[]):[]; const r1=res(it.a1), r2=res(it.a2);
      const stat=(rr,a)=>{ if(!a) return '-'; const v=rr.filter(x=>x!=null); if(!v.length) return '-'; if(!(+t.fck>0)) return 'Sem fck'; return Math.max(...v)>=+t.fck?'Aprovado':'Reprovado' };
      const form=(par,rr)=>`IF(COUNT(${par})=0,"-",IF(N(H${r})<=0,"Sem fck",IF(MAX(${[par,...rr.slice(2)].join(',')})>=H${r},"Aprovado","Reprovado")))`;
      const ncp=AGES.reduce((s2,a)=>s2+(t.cps&&t.cps[a]&&t.cps[a].on?(+t.cps[a].n||0):0),0);
      const pec=t.pecas||[(t.areas||[]).length?'Conforme mapeamento':'',(t.pilares||[]).map(p=>p.nome).join(' - ')].filter(Boolean).join(' - ');
      const B=xlSerial(t.data||c.data); const v=truckVolume(c,t);
      const ex=[c.pav||'',t.traco||'',t.slump??'',t.hChegada||'',t.hInicio||'',t.hFim||'',v==null?'':+v.toFixed(2),(t.areas||[]).length?+(t.areas.reduce((s2,a)=>s2+areaOf(a),0)).toFixed(2):'',(t.pilares||[]).map(p=>p.nome).join(', '),outrosRes(t),t.cor||'',[t.obs,c.obs].filter(Boolean).join(' | '),c.id,t.id];
      rowX(r,[cell('B'+r,sy[0],B),cell('C'+r,sy[1],t.nf&&/^\d+$/.test(t.nf)?+t.nf:(t.nf||'')),cell('D'+r,sy[2],'C'+(t.ordem||'')),cell('E'+r,sy[3],t.vol??''),cell('F'+r,sy[4],t.local||c.descricao||''),cell('G'+r,sy[5],pec),cell('H'+r,sy[6],t.fck??''),cell('I'+r,sy[7],ncp||''),
        cell('J'+r,sy[8],r1[0]??''),cell('K'+r,sy[9],r1[1]??''),cell('L'+r,sy[10],{f:form(`J${r}:K${r}`,r1),v:stat(r1,it.a1)},'f'),
        cell('M'+r,sy[11],r2[0]??''),cell('N'+r,sy[12],r2[1]??''),cell('O'+r,sy[13],it.a2?{f:form(`M${r}:N${r}`,r2),v:stat(r2,it.a2)}:'',it.a2?'f':undefined),
        cell('P'+r,29,it.a1?{f:`B${r}+${it.a1}`,v:B+(+it.a1)}:'',it.a1?'fn':undefined),cell('Q'+r,29,it.a2?{f:`B${r}+${it.a2}`,v:B+(+it.a2)}:'',it.a2?'fn':undefined),
        ...EXTRA.map((x,j)=>cell(colL(X0+j)+r,(x[2]==='n'?NUM:TXT)[k],ex[j]))],lastOf);
      if(it.a1&&+t.cps[it.a1].n===1&&r1.length<2) merges.push('J'+r+':K'+r); if(it.a2&&+t.cps[it.a2].n===1&&r2.length<2) merges.push('M'+r+':N'+r);
      statusRows.push(r); r++ }
    if(!items.length) header('7','28');
    const last=Math.max(r-1,7);
    const cols=`<cols><col min="1" max="1" width="3.28515625" style="34"/><col min="2" max="2" width="11.140625" style="29" customWidth="1"/><col min="3" max="3" width="12.85546875" style="30" customWidth="1"/><col min="4" max="4" width="5.85546875" style="30" customWidth="1"/><col min="5" max="5" width="5.85546875" style="31" customWidth="1"/><col min="6" max="6" width="65.85546875" style="32" customWidth="1"/><col min="7" max="7" width="131.5703125" style="32" customWidth="1"/><col min="8" max="8" width="7.85546875" style="30" customWidth="1"/><col min="9" max="9" width="13.140625" style="30" customWidth="1"/><col min="10" max="11" width="5.7109375" style="33" customWidth="1"/><col min="12" max="12" width="12.28515625" style="34" customWidth="1"/><col min="13" max="13" width="5.7109375" style="33" customWidth="1"/><col min="14" max="14" width="5.7109375" style="35" customWidth="1"/><col min="15" max="15" width="13.140625" style="36" customWidth="1"/><col min="16" max="16" width="11.140625" style="29" customWidth="1"/><col min="17" max="17" width="11" style="29" customWidth="1"/><col min="18" max="18" width="3.28515625" style="34"/>`+
      EXTRA.map((x,i)=>`<col min="${X0+i+1}" max="${X0+i+1}" width="${x[1]}" customWidth="1"/>`).join('')+`<col min="${lastCol+2}" max="16384" width="3.28515625" style="34"/></cols>`;
    const cf=T.dcf+`<conditionalFormatting sqref="L8:L${last} O8:O${last}"><cfRule type="containsText" dxfId="11" priority="31" stopIfTrue="1" operator="containsText" text="Reprovado"><formula>NOT(ISERROR(SEARCH("Reprovado",L8)))</formula></cfRule><cfRule type="containsText" dxfId="10" priority="32" stopIfTrue="1" operator="containsText" text="Aprovado"><formula>NOT(ISERROR(SEARCH("Aprovado",L8)))</formula></cfRule></conditionalFormatting>`;
    const tail=T.tail.replace(/<ignoredErrors>.*?<\/ignoredErrors>/s,`<ignoredErrors><ignoredError sqref="L8:Q${last}" unlockedFormula="1"/></ignoredErrors>`);
    const sheet=T.head.replace('__DIM__','B1:'+colL(lastCol)+last)+cols+'<sheetData>'+rows.join('')+'</sheetData>'+`<mergeCells count="${merges.length}">`+merges.map(m=>`<mergeCell ref="${m}"/>`).join('')+'</mergeCells>'+T.mid+cf+tail;
    zip.file('xl/worksheets/sheet1.xml',sheet);
    // abas extras: Pendências, Desenhos (para reimportar sem perder o mapeamento) e Leia-me
    const simpleSheet=(aoa,widths)=>{ const rr=aoa.map((row,i)=>`<row r="${i+1}">`+row.map((v,j)=>{ const ref=colL(j)+(i+1); const s=i===0?' s="178"':''; if(v==null||v==='') return ''; if(typeof v==='number') return `<c r="${ref}"${s}><v>${v}</v></c>`; return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>` }).join('')+'</row>').join('');
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><cols>${(widths||[]).map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rr}</sheetData></worksheet>` };
    const pend=[['Caminhão','NF','Data concretagem','Pavimento','Idade (dias)','Vencimento','Dias em atraso']].concat(pendings().map(q=>[truckLabel(q.t),q.t.nf||'',fmtD(q.c.data),q.c.pav||'',+q.a,fmtD(q.due),q.late]));
    const draw=[['ID caminhão','Pavimento','Tipo','Dados (JSON)']]; for(const c of S.conc) for(const t of c.caminhoes||[]){ for(const a of t.areas||[]) draw.push([t.id,a.pav,'área',JSON.stringify(a.holes&&a.holes.length?{pts:a.pts,holes:a.holes}:a.pts)]); for(const q of t.pilares||[]) draw.push([t.id,q.pav,'pilar',JSON.stringify({nome:q.nome,gid:q.gid||''})]) }
    const info=[['Mapa de Concretagem'],[],['Aba CONCRETO: mesmo layout da planilha de rastreio. Um cabeçalho para cada par de idades de rompimento; Status = "Aprovado" quando o maior resultado do par atinge o fck de projeto.'],['Colunas P e Q: datas de rompimento. Colunas S em diante: campos extras do painel (pavimento do modelo, traço, slump, horários, volume estimado, áreas, pilares, cor e IDs).'],['Aba Desenhos: áreas desenhadas (coordenadas do projeto, em metros) e elementos marcados. Mantenha esta aba para reimportar sem perder o mapeamento.'],['Para atualizar o painel, edite a aba CONCRETO e use "Importar Excel". As linhas são reconhecidas pelo ID do caminhão ou pelo número da nota fiscal.']];
    zip.file('xl/worksheets/sheet2.xml',simpleSheet(pend,[12,16,16,16,12,12,14])); zip.file('xl/worksheets/sheet3.xml',simpleSheet(draw,[24,16,8,120])); zip.file('xl/worksheets/sheet4.xml',simpleSheet(info,[140]));
    let wb=await zip.file('xl/workbook.xml').async('string');
    wb=wb.replace('<sheet name="CONCRETO" sheetId="1" r:id="rId1"/>','<sheet name="CONCRETO" sheetId="1" r:id="rId1"/><sheet name="Pendências" sheetId="2" r:id="rId11"/><sheet name="Desenhos" sheetId="3" r:id="rId12"/><sheet name="Leia-me" sheetId="4" r:id="rId13"/>')
      .replace(/CONCRETO!\$B\$2:\$O\$\d+/,'CONCRETO!$B$2:$O$'+last);
    zip.file('xl/workbook.xml',wb);
    let rel=await zip.file('xl/_rels/workbook.xml.rels').async('string');
    rel=rel.replace('</Relationships>',[11,12,13].map((id,i)=>`<Relationship Id="rId${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+2}.xml"/>`).join('')+'</Relationships>');
    zip.file('xl/_rels/workbook.xml.rels',rel);
    let ct=await zip.file('[Content_Types].xml').async('string');
    ct=ct.replace('</Types>',[2,3,4].map(n=>`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'</Types>');
    zip.file('[Content_Types].xml',ct);
    zip.file('docProps/app.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Excel</Application></Properties>');
    const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',compression:'DEFLATE'});
    Store.saveFile('Rastreio_concreto_'+today().replace(/-/g,'_')+'.xlsx',blob,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }catch(err){ console.error(err); toast('Falha ao montar o layout original ('+(err&&err.message||err)+'); exportando no formato simples.'); exportExcelBasic() }
}
$('bExp').onclick=exportExcel;
function guessPav(text){ const n=norm(text); let m=n.match(/(\d{1,2})\s*(?:o|º|°)?\s*pav/);
  const find=fn=>{ const s=S.storeys.find(fn); return s?s.name:null };
  if(/rooftop|12 o pav|12 pav|cobertura/.test(n)) return find(s=>/cobert|rooftop/.test(norm(s.name)))||'Cobertura';
  if(m){ const k=+m[1]; return find(s=>{const x=norm(s.name).match(/(\d+)/); return x&&+x[1]===k&&!/fund/.test(norm(s.name))})||('Pavimento '+pad(k)) }
  for(const [re,nm] of [[/forro/,'forro'],[/reservat/,'reservat'],[/mesa/,'mesa'],[/terreo/,'terreo'],[/estaca|bloco|cortina|fundac|contencao/,'fund'],[/deck|piscina|floreira/,'deck']]) if(re.test(n)) return find(s=>norm(s.name).includes(nm))||null;
  return null }
/* mapas de concretagem digitalizados (papel/PDF → áreas por caminhão), por data e número do caminhão.
   Só valem se o pavimento existe no modelo carregado e a área cai dentro dele (mesmo prédio). */
function mapAreasFor(data,ordem){ const M=window.MAP_AREAS; if(!M||!S.res||!ordem) return null; const out=[];
  for(const m of M) if(m.data===data){ const st=S.stByName.get(m.pav); const L=m.cam[String(ordem)]; if(!st||!L) continue;
    for(const a of L){ const c=a.pts.reduce((s,p)=>[s[0]+p[0]/a.pts.length,s[1]+p[1]/a.pts.length],[0,0]); const q=abs2m(c); const b=st.bb; const tol=3;
      if(q[0]<b[0]-tol||q[0]>b[2]+tol||q[1]<b[1]-tol||q[1]>b[3]+tol) continue; out.push({pav:m.pav,pts:a.pts,holes:a.holes||[]}) } }
  return out.length?out:null }
async function importExcel(file){
  if(S.readOnly){ if(S.rev) toast('Você está vendo uma revisão. Volte à versão atual para importar.'); else roMsg(); return }
  if(typeof XLSX==='undefined') await libOk('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  if(typeof XLSX==='undefined'){ toast('A biblioteca de Excel não carregou.'); return }
  let wb; try{ wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true}) }catch(e){ toast('Não foi possível ler '+file.name+'.'); return }
  // localizar aba e cabeçalhos (aceita a planilha de rastreio original e a exportada pelo painel)
  const recs=[]; let forn=null;
  for(const sn of wb.SheetNames){ const ws=wb.Sheets[sn]; const A=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:null});
    let H=null, ages=null;
    for(let r=0;r<A.length;r++){ const row=A[r]||[];
      if(row.some(v=>/fornecedor/i.test(String(v||'')))){ const i=row.findIndex(v=>/fornecedor/i.test(String(v||''))); const v=row.slice(i+1).find(x=>x); if(v) forn=String(v).trim() }
      const nrow=row.map(v=>norm(v));
      if(nrow.includes('data')&&nrow.some(v=>v.includes('nota fiscal'))){ H={}; ages=[]; nrow.forEach((v,i)=>{ if(v==='data')H.data=i; else if(v.includes('nota fiscal'))H.nf=i; else if(v==='serie')H.serie=i; else if(/^vol m3?$/.test(v))H.vol=i;   // "m³" vira "m" na comparação
          else if(v.includes('local de aplicacao'))H.local=i; else if(v.includes('pecas concretadas'))H.pecas=i; else if(v.includes('fck de projeto'))H.fck=i; else if(v.includes('qtd cps'))H.ncp=i;
          else if(v.startsWith('pavimento modelo'))H.pav=i; else if(v==='traco')H.traco=i; else if(v.startsWith('slump'))H.slump=i; else if(v==='chegada')H.h1=i; else if(v==='inicio descarga')H.h2=i; else if(v==='fim descarga')H.h3=i; else if(v==='outros resultados')H.outros=i; else if(v==='observacoes')H.obs=i; else if(v==='cor no mapa')H.cor=i; else if(v==='id concretagem')H.cid=i; else if(v==='id caminhao')H.tid=i;
          const m=v.match(/^fck aos (\d+) dias/); if(m&&!ages.some(a=>a.i===i)){ const a=m[1]; const prev=ages.filter(x=>x.a===a); if(prev.length&&prev[0].i2==null&&i===prev[0].i+1) prev[0].i2=i; else if(!prev.length) ages.push({a,i,i2:(nrow[i+1]===''||nrow[i+1]==null||/fck aos/.test(nrow[i+1]))&&!(nrow[i+1]||'').match(/^fck aos (\d+)/)?i+1:null}) } });
        continue }
      if(!H) continue;
      const g=k=>H[k]!=null?row[H[k]]:null; let d=g('data'); const nf=g('nf');
      if(!(d instanceof Date)) { if(typeof d==='number') d=new Date(Math.round((d-25569)*864e5)); else if(typeof d==='string'&&/\d{1,2}\/\d{1,2}\/\d{2,4}/.test(d)){ const [dd,mm,yy]=d.split('/').map(Number); d=new Date(yy<100?2000+yy:yy,mm-1,dd) } else d=null }
      if(!d||isNaN(d)||(nf==null&&g('local')==null)) continue;
      const dI=iso(new Date(d.getTime()+12*36e5));
      const cps={'7':{on:false,n:2,r:[]},'28':{on:false,n:2,r:[]},'63':{on:false,n:2,r:[]}};
      for(const a of ages){ if(!cps[a.a]) continue; const r=[numBR(row[a.i]),a.i2!=null?numBR(row[a.i2]):null].filter(v=>v!=null); cps[a.a]={on:true,n:2,r} }
      { const o=lerOutros(g('outros')); for(const a in o) if(cps[a]&&cps[a].r.length===2) cps[a].r.push(...o[a]) }
      { const tot=numBR(g('ncp')); const on=AGES.filter(a=>cps[a].on); if(tot&&on.length===2){ const n2=Math.floor(tot/2); cps[on[0]].n=Math.max(1,tot-n2); cps[on[1]].n=Math.max(1,n2) } else if(tot&&on.length===1) cps[on[0]].n=Math.max(1,tot) }
      // planilha exportada traz as três idades: liga só as que têm valor ou status
      if(H.tid!=null){ for(const a of AGES){ const ag=ages.find(x=>x.a===a); if(!ag) continue; const st=row[ag.i2!=null?ag.i2+1:ag.i+2]; if(!cps[a].r.length&&!st) cps[a].on=false } }
      const ser=String(g('serie')||'').match(/(\d+)/);
      recs.push({sheet:sn,data:dI,nf:nf==null?'':String(nf).trim(),ordem:ser?+ser[1]:null,vol:numBR(g('vol')),local:g('local')?String(g('local')).trim():'',pecas:g('pecas')?String(g('pecas')).trim():'',fck:numBR(g('fck')),cps,
        pav:g('pav')?String(g('pav')):null,traco:g('traco')||'',cor:/^#[0-9a-f]{6}$/i.test(String(g('cor')||''))?String(g('cor')).toLowerCase():'',slump:numBR(g('slump')),h1:g('h1')||'',h2:g('h2')||'',h3:g('h3')||'',obs:g('obs')||'',cid:g('cid')||null,tid:g('tid')||null});
    }
  }
  // desenhos (planilha exportada)
  const dr=new Map(); const wsD=wb.Sheets['Desenhos']; if(wsD){ for(const r of XLSX.utils.sheet_to_json(wsD,{header:1,raw:true}).slice(1)){ if(!r||!r[0]) continue; let o=dr.get(r[0]); if(!o) dr.set(r[0],o={areas:[],pilares:[]}); try{ const j=JSON.parse(r[3]); if(r[2]==='área') o.areas.push(Array.isArray(j)?{pav:r[1],pts:j}:{pav:r[1],pts:j.pts,holes:j.holes||[]}); else o.pilares.push({nome:j.nome,gid:j.gid||'',pav:r[1]}) }catch(e){} } }
  if(!recs.length){ toast('Não encontrei a tabela de rastreio (cabeçalhos "Data" e "Número da nota fiscal").'); return }
  // montar concretagens
  const byNf=new Map(); for(const c of S.conc) for(const t of c.caminhoes||[]) if(t.nf) byNf.set(String(t.nf),{c,t});
  const groups=new Map();
  for(const r of recs){ const key=r.cid||('d'+r.data); let g=groups.get(key); if(!g) groups.set(key,g={key,data:r.data,cid:r.cid,recs:[]}); g.recs.push(r) }
  const plan=[];
  for(const g of groups.values()){
    const locs={}; g.recs.forEach(r=>{ if(r.local) locs[r.local]=(locs[r.local]||0)+1 }); const desc=Object.entries(locs).sort((a,b)=>b[1]-a[1]).map(x=>x[0])[0]||'';
    const pav=g.recs.find(r=>r.pav)?.pav||guessPav(desc)||'';
    const exist=(g.cid&&concById(g.cid))||S.conc.find(c=>g.recs.some(r=>r.nf&&(c.caminhoes||[]).some(t=>t.nf===r.nf)))||null;
    const c=exist?clone(exist):{id:g.cid||('c-'+g.data+'-'+Math.random().toString(36).slice(2,6)),data:g.data,pav,descricao:desc,fornecedor:forn||S.cfg.fornecedor||'',obs:'',caminhoes:[]};
    delete c._open; let nNew=0,nUpd=0;
    g.recs.forEach((r,i)=>{ let t=(r.tid&&truckById(c,r.tid))||(r.nf&&(c.caminhoes||[]).find(x=>x.nf===r.nf));
      const isNew=!t; if(!t){ t={id:r.tid||('t-'+(r.nf||uid(''))),areas:[],pilares:[]}; c.caminhoes.push(t) }
      Object.assign(t,{ordem:r.ordem||t.ordem||i+1,nf:r.nf||t.nf||'',vol:r.vol??t.vol??null,fck:r.fck??t.fck??null,pecas:r.pecas||t.pecas||'',cps:juntarCps(t.cps,r.cps),data:c.data,traco:r.traco||t.traco||'',slump:r.slump??t.slump??null,hChegada:r.h1||t.hChegada||'',hInicio:r.h2||t.hInicio||'',hFim:r.h3||t.hFim||'',obs:r.obs||t.obs||'',local:r.local}); if(r.cor) t.cor=r.cor;
      const dd=dr.get(t.id); if(dd){ if(dd.areas.length||!(t.areas||[]).length) t.areas=dd.areas; if(dd.pilares.length||!(t.pilares||[]).length) t.pilares=dd.pilares }   // planilha de antes do desenho não apaga o desenho
      else if(isNew){ const pp=(r.pecas.match(/\bP\d+\b/g)||[]); const lp=guessPav((r.local.match(/pilares[^,]*/i)||[''])[0])||c.pav; t.pilares=[...new Set(pp)].map(n=>({nome:n,pav:lp,gid:''}));
        // blocos e estacas citados (B116, E28A): por elemento, se existirem no modelo
        for(const n of new Set(r.pecas.match(/\b[BE]\d+[A-Z]?\b/g)||[])){ const e=pilEl({nome:n,pav:c.pav}); if(e&&!t.pilares.some(q=>pilEl(q)===e)) t.pilares.push({nome:e.label,pav:e.st.name,gid:e.gid}) }
        // vigas e lajes citadas (V13, L5): viram área com o contorno do elemento
        const st=S.stByName.get(c.pav); if(st){ const want=new Set((r.pecas.match(/\b[VL]\d+[A-Z]?\b/g)||[]).map(norm)); if(want.size) t._pendEls=st.drawn.filter(e=>want.has(norm(e.name))||want.has(norm(e.tag))).map(e=>e.gid) } }
      if(!(t.areas||[]).length&&!dd){ const ma=mapAreasFor(c.data,t.ordem); if(ma) t._mapAreas=ma }
      isNew?nNew++:nUpd++ });
    plan.push({c,exist:!!exist,nNew,nUpd,desc,pav:c.pav});
  }
  plan.sort((a,b)=>a.c.data<b.c.data?1:-1);
  const tN=plan.reduce((s,p)=>s+p.nNew,0), tU=plan.reduce((s,p)=>s+p.nUpd,0);
  openSheet('Importar '+file.name,`<p style="margin-top:0">${plan.length} concretagem(ns) · <b>${tN}</b> caminhão(ões) novo(s) · <b>${tU}</b> atualizado(s). Caminhões são reconhecidos pelo número da nota fiscal. Escolha quais concretagens importar.</p>
    <label class="muted" style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><input type="checkbox" id="impAll"> Marcar todas</label>
    <div style="overflow-x:auto"><table class="prev"><thead><tr><th></th><th>Data</th><th>Local de aplicação</th><th>Pavimento</th><th>Cam.</th><th></th></tr></thead><tbody>
    ${plan.map((p,i)=>`<tr><td><input type="checkbox" data-i="${i}" ${p.exist||plan.length<=8?'checked':''} aria-label="Importar ${fmtD(p.c.data)}"></td><td>${fmtDs(p.c.data)}</td><td>${esc(p.desc)}</td><td>${esc(p.pav||'—')}${p.pav&&!S.stByName.get(p.pav)?' <span class="tag">não está no modelo</span>':''}</td><td class="mono">${p.c.caminhoes.length}</td><td>${p.exist?'<span class="tag alt">atualiza</span>':'<span class="tag nova">nova</span>'}</td></tr>`).join('')}</tbody></table></div>`,
    `<span class="msg" id="impMsg"></span><button class="btn ghost" id="impC">Cancelar</button><button class="btn" id="impOk">Importar selecionadas</button>`);
  $('impAll').onchange=()=>$('ovlB').querySelectorAll('[data-i]').forEach(x=>x.checked=$('impAll').checked);
  $('impC').onclick=closeSheet;
  $('impOk').onclick=async()=>{ const sel=[...$('ovlB').querySelectorAll('[data-i]')].filter(x=>x.checked).map(x=>plan[+x.dataset.i]); if(!sel.length){ $('impMsg').textContent='Nenhuma selecionada.'; return }
    $('impOk').disabled=true; $('impMsg').textContent='Importando…'; let ok=0, nEl=0, nMap=0;
    for(const p of sel.slice().sort((a,b)=>a.c.data<b.c.data?-1:1)){
      for(const t of p.c.caminhoes) if(t._mapAreas){ for(const a of t._mapAreas){ const st=S.stByName.get(a.pav); if(!st) continue;
          for(const part of clipNewArea(st,a.pts.map(abs2m),a.pav,(a.holes||[]).map(h=>h.map(abs2m)))){ t.areas.push(Object.assign({pav:a.pav,pts:part.pts.map(m2abs)},part.holes.length?{holes:part.holes.map(h=>h.map(m2abs))}:{})) } }
        if(t._mapAreas.length) nMap++; delete t._mapAreas; delete t._pendEls }
      for(const t of p.c.caminhoes) if(t._pendEls&&t._pendEls.length){ const st=S.stByName.get(p.c.pav);
        for(const gid of t._pendEls){ const e=S.byGid&&S.byGid.get(gid); if(!e||!st) continue; for(const q of elOutline(e)){ for(const part of clipNewArea(st,q.pts,p.c.pav)){ t.areas.push(Object.assign({pav:p.c.pav,pts:part.pts.map(m2abs)},part.holes.length?{holes:part.holes.map(h=>h.map(m2abs))}:{})); nEl++ } } }
        delete t._pendEls }
      if(await Store.saveConc(p.c)) ok++; if(Store.kind==='db') await sleep(60) }
    if(forn&&!S.cfg.fornecedor){S.cfg.fornecedor=forn; Store.saveCfg()}
    closeSheet(); invalidateVol(); afterDataChange(true);
    const nd=sel.reduce((s,p)=>s+p.c.caminhoes.filter(t=>!(t.areas||[]).length&&/mapeamento/i.test(t.pecas||'')).length,0);
    openSheet('Importação concluída',`<p style="margin-top:0"><b>${ok}</b> concretagem(ns) importada(s).${nMap?` <b>${nMap}</b> caminhão(ões) receberam a área desenhada a partir dos mapas de concretagem digitalizados.`:''}${nEl?` ${nEl} viga(s)/laje(s) citada(s) pelo nome foram marcadas automaticamente.`:''}</p>
      ${nd?`<p><b>${nd} caminhão(ões) estão sem área desenhada.</b> Nessas linhas a planilha diz “Conforme mapeamento”: o desenho de onde cada caminhão foi lançado na laje está só no mapa em papel, não na planilha. Só os elementos citados pelo nome (pilares, vigas, lajes, blocos) puderam ser marcados.</p>
      <p class="muted">Para completar: abra a planta do pavimento, use “Mapa em papel” para pôr a foto do mapa por baixo e marque a área de cada caminhão por cima (botão “Desenhar área” na ficha do caminhão).</p>`:''}`,`<button class="btn" id="impDone">Entendi</button>`); $('impDone').onclick=closeSheet };
}

/* ======================= HTML com os dados embutidos ======================= */
async function gzB64(buf){ const z=new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); let o=''; for(let i=0;i<z.length;i+=0x8000) o+=String.fromCharCode.apply(null,z.subarray(i,i+0x8000)); return btoa(o) }
async function gunzipB64(b64){ const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)); return await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }
async function exportHTML(){
  if(!PAGE0){ toast('Não foi possível montar a cópia desta página.'); return }
  const b=$('bHtml'); b.disabled=true; const t0=b.textContent; b.textContent='Montando…';
  try{
    const snap={v:1,salvo:new Date().toISOString(),conc:clone(S.conc),cfg:clone(S.cfg),bgs:{},img:{},model:null};
    delete snap.cfg.modelo; delete snap.cfg.snapFrom;
    for(const [k,bg] of Object.entries(S.bgs)){ const o=clone(bg); delete o.asset; snap.bgs[k]=o; const im=bgImgs.get(k);
      if(im&&im.complete&&im.naturalWidth){ try{ const cv=document.createElement('canvas'); const sc=Math.min(1,2400/im.naturalWidth); cv.width=Math.round(im.naturalWidth*sc); cv.height=Math.round(im.naturalHeight*sc); cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height); snap.img[k]=cv.toDataURL('image/jpeg',.82) }catch(e){} } }
    if(S.res&&S.isDemo) snap.model={demo:true};
    else if(S.res&&S.ifcSrc&&window.CompressionStream) snap.model={name:S.ifcSrc.name,gz:await gzB64(S.ifcSrc.buf)};
    const json=JSON.stringify(snap).replace(/</g,'\\u003c');
    const S1='<scr'+'ipt data-snap>', S2='</scr'+'ipt>';
    const html='<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n'+PAGE0.h+'\n</head><body>\n'+PAGE0.b+'\n'+S1+'window.SNAPSHOT='+json+';'+S2+'\n'+PAGE0.s+'\n</body></html>';
    const nome=(S.cfg.obra?S.cfg.obra.replace(/[^\w\u00C0-\u017F]+/g,'_').slice(0,40)+'_':'')+'Mapa_concretagem_'+today().replace(/-/g,'_')+'.html';
    await Store.saveFile(nome,new Blob([html],{type:'text/html'}),'text/html');
    toast(`HTML gerado com ${S.conc.length} concretagem(ns)${snap.model&&snap.model.gz?', o modelo IFC':''}${Object.keys(snap.img).length?' e '+Object.keys(snap.img).length+' mapa(s) em papel':''}. Abra o arquivo no navegador: tudo já vem preenchido.`,7000);
  }catch(e){ console.error(e); toast('Não foi possível gerar o HTML.') }
  b.disabled=false; b.textContent=t0 }

/* ======================= nome da obra, painel vazio e reset ======================= */
function renderObra(){ const b=$('obraNome'); b.textContent=S.cfg.obra||'Definir nome da obra'; b.style.opacity=S.cfg.obra?'':'.75' }
$('obraNome').onclick=()=>{ if(S.readOnly){roMsg();return}
  openSheet('Obra',`<form class="fg" id="fO" autocomplete="off"><div class="fld full"><label for="oNome">Nome da obra</label><input id="oNome" value="${esc(S.cfg.obra||'')}" placeholder="Ex.: Residencial X · Rua Y, 100"></div>
    <div class="fld full"><label for="oForn">Concreteira padrão</label><input id="oForn" value="${esc(S.cfg.fornecedor||'')}" placeholder="Preenche o fornecedor das novas concretagens"></div></form>`,
    `<button class="btn ghost" id="oC">Cancelar</button><button class="btn" id="oOk">Salvar</button>`);
  $('oC').onclick=closeSheet; $('oOk').onclick=async()=>{ const nome=$('oNome').value.trim(); S.cfg.fornecedor=$('oForn').value.trim();
    if(Store.kind==='db'){ $('oOk').disabled=true;
      if(nome&&nome!==S.obra.nome){ try{ S.obra=await Nuvem.obras.alterar(S.obra.id,{nome},S.obra.atualizado_em); document.title=S.obra.nome+' · Mapa de Concretagem'; toast('Obra renomeada para todas as ferramentas.') }
        catch(e){ if(e&&e.code==='conflito'){ if(e.atual) S.obra=e.atual; toast('A obra foi alterada por '+(e.por?Nuvem.pessoas.nome(e.por):'outra pessoa')+' agora há pouco. Confira o nome e tente de novo.',7000) } else Store.writeErr(e) } }
      S.cfg.obra=S.obra.nome; closeSheet(); renderObra(); await Store.saveCfg(); return }
    S.cfg.obra=nome; closeSheet(); renderObra(); await Store.saveCfg() } };
function showEmpty(){ $('empty').hidden=!!S.res; renderLegend() }
function clearModel(){
  for(const ch of [...world.children]) if(ch!==hiGroup){ world.remove(ch); ch.traverse&&ch.traverse(o=>{ if(o.geometry) o.geometry.dispose(); if(o.material&&o.material!==matEl) o.material.dispose() }) }
  for(const st of S.storeys) if(st.tex) st.tex.dispose();
  hiGroup.clear(); S.res=null; S.modelName=''; S.isDemo=false; S.storeys=[]; S.stById=new Map(); S.stByName=new Map(); S.els=[]; S.byGid=null; S.perByName=null; S.pav=null; P.fitted=null;
  fillPavSelect(); invalidateData(); invalidateVol(); baseKey=''; req3D(); reqPlan();
}
$('bReset').onclick=()=>{
  if(S.readOnly){roMsg();return}
  const nC=S.conc.length, nT=S.conc.reduce((s,c)=>s+(c.caminhoes||[]).length,0), nB=Object.keys(S.bgs).length;
  const db=Store.kind==='db';
  openSheet('Resetar o painel',`<p style="margin-top:0">Isto apaga <b>tudo</b> do Mapa de Concretagem${db?' desta obra para todas as pessoas que o usam':' neste navegador'}:</p>
    <ul style="margin:.4em 0 1em;padding-left:1.2em;line-height:1.6">${db?'':`<li>o modelo IFC carregado${S.res?' ('+esc(S.modelName)+')':''};</li>`}<li>${nC} concretagem(ns) e ${nT} caminhão(ões), com áreas desenhadas, pilares marcados e resultados de rompimento;</li><li>${S.revs.length} revisão(ões) emitida(s);</li><li>${nB} imagem(ns) de mapa em papel${db?'':' e o nome da obra'}.</li></ul>
    ${db?'<p class="muted">O cadastro da obra e o modelo IFC continuam, porque são usados pelas outras ferramentas. Para apagar a obra inteira, use “Excluir” na lista de obras.</p>':''}
    <p class="muted">${db?'Tudo vai para a lixeira por 30 dias: dá para restaurar em Administração → Dados.':'Não dá para desfazer. Se quiser guardar uma cópia, exporte o Excel antes.'}</p>
    <div class="fg"><div class="fld full"><label for="rsTxt">Para confirmar, digite RESETAR</label><input id="rsTxt" autocomplete="off" autocapitalize="characters"></div></div>`,
    `<button class="btn ghost" id="rsExp" style="margin-right:auto">Exportar Excel antes</button><button class="btn ghost" id="rsC">Cancelar</button><button class="btn danger" id="rsOk" disabled>Resetar tudo</button>`);
  $('rsTxt').oninput=()=>{ $('rsOk').disabled=$('rsTxt').value.trim().toUpperCase()!=='RESETAR' };
  $('rsExp').onclick=exportExcel; $('rsC').onclick=closeSheet;
  $('rsOk').onclick=async()=>{ $('rsOk').disabled=true; $('rsOk').textContent='Apagando…'; if(await resetAll()===false){ $('rsOk').disabled=false; $('rsOk').textContent='Resetar tudo'; return } closeSheet(); toast(db?'Mapa de Concretagem desta obra resetado. O conteúdo ficou 30 dias na lixeira.':'Painel resetado. Importe o IFC de estrutura para começar.',6000) };
};
async function resetAll(){
  if(S.mode) endMode(); S.sel=null; S.open.clear(); S.until=null; if(S.rev){ S.rev=null; aplicarRev() }
  const ids=S.conc.map(c=>c.id), bgKeys=Object.keys(S.bgs), revIds=S.revs.map(r=>r.id);
  // online: o banco guarda uma cópia na lixeira e apaga (só administradores); os arquivos ficam até a lixeira esvaziar
  const nv=window.Nuvem; let lixeira=false;
  if(Store.kind==='db'&&nv){ const r=await nv.cliente.rpc('painel_resetar',{p_painel:nv.painel});
    if(!r.error) lixeira=true;
    else if(!/painel_resetar|function|schema cache/i.test(r.error.message||'')){ toast('Não foi possível resetar: '+r.error.message,7000); return false } }
  if(Store.kind==='db'&&!lixeira){
    for(const id of ids){ try{ await Store.db.doc('concretagens/'+id).delete() }catch(e){} }
    for(const id of revIds){ try{ await Store.db.doc('revisoes/'+id).delete() }catch(e){} }
    for(const k of bgKeys){ try{ await Store.db.doc('fundos/'+k).delete() }catch(e){} }
    if(Store.assets){ try{ const l=await Store.assets.list(); for(const a of l.assets){ try{ await Store.assets.delete(a.id) }catch(e){} } }catch(e){} }
  } else if(Store.kind!=='db'){
    try{ localStorage.removeItem(LSK) }catch(e){}
    await idbDel('ifc').catch(()=>{}); for(const k of bgKeys) await idbDel('bg:'+k).catch(()=>{});
  }
  S.conc=[]; S.revs=[]; S.bgs={}; bgImgs.clear(); logoImg=null; S.cfg={obra:'',fornecedor:'',semExemplo:true,carimbo:{},pranchas:{},exp:{}};
  if(Store.kind==='db'){ S.cfg.obra=S.obra.nome; await Store.saveCfg(); renderObra(); afterDataChange(true); return }
  await Store.saveCfg();
  clearModel(); renderObra(); afterDataChange(true); setView('3d'); showEmpty();
}
function themeChanged(){ TK={}; renderer.setClearColor(new THREE.Color(css('--canvas-bg'))); paintAll(); renderList(); renderTower(); renderLegend(); renderDetail(); highlight3D() }
try{ window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',themeChanged) }catch(e){}
new MutationObserver(themeChanged).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>{ baseKey=''; reqPlan() });

/* ======================= exemplo ======================= */
async function loadExample(){ if(S.readOnly){roMsg();return}
  if(!S.res||!S.isDemo){ if(!S.res){ toast('O exemplo usa o modelo de exemplo. Abrindo o modelo…'); await openDemo(); if(!S.res) return } } if(!window.EXAMPLE_DATA) await libOk(RAIZ+'start-concretagem.js'); const ex=clone(window.EXAMPLE_DATA||[]); const d0=addDays(today(),-9);
  for(const c of ex){ if(c.teste){ c.data=d0; c.caminhoes.forEach(t=>t.data=d0) } if(await Store.saveConc(c)===false) break; if(Store.kind==='db') await sleep(60) }
  const c10=S.conc.find(c=>c.pav==='Pavimento 04'&&(c.caminhoes||[]).some(t=>(t.areas||[]).length))||S.conc.find(c=>c.pav&&c.caminhoes&&c.caminhoes.some(t=>(t.areas||[]).length)); if(c10){ S.pav=c10.pav; $('selPav').value=S.pav; applyCut(); S.open.add(c10.id) }
  invalidateVol(); afterDataChange(true); if(S.view==='plan'){fitPlan(); P.fitted=S.pav} toast('Exemplo carregado: 20 concretagens reais da planilha com as áreas dos mapas digitalizados + uma concretagem fictícia (TESTE) para mostrar as pendências.',7000) }

// concretagem encerrada: nas duas versões o mapa fica só para ver, até um administrador reabrir
function encerrou(v){ S.enc=v&&v.em&&!v.reaberta?v:null; S.encDoc=v; encerrada() }   // quem acabou de encerrar não espera o aviso do banco
function encerrada(){ const f=!!S.enc; if(f===!!S.encTravou) return; S.encTravou=f;
  if(f){ S.encLeitor=S.roBase||S.readOnly&&!S.rev; S.roBase=true; if(S.mode) endMode() } else S.roBase=S.semLer||S.encLeitor; if(!S.rev) S.readOnly=S.roBase; if(S.semLer) S.leitor=f||S.encLeitor;
  ['bNewC','bBg','bRev'].forEach(id=>{ const e=$(id); if(e) e.hidden=S.roBase });
  let b=$('encFaixa'); if(!b&&f){ b=document.createElement('div'); b.id='encFaixa'; b.setAttribute('role','status'); b.style.cssText='padding:9px 12px;background:var(--ok-soft);color:var(--ink);font-size:.95rem;text-align:center'; $('views').before(b) }
  if(b){ b.hidden=!f; if(f) b.innerHTML='<b>Concretagem encerrada em '+new Date(S.enc.em).toLocaleDateString('pt-BR')+'</b>, por '+esc(window.Nuvem&&Nuvem.pessoas?Nuvem.pessoas.nome(S.enc.por):'')+'. O mapa está só para consulta.' }
  if(Store.pronto) afterDataChange(false) }
// a página nova (novo/concretagem.js) usa estas partes para encerrar e montar a pasta; a clássica não usa
window.Mapa={S,Store,encerrou,P,AGES,semFiltro(f){ const u=S.until,k=S.color; S.until=null; S.color='truck'; DI=null; try{ return f() }finally{ S.until=u; S.color=k; DI=null } },concForm,invalidateVol,fontsReady,esc,clone,toast,openSheet,closeSheet,select,setView,fitPlan,startDraw,truckForm,concById,truckById,truckLabel,truckStatus,truckColor,ageState,pendings,coverage,colOwner,elVolume,areaOf,tname,sortedConc,tocaPav,trucksOfPav,legendItems,sheetDefaults,buildSheet,buildQuadro,revsOf,lastRev,changedSince,nextRevNum,mudarPav(n){ $('selPav').value=n; $('selPav').onchange() },loadScript,libOk,fmtD,afterDataChange};

/* ======================= início ======================= */
(async function boot(){
  renderLegend(); setLoading(true,'Abrindo o painel','Conectando aos dados…',0.02);
  await (window.NUVEM_PRONTA||Promise.resolve(null));
  // obra Start: termina de preparar (modelo, mapa e concretagens) antes de abrir
  if(window.Nuvem&&window.CargaStart&&Nuvem.obraId===CargaStart.id&&await CargaStart.precisa(Nuvem)){
    try{ await CargaStart.rodar(Nuvem,(t,p)=>setLoading(true,'Preparando a obra Start',t,p)) }
    catch(e){ console.error(e); toast('Não foi possível terminar de preparar a obra Start ('+(e&&e.message||'erro')+'). Recarregue a página para continuar.',9000) } }
  if(await Store.init()===false){
    setLoading(false);
    const naoTem=S.obra===null;
    openSheet(naoTem?'Obra não encontrada':'Não foi possível abrir a obra',naoTem
      ?'<p style="margin-top:0">Esta obra não existe ou foi excluída. Volte para a lista e escolha outra.</p>'
      :'<p style="margin-top:0">Não foi possível ler o cadastro de obras. Confira a conexão e recarregue a página.</p>',
      '<button class="btn ghost" onclick="location.reload()">Recarregar</button><a class="btn" href="index.html?ferramenta=concretagem" style="text-decoration:none">Ver as obras</a>');
    return;
  }
  if(!S.semLer&&!S.enc) S.roBase=S.readOnly; S.cfg.carimbo=S.cfg.carimbo||{}; S.cfg.pranchas=S.cfg.pranchas||{}; S.cfg.exp=S.cfg.exp||{};
  loadLogo();
  if(Store.kind==='db'){ document.title=S.obra.nome+' · Mapa de Concretagem'; $('eDemoM').hidden=true }
  else { $('bObras').href='index.html'; $('bObras').textContent='← Início' }
  $('modeChip').textContent=Store.kind==='db'?(S.semLer?'Sem os dados':'Online'+(S.readOnly?' · leitura':'')):'Dados neste navegador';
  $('modeChip').title=Store.kind==='db'?(S.readOnly?'Você pode ver o painel, mas não pode alterar.':'Tudo que você registra fica salvo online e aparece para quem entrar nesta obra.'):'Os registros ficam neste navegador. Exporte o Excel para guardar uma cópia ou levar para outro computador.';
  renderObra();
  renderList(); renderPend(); setupTimeline();
  let ok=false;
  try{
    const md=Store.modelo();
    if(Store.kind==='db'&&md&&md.asset){ setLoading(true,md.nome,'Baixando modelo…',0.05); const u=await Nuvem.blobUrl(md.asset).catch(e=>{ console.warn(e); return null }); const r=u?await fetch(u):null;
      if(r&&r.ok){ let b=await r.arrayBuffer(); if(md.gz) b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); ok=await openModel(md.nome,b,false) } else toast('Não foi possível baixar o modelo salvo na obra.') }
    if(!ok&&Store.kind!=='db'){ const c=await idbGet('ifc').catch(()=>null); if(c&&c.buf) ok=await openModel(c.name,c.buf,false) }
  }catch(e){ console.warn(e) }
  if(!ok&&Store.kind!=='db'&&!S.cfg.semExemplo){ try{ ok=await openModel('Modelo de exemplo.ifc',await loadDemo(),true) }catch(e){ console.error(e); toast('Não foi possível abrir o modelo de exemplo neste navegador.') } }
  setLoading(false); if(!ok) showEmpty(); else { const pv=new URLSearchParams(location.search).get('pav'); if(pv&&S.stByName.get(pv)) Mapa.mudarPav(pv) }
  for(const k of Object.keys(S.bgs)) loadBgImage(k);
  renderTower(); renderLegend();
})();
window.addEventListener('error',e=>{ console.error(e.error||e.message) });
})();

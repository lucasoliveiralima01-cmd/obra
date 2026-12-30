/* Motor do Mapa de Risco: modelo, planta, 3D, áreas, símbolos, revisões e exportação.
   Usado por risco.html e por novo/risco.html: o mesmo código para as duas versões, que acham na tela os mesmos ids. */
(function(){
'use strict';
/* ======================= utilidades ======================= */
const $=id=>document.getElementById(id);
let TK={}; const css=n=>TK[n]!==undefined?TK[n]:(TK[n]=getComputedStyle(document.documentElement).getPropertyValue(n).trim());
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function toast(t,ms){const el=$('toast'); el.textContent=t; el.hidden=false; clearTimeout(toast.t); toast.t=setTimeout(()=>el.hidden=true,ms||3800)}
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>iso(new Date());
const fmtD=s=>{if(!s) return '—'; const [y,m,d]=s.split('-'); return d+'/'+m+'/'+y};
const f1=v=>v==null||isNaN(v)?'—':(+v).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const f2=v=>v==null||isNaN(v)?'—':(+v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const clone=o=>JSON.parse(JSON.stringify(o));
const TAU=Math.PI*2;
const RAIZ=window.Versao?Versao.raiz:'';   // novo/ usa este mesmo arquivo
const roMsg=()=>toast(S.semLer?'Os dados não carregaram por completo. Recarregue a página para editar.':'Acesso somente leitura.');
const lsGet=(k,d)=>{ try{ const v=localStorage.getItem(k); return v==null?d:JSON.parse(v) }catch(e){ return d } };
const lsSet=(k,v)=>{ try{ localStorage.setItem(k,JSON.stringify(v)) }catch(e){} };

/* ======================= convenção da NR-5 (mapa de riscos) ======================= */
const GR=[
  {k:'fis',n:'Físico',leg:'Físico',c:'#5cb531',t:'#3f8a1c',ex:['Ruído','Vibração','Calor','Frio','Umidade','Radiação solar','Radiação não ionizante (solda)']},
  {k:'qui',n:'Químico',leg:'Químico',c:'#e3141b',t:'#d01016',ex:['Poeira (cimento, cal, areia)','Contato com cimento e argamassa','Produtos químicos (tintas, solventes, aditivos)','Fumos metálicos','Gases','Vapores','Névoas']},
  {k:'bio',n:'Biológico',leg:'Biológico',c:'#6c4a33',t:'#6c4a33',ex:['Vírus, bactérias e fungos','Esgoto e resíduos sanitários','Parasitas','Animais (ratos, pombos)']},
  {k:'erg',n:'Ergonômico',leg:'Ergonômico',c:'#f3d500',t:'#a68a00',ex:['Levantamento e transporte manual de peso','Esforço físico intenso','Postura inadequada','Ritmo excessivo','Jornada prolongada','Monotonia e repetitividade']},
  {k:'aci',n:'Acidentes',leg:'Acidentes',c:'#1736e0',t:'#1736e0',ex:['Eletricidade','Máquinas e equipamentos sem proteção','Ferramentas inadequadas ou defeituosas','Arranjo físico inadequado','Armazenamento inadequado','Queda de materiais','Queda de altura','Atropelamento','Probabilidade de incêndio ou explosão','Piso escorregadio','Animais peçonhentos']}
];
const GBY={}; GR.forEach((g,i)=>{g.i=i; GBY[g.k]=g});
const INT={P:{n:'Pequeno',m:1},M:{n:'Médio',m:1.85},G:{n:'Grande',m:2.6}};
const IORD={P:0,M:1,G:2};
const PRESETS=[
  ['Almoxarifado',[['aci','P','Armazenamento inadequado'],['erg','P','Levantamento e transporte manual de peso'],['qui','P','Produtos químicos (tintas, solventes, aditivos)'],['fis','P','Calor']]],
  ['Depósito de materiais',[['aci','P','Queda de materiais'],['erg','P','Levantamento e transporte manual de peso'],['fis','P','Calor']]],
  ['Ensacados',[['aci','P','Queda de pilhas de sacos'],['erg','P','Levantamento e transporte manual de peso'],['fis','P','Umidade']]],
  ['Armazenamento de tubos',[['aci','P','Queda de materiais'],['erg','P','Levantamento e transporte manual de peso'],['fis','P','Calor']]],
  ['Armazenamento de areia',[['fis','P','Umidade'],['erg','M','Transporte manual com carrinho'],['aci','M','Circulação de caminhão basculante']]],
  ['Área da betoneira',[['fis','P','Ruído e vibração'],['aci','P','Partes móveis sem proteção'],['erg','P','Levantamento e transporte manual de peso'],['qui','G','Poeira e contato com cimento']]],
  ['Área da argamassadeira',[['fis','P','Ruído'],['aci','P','Partes móveis sem proteção'],['erg','P','Levantamento e transporte manual de peso'],['qui','G','Poeira e contato com argamassa']]],
  ['Bomba para contrapiso',[['fis','P','Ruído'],['aci','P','Mangote sob pressão'],['erg','P','Postura inadequada'],['qui','G','Contato com argamassa']]],
  ['Central de carpintaria',[['fis','G','Ruído'],['aci','G','Serra circular sem proteção'],['qui','P','Poeira de madeira'],['erg','M','Postura inadequada']]],
  ['Central de armação',[['aci','M','Pontas de vergalhão e ferramentas'],['erg','M','Levantamento e transporte manual de peso'],['fis','M','Ruído']]],
  ['Área de solda',[['fis','M','Radiação não ionizante (solda)'],['qui','M','Fumos metálicos'],['aci','M','Probabilidade de incêndio ou explosão'],['erg','P','Postura inadequada']]],
  ['Entrada de energia',[['aci','G','Eletricidade']]],
  ['Quadro de distribuição (QGBT)',[['aci','G','Eletricidade']]],
  ['Banheiro',[['aci','P','Piso escorregadio'],['bio','P','Vírus, bactérias e fungos'],['erg','P','Postura inadequada']]],
  ['Alojamento',[['aci','P','Probabilidade de incêndio'],['erg','P','Mobiliário inadequado'],['fis','P','Calor']]],
  ['Refeitório',[['bio','P','Vírus, bactérias e fungos'],['aci','P','Probabilidade de incêndio'],['fis','P','Calor']]],
  ['Sala da segurança',[['aci','P','Arranjo físico inadequado'],['erg','P','Postura inadequada'],['fis','P','Calor']]],
  ['Acesso de pedestres',[['aci','P','Circulação de veículos'],['erg','P','Ritmo excessivo'],['fis','P','Ruído']]],
  ['Circulação e descarga',[['erg','P','Levantamento e transporte manual de peso'],['qui','P','Poeira'],['fis','P','Ruído'],['aci','G','Atropelamento e movimentação de cargas']]],
  ['Elevador cremalheira',[['aci','P','Queda de materiais'],['erg','P','Transporte de carga'],['fis','P','Ruído']]],
  ['Periferia da laje',[['aci','G','Queda de altura'],['aci','M','Queda de materiais'],['fis','P','Radiação solar']]]
];

/* ======================= estado ======================= */
const S={
  res:null, modelName:'', isDemo:false, storeys:[], stById:new Map(), stByName:new Map(), els:[], dim:20,
  areas:[], syms:[], revs:[], cfg:{obra:'', escSimb:1, tituloPos:'abaixo', agrupar:false, carimbo:{}, pranchas:{}, exp:{}}, bgs:{},
  view:'plan', pav:null, cut:true, hide:new Set(), sel:null, mode:null, readOnly:false, lblTmp:null, symTmp:null, rev:null, orto:lsGet('mr_orto',0)
};
// S.sel: {k:'a',id} | {k:'s',id} | {k:'e',el}
// S.mode: {k:'draw',aid|null,pts:[]} | {k:'sympick'} | {k:'sym',t,rot} | {k:'bg'}
// S.rev: id da revisão aberta (somente leitura)
const COLK={areas:'areas',simbolos:'syms',revisoes:'revs'};

/* ======================= armazenamento ======================= */
const LSK='mapa_risco_v1';
const Store={
  kind:'local', db:null, assets:null, downloads:null, unsub:null,
  // leitura que falhou na abertura: a tela fica só para ver, com aviso. Gravar por cima do que não foi lido apagaria os dados
  falta:new Set(),
  leu(q){ this.falta.delete(q); if(this.pronto) this.travar() },
  travar(){ const f=this.falta.size>0; if(f===!!S.semLer) return; S.semLer=f; if(f){ S.leitor=S.readOnly; S.readOnly=true } else S.readOnly=S.leitor
    let b=$('semLer'); if(!b){ b=document.createElement('div'); b.id='semLer'; b.setAttribute('role','alert'); b.style.cssText='position:sticky;top:0;z-index:40;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:center;padding:9px 12px;background:var(--warn-soft);border-bottom:2px solid var(--warn);color:var(--ink);font-size:.92rem;text-align:center'; document.body.prepend(b);
      const em=window.Nuvem&&Nuvem.copiaEm; b.innerHTML='<span>'+(em?'<b>Sem sinal.</b> Este é o mapa guardado neste aparelho em '+new Date(em).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+'. Dá para consultar. Para alterar, espere o sinal voltar.':'<b>Os dados desta obra não carregaram por completo.</b> Não dá para editar até eles abrirem.')+'</span><button class="btn sm" type="button">Tentar de novo</button>'; b.querySelector('button').onclick=()=>location.reload() }
    b.hidden=!f; b.style.display=f?'flex':'none';
    ['bNew','bNewP','bSym','bSug','bBg','bBgM','bRev'].forEach(id=>{ const e=$(id); if(e) e.hidden=f||S.leitor }) },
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
      if(nv.papel==='leitor'){ S.readOnly=true; ['bNew','bNewP','bSym','bSug','bBg','bBgM','bRev','bIfc','eIfc'].forEach(id=>{ const b=document.getElementById(id); if(b) b.hidden=true }); document.querySelector('#empty span').textContent='A Engenharia ainda não importou o modelo da obra.' }
      // a obra (nome e modelo IFC) vem do cadastro de obras, comum a todas as ferramentas
      try{ S.obra=await nv.obras.obter(nv.obraId) }catch(e){ console.error(e); S.obra=undefined }
      if(!S.obra) return false;
      this.falta=new Set(['config','fundos',...Object.keys(COLK)]);
      try{ const c=await db.doc('config/obra').get(); if(c.exists) Object.assign(S.cfg,c.data()); if(!c.copia) this.falta.delete('config') }catch(e){ console.warn('config',e) }
      S.cfg.obra=S.obra.nome;
      try{ const q=await db.collection('fundos').get(); q.docs.forEach(d=>S.bgs[d.id]=d.data()); if(!q.copia) this.falta.delete('fundos') }catch(e){ console.warn('fundos',e) }
      await Promise.all(Object.entries(COLK).map(([col,key])=>new Promise(res=>{let first=true;
        db.collection(col).onSnapshot(snap=>{
          S[key]=snap.docs.map(d=>clone(d.data())); if(this.falta.has(col)&&!snap.copia) this.leu(col);
          if(first){first=false; res()} else afterDataChange();
        },err=>{ toast('A conexão com os dados compartilhados caiu. Recarregue a página.'); if(first){first=false; res()} });
        setTimeout(()=>{ if(first){first=false; res()} },8000);
      })));
      this.pronto=true; this.travar();
    } else {
      this.kind='local';
      try{ const j=JSON.parse(localStorage.getItem(LSK)||'null'); if(j){ S.areas=j.areas||[]; S.syms=j.syms||[]; S.revs=j.revs||[]; Object.assign(S.cfg,j.cfg||{}); S.bgs=j.bgs||{} } }catch(e){}
    }
    S.cfg.carimbo=S.cfg.carimbo||{}; S.cfg.pranchas=S.cfg.pranchas||{}; S.cfg.exp=S.cfg.exp||{}; if(!S.cfg.escSimb) S.cfg.escSimb=1; if(!S.cfg.tituloPos) S.cfg.tituloPos='abaixo';
    return true;
  },
  modelo(){ return this.kind==='db'?(S.obra&&S.obra.modelo):S.cfg.modelo },
  blobUrl(id){ return window.Nuvem?window.Nuvem.blobUrl(id):Promise.reject(new Error('sem banco')) },
  persistLocal(){ try{ localStorage.setItem(LSK,JSON.stringify({areas:S.areas,syms:S.syms,revs:S.revs,cfg:S.cfg,bgs:S.bgs})) }catch(e){ toast('Não foi possível salvar neste navegador (armazenamento cheio ou bloqueado).') } },
  // Salva um item. No modo online confere se outra pessoa salvou o mesmo item
  // depois que esta versão foi aberta; se sim, pergunta o que fazer (ver conflito()).
  // Gravações do mesmo item entram em fila para não se atropelarem.
  fila:{}, minhas:{},
  put(col,o,forcar){ const k=col+'/'+o.id; const p=(this.fila[k]||Promise.resolve()).then(()=>this._put(col,o,forcar));
    this.fila[k]=p.catch(()=>{}); return p },
  async _put(col,o,forcar){ const key=COLK[col], k=col+'/'+o.id;
    o=JSON.parse(JSON.stringify(o,(k,v)=>k&&k[0]==='_'?undefined:v));
    const arr=S[key]; const i=arr.findIndex(x=>x.id===o.id);
    // versão que a pessoa abriu: null = item novo; undefined = item antigo sem data (grava sem conferir)
    let base=i<0?null:(o.atualizado||undefined);
    // versão que esta mesma tela já substituiu: confere contra a última que ela gravou
    const mv=this.minhas[k]; if(base&&mv&&mv.velhas.has(base)) base=mv.ultima;
    o.atualizado=new Date().toISOString(); if(window.Nuvem&&Nuvem.usuario) o.por=Nuvem.usuario.email;
    const antes=i>=0?arr[i]:null; if(i>=0) arr[i]=o; else arr.push(o);
    const gravou=()=>{ const m=this.minhas[k]||(this.minhas[k]={velhas:new Set(),ultima:null}); if(base) m.velhas.add(base); if(m.ultima) m.velhas.add(m.ultima); m.ultima=o.atualizado };
    if(this.kind==='db'){ try{ await this.db.doc(col+'/'+o.id).set(o,forcar?{forcar:true}:{base}); gravou() }
      catch(e){
        if(e&&e.code==='conflito'){ this.conflito(col,o,e); return null }   // null: a tela de conflito já abriu
        // desfaz a mudança local que não foi salva
        const j=S[key].findIndex(x=>x.id===o.id); if(j>=0){ if(antes) S[key][j]=antes; else S[key].splice(j,1) }
        this.writeErr(e); afterDataChange(); return false } }
    else this.persistLocal();
    return true;
  },
  // Outra pessoa salvou o mesmo item: mostra a versão dela e deixa escolher.
  conflito(col,minha,e){ const key=COLK[col]; const nome={areas:'Esta área',simbolos:'Este símbolo',revisoes:'Esta revisão'}[col]||'Este item';
    const arr=S[key]; const j=arr.findIndex(x=>x.id===minha.id);
    if(e.atual){ if(j>=0) arr[j]=clone(e.atual); else arr.push(clone(e.atual)) } else if(j>=0) arr.splice(j,1);
    afterDataChange();
    const quem=e.por?Nuvem.pessoas.nome(e.por):'outra pessoa';
    const hora=e.em?new Date(e.em).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'';
    openSheet('Alteração ao mesmo tempo',`<p style="margin-top:0">${nome} ${e.atual?'foi alterad'+(col==='areas'?'a':'o'):'foi excluíd'+(col==='areas'?'a':'o')} por <b>${esc(quem)}</b>${hora?' às '+hora:''}, enquanto você editava.</p>
      <p class="muted">A tela já mostra a versão de ${esc(quem)}. Você pode manter essa versão ou gravar a sua por cima dela.</p>`,
      `<button class="btn ghost" id="cfMinha">Gravar a minha por cima</button><button class="btn" id="cfDele">Manter a de ${esc(quem)}</button>`);
    $('cfDele').onclick=()=>{ closeSheet(); toast('Mantida a versão de '+quem+'.') };
    $('cfMinha').onclick=async()=>{ $('cfMinha').disabled=true; const o=clone(minha); if(await Store.put(col,o,true)){ closeSheet(); afterDataChange(); toast('Sua versão foi gravada.') } else if($('cfMinha')) $('cfMinha').disabled=false };   // sem sinal: a escolha continua na tela
  },
  async del(col,id){ const key=COLK[col]; const era=S[key].find(x=>x.id===id);
    S[key]=S[key].filter(x=>x.id!==id);
    if(this.kind==='db'){ try{ await this.db.doc(col+'/'+id).delete() }catch(e){ if(era&&!S[key].some(x=>x.id===id)) S[key].push(era); this.writeErr(e); return false } }
    else this.persistLocal();
    delete this.minhas[col+'/'+id]; return true;
  },
  saveArea(a){ return this.put('areas',a) },
  removeArea(id){ return this.del('areas',id) },
  async saveCfg(){ if(S.semLer){ roMsg(); return } if(this.kind==='db'){ try{ await this.db.doc('config/obra').set(clone(S.cfg)) }catch(e){ this.writeErr(e) } } else this.persistLocal() },
  async saveBg(key){ if(S.semLer){ roMsg(); return } const v=S.bgs[key]; if(this.kind==='db'){ try{ if(v) await this.db.doc('fundos/'+key).set(clone(v)); else await this.db.doc('fundos/'+key).delete() }catch(e){ this.writeErr(e) } } else this.persistLocal() },
  writeErr(e){
    const c=e&&e.code;
    if(c==='invalid_argument'||c==='permission_denied'||c==='not_granted'){ S.readOnly=true; toast('Você só tem acesso de leitura a este painel. Peça acesso de edição ao responsável.') }
    else if(c==='quota_exceeded') toast('O espaço de dados do painel acabou. Remova áreas ou imagens antigas.');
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
function idb(){return new Promise((res,rej)=>{let r; try{r=indexedDB.open('mapa_risco',1)}catch(e){rej(e);return} r.onupgradeneeded=()=>{const d=r.result; if(!d.objectStoreNames.contains('f')) d.createObjectStore('f')}; r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error)})}
async function idbPut(k,v){const d=await idb(); return new Promise((res,rej)=>{const t=d.transaction('f','readwrite'); t.objectStore('f').put(v,k); t.oncomplete=res; t.onerror=()=>rej(t.error)})}
async function idbGet(k){const d=await idb(); return new Promise(res=>{const r=d.transaction('f').objectStore('f').get(k); r.onsuccess=()=>res(r.result||null); r.onerror=()=>res(null)})}
async function idbDel(k){const d=await idb(); return new Promise(res=>{const t=d.transaction('f','readwrite'); t.objectStore('f').delete(k); t.oncomplete=res; t.onerror=res})}

/* ======================= geometria ======================= */
const abs2m=p=>[p[0]-S.res.origin[0],p[1]-S.res.origin[1]];
const m2abs=p=>[+(p[0]+S.res.origin[0]).toFixed(3),+(p[1]+S.res.origin[1]).toFixed(3)];
const SLAB=new Set(['IFCSLAB','IFCROOF','IFCSTAIR','IFCSTAIRFLIGHT','IFCRAMP','IFCRAMPFLIGHT']);
const SOLID=new Set(['IFCCOLUMN','IFCWALL','IFCWALLSTANDARDCASE','IFCPILE','IFCFOOTING','IFCCURTAINWALL','IFCCHIMNEY']);
const LINE=new Set(['IFCDOOR','IFCWINDOW','IFCFURNISHINGELEMENT','IFCFURNITURE','IFCRAILING','IFCSANITARYTERMINAL','IFCFLOWTERMINAL','IFCFLOWSEGMENT','IFCFLOWFITTING','IFCCOVERING','IFCTRANSPORTELEMENT','IFCSYSTEMFURNITUREELEMENT']);
const TNAME={IFCCOLUMN:'Pilar',IFCBEAM:'Viga',IFCSLAB:'Laje',IFCSTAIR:'Escada',IFCSTAIRFLIGHT:'Lance de escada',IFCFOOTING:'Bloco/sapata',IFCPILE:'Estaca',IFCWALL:'Parede',IFCWALLSTANDARDCASE:'Parede',IFCRAMP:'Rampa',IFCRAMPFLIGHT:'Lance de rampa',IFCMEMBER:'Membro',IFCPLATE:'Placa',IFCDOOR:'Porta',IFCWINDOW:'Janela',IFCRAILING:'Guarda-corpo',IFCROOF:'Cobertura',IFCFURNISHINGELEMENT:'Mobiliário',IFCBUILDINGELEMENTPROXY:'Elemento'};
const tname=t=>TNAME[t]||String(t||'').replace(/^IFC/,'').toLowerCase();
function setupModel(res,name,isDemo){
  S.res=res; S.modelName=name; S.isDemo=isDemo;
  const sts=res.storeys.slice().sort((a,b)=>a.elev-b.elev);
  const seen={}; S.storeys=sts.map(s=>{let n=String(s.name||'Pavimento').trim(); if(seen[n]){seen[n]++; n+=' ('+seen[n]+')'} else seen[n]=1; return {id:s.id,name:n,elev:s.elev,els:[],bb:null}});
  S.stById=new Map(S.storeys.map(s=>[s.id,s])); S.stByName=new Map(S.storeys.map(s=>[s.name,s]));
  S.els=[];
  for(const e of res.elements){ if(!e.pos) continue; const st=S.stById.get(e.storey)||S.storeys[0]; if(!st) continue;
    e.st=st; e.cat=SLAB.has(e.type)?'slab':SOLID.has(e.type)?'solid':LINE.has(e.type)?'line':'mid'; e.label=e.name||e.tag||tname(e.type); st.els.push(e); S.els.push(e) }
  let dim=0;
  for(const st of S.storeys){ let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,z1=-1e9; for(const e of st.els){x0=Math.min(x0,e.bb[0]);y0=Math.min(y0,e.bb[1]);x1=Math.max(x1,e.bb[3]);y1=Math.max(y1,e.bb[4]);z1=Math.max(z1,e.bb[5])} st.bb=st.els.length?[x0-.5,y0-.5,x1+.5,y1+.5]:[-1,-1,1,1]; st.ztop=st.els.length?z1:st.elev; st.grid=null; st.pp=null; if(st.els.length) dim=Math.max(dim,x1-x0,y1-y0) }
  S.dim=dim||20;
  S.storeys=S.storeys.filter(s=>s.els.length);
  S.stById=new Map(S.storeys.map(s=>[s.id,s])); S.stByName=new Map(S.storeys.map(s=>[s.name,s]));
  S.byGid=new Map(S.els.map(e=>[e.gid,e]));
  $('empty').hidden=true; invalidateData(); build3D(); fillPavSelect();
  if(!S.pav||!S.stByName.get(S.pav)){ const cnt=new Map(); for(const a of S.areas) cnt.set(a.pav,(cnt.get(a.pav)||0)+1); let best=null; for(const s of S.storeys){ const n=cnt.get(s.name)||0; if(n&&(!best||n>best.n)) best={s,n} } S.pav=(best?best.s:(S.storeys.find(s=>/terreo|térreo/i.test(s.name))||S.storeys[0]||{})).name||null }
  $('selPav').value=S.pav||''; applyCut();
}
function geo2(e){
  if(e.g2) return e.g2;
  const p=e.pos; const tris=[]; let any=false;
  for(let pass=0;pass<2&&!any;pass++) for(let i=0;i<p.length;i+=9){
    const ax=p[i],ay=p[i+1],bx=p[i+3],by=p[i+4],cx=p[i+6],cy=p[i+7]; const nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(pass===0?nz>1e-7:Math.abs(nz)>1e-7){tris.push(ax,ay,bx,by,cx,cy); any=true} }
  const path=new Path2D(); for(let i=0;i<tris.length;i+=6){path.moveTo(tris[i],tris[i+1]); path.lineTo(tris[i+2],tris[i+3]); path.lineTo(tris[i+4],tris[i+5]); path.closePath()}
  const cnt=new Map(); const k=(x,y)=>Math.round(x*500)+','+Math.round(y*500);
  for(let i=0;i<tris.length;i+=6){ const v=[[tris[i],tris[i+1]],[tris[i+2],tris[i+3]],[tris[i+4],tris[i+5]]];
    for(let j=0;j<3;j++){ const a=v[j],b=v[(j+1)%3]; const ka=k(a[0],a[1]),kb=k(b[0],b[1]); if(ka===kb) continue; const key=ka<kb?ka+'|'+kb:kb+'|'+ka; const o=cnt.get(key); if(o) o.n++; else cnt.set(key,{n:1,a,b}) } }
  const edge=new Path2D(); const segs=[]; for(const v of cnt.values()) if(v.n===1){edge.moveTo(v.a[0],v.a[1]); edge.lineTo(v.b[0],v.b[1]); segs.push(v.a[0],v.a[1],v.b[0],v.b[1])}
  let vtris=null, vpath=null, vbb=null;
  if(e.voids&&e.voids.length){ vtris=[]; vpath=new Path2D(); vbb=[];
    for(const f of e.voids){ const vt=[]; for(let pass=0;pass<2&&!vt.length;pass++) for(let i=0;i<f.length;i+=9){ const ax=f[i],ay=f[i+1],bx=f[i+3],by=f[i+4],cx=f[i+6],cy=f[i+7]; const nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax); if(pass===0?nz>1e-7:Math.abs(nz)>1e-7){ vt.push(ax,ay,bx,by,cx,cy) } }
      if(!vt.length) continue; let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(let i=0;i<vt.length;i+=2){x0=Math.min(x0,vt[i]);x1=Math.max(x1,vt[i]);y0=Math.min(y0,vt[i+1]);y1=Math.max(y1,vt[i+1])}
      vtris.push(vt); vbb.push([x0,y0,x1,y1]); for(let i=0;i<vt.length;i+=6){ vpath.moveTo(vt[i],vt[i+1]); vpath.lineTo(vt[i+2],vt[i+3]); vpath.lineTo(vt[i+4],vt[i+5]); vpath.closePath() }
      segs.push(x0,y0,x1,y0, x1,y0,x1,y1, x1,y1,x0,y1, x0,y1,x0,y0); edge.rect(x0,y0,x1-x0,y1-y0) }
    if(!vtris.length){vtris=null; vpath=null} }
  e.g2={tris,path,edge,segs,vtris,vbb,vpath}; return e.g2;
}
function inTris(tris,x,y){ for(let i=0;i<tris.length;i+=6){ const ax=tris[i],ay=tris[i+1],bx=tris[i+2],by=tris[i+3],cx=tris[i+4],cy=tris[i+5];
  const d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy); if(Math.abs(d)<1e-12) continue; const l1=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/d, l2=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/d; if(l1>=-1e-6&&l2>=-1e-6&&l1+l2<=1+1e-6) return true } return false }
function inVoid(e,x,y){ const g=geo2(e); if(!g.vtris) return false; for(let i=0;i<g.vtris.length;i++){ const b=g.vbb[i]; if(x<b[0]||x>b[2]||y<b[1]||y>b[3]) continue; if(inTris(g.vtris[i],x,y)) return true } return false }
const inElem=(e,x,y)=>inTris(geo2(e).tris,x,y)&&!inVoid(e,x,y);
function stGrid(st){ if(st.grid) return st.grid; const g=new Map(); for(const e of st.els){ for(let x=Math.floor(e.bb[0]);x<=Math.floor(e.bb[3]);x++) for(let y=Math.floor(e.bb[1]);y<=Math.floor(e.bb[4]);y++){const k=x+','+y; let l=g.get(k); if(!l) g.set(k,l=[]); l.push(e)} } st.grid=g; return g }
function inPoly(pts,x,y){ let c=false; for(let i=0,j=pts.length-1;i<pts.length;j=i++){ const a=pts[i],b=pts[j]; if(((a[1]>y)!==(b[1]>y))&&(x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])) c=!c } return c }
function polyArea(pts){ let a=0; for(let i=0,j=pts.length-1;i<pts.length;j=i++) a+=(pts[j][0]+pts[i][0])*(pts[j][1]-pts[i][1]); return Math.abs(a/2) }
const areaOf=a=>polyArea(a.pts)-(a.holes||[]).reduce((s,h)=>s+polyArea(h),0);
function bboxOf(pts){ let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const p of pts){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1])} return [x0,y0,x1,y1] }
function segDist(x,y,a,b){ const dx=b[0]-a[0],dy=b[1]-a[1]; const l=dx*dx+dy*dy; let t=l?((x-a[0])*dx+(y-a[1])*dy)/l:0; t=Math.max(0,Math.min(1,t)); return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy) }
function labelPoint(pts,holes){ holes=holes||[];
  const [x0,y0,x1,y1]=bboxOf(pts); let best=null; const n=16;
  for(let i=0;i<=n;i++) for(let j=0;j<=n;j++){ const x=x0+(x1-x0)*i/n, y=y0+(y1-y0)*j/n; if(!inPoly(pts,x,y)||holes.some(h=>inPoly(h,x,y))) continue; let d=1e9; for(let k=0,l=pts.length-1;k<pts.length;l=k++) d=Math.min(d,segDist(x,y,pts[l],pts[k])); for(const h of holes) for(let k=0,l=h.length-1;k<h.length;l=k++) d=Math.min(d,segDist(x,y,h[l],h[k])); if(!best||d>best[2]) best=[x,y,d] }
  return best||[(x0+x1)/2,(y0+y1)/2];
}

/* ======================= índice das áreas ======================= */
let DV=0, DI=null;
function invalidateData(){ DI=null; DV++ }
function liveOrRev(key){ if(!S.rev) return S[key]; const r=S.revs.find(x=>x.id===S.rev); if(!r) return S[key]; return S[key].filter(a=>a.pav!==r.pav).concat(r[key]||[]) }
const A_=()=>liveOrRev('areas'), Y_=()=>liveOrRev('syms');
const areaById=id=>A_().find(a=>a.id===id);
function risksOf(a,filter){ let r=(a.riscos||[]).filter(x=>GBY[x.g]&&INT[x.i]); if(filter) r=r.filter(x=>!S.hide.has(x.g)); return r }
function predominant(a){ let best=null; for(const r of risksOf(a)) if(!best||IORD[r.i]>IORD[best.i]) best=r; return best }
function dataIdx(){
  if(DI) return DI; DI={items:new Map(),syms:new Map()};
  if(!S.res) return DI;
  for(const s of Y_()){ if(!SYMBY[s.t]) continue; let l=DI.syms.get(s.pav); if(!l) DI.syms.set(s.pav,l=[]); l.push({s,p:abs2m([s.x,s.y])}) }
  for(const a of A_()){ if(!a.pts||a.pts.length<3) continue; let l=DI.items.get(a.pav); if(!l) DI.items.set(a.pav,l=[]);
    const pts=a.pts.map(abs2m), holes=(a.holes||[]).map(h=>h.map(abs2m)); const path=new Path2D(); for(const r of [pts,...holes]){ r.forEach((q,i)=>i?path.lineTo(q[0],q[1]):path.moveTo(q[0],q[1])); path.closePath() }
    const p=predominant(a); l.push({a,pts,holes,path,bb:bboxOf(pts),color:p?GBY[p.g].c:null,lp:a.lx!=null?abs2m([a.lx,a.ly]):labelPoint(pts,holes)}) }
  return DI;
}
const NOITEMS=[]; const areaItems=pav=>dataIdx().items.get(pav)||NOITEMS;
const areasOfPav=pav=>A_().filter(a=>a.pav===pav).sort((x,y)=>String(x.titulo||'').localeCompare(String(y.titulo||''),'pt-BR'));
const symD=()=>Math.max(.12,Math.min(2,S.dim/140))*(+S.cfg.escSimb||1); // diâmetro do círculo pequeno (m)

/* ======================= rótulo: círculos + título ======================= */
function circlesOf(rs,d){
  if(S.cfg.agrupar){ const by={}; for(const x of rs){ const c=GBY[x.g].c; (by[x.i]=by[x.i]||[]); if(!by[x.i].includes(c)) by[x.i].push(c) } return ['P','M','G'].filter(i=>by[i]).map(i=>({D:d*INT[i].m,cols:by[i]})) }
  return rs.map(x=>({D:d*INT[x.i].m,cols:[GBY[x.g].c]}));
}
function wrapText(ctx,txt,maxW){ const words=String(txt||'').split(/\s+/).filter(Boolean); const lines=[]; let cur='';
  for(const w of words){ const t=cur?cur+' '+w:w; if(cur&&ctx.measureText(t).width>maxW){ lines.push(cur); cur=w } else cur=t } if(cur) lines.push(cur); return lines }
function drawCircle(ctx,x,y,r,cols,ring){
  if(cols.length===1){ ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.fillStyle=cols[0]; ctx.fill() }
  else { const n=cols.length; cols.forEach((c,i)=>{ ctx.beginPath(); ctx.moveTo(x,y); ctx.arc(x,y,r,-Math.PI/2+i*TAU/n,-Math.PI/2+(i+1)*TAU/n); ctx.closePath(); ctx.fillStyle=c; ctx.fill() }) }
  ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.lineWidth=Math.max(.5,r*.07); ctx.strokeStyle=ring; ctx.stroke() }
// desenha o bloco centrado em (cx,cy) em pixels do canvas; dpx = diâmetro do círculo pequeno em px
function drawLabel(ctx,a,cx,cy,dpx,o){
  const rs=risksOf(a,o.filter); const cs=o.ponto?rs.slice().sort((x,y)=>IORD[y.i]-IORD[x.i]).slice(0,1).map(x=>({D:dpx,cols:[GBY[x.g].c]})):circlesOf(rs,dpx); const gap=dpx*.35;
  const rowW=cs.reduce((s,c)=>s+c.D,0)+gap*Math.max(0,cs.length-1); const rowH=cs.length?Math.max(...cs.map(c=>c.D)):0;
  const fs=Math.max(dpx*.62,o.fs||0); ctx.font='600 '+fs+'px "Source Sans 3","Segoe UI",Arial,sans-serif';
  const lines=fs>=2.5&&!o.ponto?wrapText(ctx,a.titulo||'',Math.max(o.larg||dpx*9,rowW)):[]; const lh=fs*1.12; const tH=lines.length*lh; const tW=lines.reduce((m,l)=>Math.max(m,ctx.measureText(l).width),0);
  const sp=(cs.length&&lines.length)?dpx*.32:0; const H=rowH+sp+tH; const W=Math.max(rowW,tW,dpx);
  const top=cy-H/2; const above=S.cfg.tituloPos==='acima';
  const rowY=above?top+tH+sp+rowH/2:top+rowH/2, textY=above?top:top+rowH+sp;
  let x=cx-rowW/2; for(const c of cs){ const r=c.D/2; drawCircle(ctx,x+r,rowY,r,c.cols,o.ring); x+=c.D+gap }
  if(lines.length){ ctx.fillStyle=o.title; ctx.textAlign='center'; ctx.textBaseline='top'; lines.forEach((l,i)=>ctx.fillText(l,cx,textY+i*lh)) }
  return [cx-W/2,top,cx+W/2,top+Math.max(H,dpx)];
}
// estrutura do pavimento (V: s = px por metro, tx/ty em px de CSS, D = fator do canvas)
function stPaths(st){ if(st.pp) return st.pp; const slab=new Path2D(),mid=new Path2D(),solid=new Path2D(),edge=new Path2D(),sedge=new Path2D(),line=new Path2D(),voids=new Path2D(); let hasV=false;
  for(const e of st.els){ const g=geo2(e); if(e.cat==='line'){ line.addPath(g.edge); continue } if(e.cat==='solid'){ solid.addPath(g.path); sedge.addPath(g.edge); continue } (e.cat==='slab'?slab:mid).addPath(g.path); edge.addPath(g.edge); if(g.vpath){ voids.addPath(g.vpath); hasV=true } }
  st.pp={slab,mid,solid,edge,sedge,line,voids:hasV?voids:null}; return st.pp }
function renderStructure(ctx,st,V,pal,bgAlpha){
  const M=[V.D*V.s,0,0,-V.D*V.s,V.D*V.tx,V.D*V.ty]; const pp=stPaths(st); const px=1/(V.D*V.s);
  ctx.save(); ctx.setTransform(...M); ctx.globalAlpha=bgAlpha??1;
  ctx.fillStyle=pal.slab; ctx.fill(pp.slab); ctx.fillStyle=pal.mid; ctx.fill(pp.mid);
  if(pp.voids){ ctx.globalAlpha=1; ctx.fillStyle=pal.bg; ctx.fill(pp.voids); ctx.globalAlpha=bgAlpha??1 }
  ctx.strokeStyle=pal.edge; ctx.lineWidth=pal.lw*px; ctx.stroke(pp.edge); ctx.stroke(pp.line);
  ctx.globalAlpha=1; ctx.fillStyle=pal.solid; ctx.fill(pp.solid); ctx.strokeStyle=pal.solid; ctx.lineWidth=pal.lw*px; ctx.stroke(pp.sedge);
  ctx.restore();
}
function drawBg(ctx,st,V,op){ const bg=S.bgs[bgKey(st)]; const im=bg&&bgImgs.get(bgKey(st)); if(!(bg&&im&&im.complete&&im.naturalWidth)) return false;
  ctx.save(); ctx.setTransform(V.D*V.s,0,0,-V.D*V.s,V.D*V.tx,V.D*V.ty); ctx.translate(bg.cx-S.res.origin[0],bg.cy-S.res.origin[1]); ctx.rotate(-(bg.rot||0)*Math.PI/180); const w=bg.w, h=w*im.naturalHeight/im.naturalWidth; ctx.scale(1,-1); ctx.globalAlpha=op??bg.op??.5; ctx.drawImage(im,-w/2,-h/2,w,h); ctx.restore(); return true }
// áreas + rótulos; devolve as caixas dos rótulos em px de CSS
function drawAreas(ctx,st,V,pal,o){
  const items=areaItems(st.name); if(!items.length) return [];
  const M=[V.D*V.s,0,0,-V.D*V.s,V.D*V.tx,V.D*V.ty]; const px=1/(V.D*V.s);
  ctx.save(); ctx.setTransform(...M); ctx.lineJoin='round';
  if(o.fill) for(const it of items){ ctx.globalAlpha=o.fillA; ctx.fillStyle=(o.fill==='area')?pal.area:(it.color||pal.area); ctx.fill(it.path,'evenodd') }
  ctx.globalAlpha=1; ctx.restore();
  for(const it of items) drawHatch(ctx,it,V,pal,o.hlw||1);
  ctx.save(); ctx.setTransform(...M); ctx.lineJoin='round';
  for(const it of items){ const sel=o.selId===it.a.id; if(sel){ ctx.globalAlpha=.16; ctx.fillStyle=pal.area; ctx.fill(it.path,'evenodd'); ctx.globalAlpha=1 } ctx.strokeStyle=pal.area; ctx.lineWidth=(sel?o.lw*2.6:o.lw)*px; ctx.stroke(it.path) }
  ctx.restore();
  ctx.setTransform(1,0,0,1,0,0);
  const dpx=symD()*V.s*V.D, min=(o.min||0)*V.D; const boxes=[]; if(dpx<1.2&&!min) return boxes;
  for(const it of items){ const lp=(S.lblTmp&&S.lblTmp.id===it.a.id)?S.lblTmp.lp:it.lp; const X=V.D*(lp[0]*V.s+V.tx), Y=V.D*(-lp[1]*V.s+V.ty);
    // o.min (página nova): na tela o círculo pequeno fica entre 14 e 26 px; se nem assim cabe na área, vira um ponto só, com a cor do risco maior
    const aw=(it.bb[2]-it.bb[0])*V.s*V.D, rs=risksOf(it.a,o.filter), un=Math.max(4.6,rs.reduce((s,r)=>s+INT[r.i].m+.35,.3)), ponto=!!min&&(aw/un<min||(it.bb[3]-it.bb[1])*V.s*V.D/4.5<min), d=!min?dpx:ponto?min:Math.max(min,Math.min(dpx,26*V.D));
    const mx=d>dpx?V.D*((it.bb[0]+it.bb[2])/2*V.s+V.tx):0;
    const b=drawLabel(ctx,it.a,d>dpx&&!ponto&&it.a.lx==null&&aw<d*9?mx:X,Y,d,{filter:o.filter,title:pal.title,ring:pal.ring,larg:min?aw*.94:0,ponto,fs:min?14*V.D:0}); boxes.push({id:it.a.id,b:b.map(v=>v/V.D)}) }
  return boxes;
}
function screenPal(){ return {bg:css('--plan-bg'),slab:css('--slab'),mid:css('--beam'),solid:css('--col'),edge:css('--edge'),lw:P.dpr,area:css('--area'),title:css('--area-ink'),ring:css('--ring')} }
const PAPER={bg:'#ffffff',slab:'#eef1f3',mid:'#dde2e6',solid:'#5d6770',edge:'#8a949c',area:'#e07418',title:'#d0650c',ring:'rgba(0,0,0,.35)'};

/* ======================= 3D ======================= */
const views=$('views'), c3d=$('c3d'), cplan=$('cplan');
const renderer=new THREE.WebGLRenderer({canvas:c3d,antialias:true,preserveDrawingBuffer:false});
renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));
const scene=new THREE.Scene(); const cam=new THREE.PerspectiveCamera(38,1,.1,5000);
const ctl=new THREE.OrbitControls(cam,c3d); ctl.enableDamping=true; ctl.dampingFactor=.12; ctl.screenSpacePanning=true;
ctl.mouseButtons={LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.PAN};
scene.add(new THREE.HemisphereLight(0xffffff,0x5d6872,.88)); const dl=new THREE.DirectionalLight(0xffffff,.5); dl.position.set(-40,80,30); scene.add(dl);
const world=new THREE.Group(); world.rotation.x=-Math.PI/2; scene.add(world);
const hiGroup=new THREE.Group(); world.add(hiGroup);
cam.position.set(-40,40,60);
let need3D=true; const req3D=()=>{need3D=true};
ctl.addEventListener('change',req3D);
function resize(){ const r=views.getBoundingClientRect(); if(!r.width||!r.height) return; renderer.setSize(r.width,r.height,false); cam.aspect=r.width/r.height; cam.updateProjectionMatrix(); req3D(); sizePlan(); if(S.view==='plan'&&P.fitted&&P.W&&(!P.fitW||Math.abs(P.fitW-P.W)>2||Math.abs(P.fitH-P.H)>2)&&P.s===P.fitS) fitPlan(); reqPlan() }
new ResizeObserver(resize).observe(views);
requestAnimationFrame(function loop(){ requestAnimationFrame(loop); const moved=ctl.update(); if(S.view==='3d'&&(need3D||moved)){ need3D=false; renderer.setClearColor(new THREE.Color(css('--canvas-bg'))); renderer.render(scene,cam) } if(S.view==='plan'&&needPlan){ needPlan=false; drawPlan() } });
const GREY={IFCSLAB:[.68,.7,.72],IFCBEAM:[.6,.63,.65],IFCCOLUMN:[.52,.55,.58],IFCWALL:[.78,.79,.8],IFCWALLSTANDARDCASE:[.78,.79,.8]};
const matEl=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
function build3D(){
  for(const ch of [...world.children]) if(ch!==hiGroup){ world.remove(ch); ch.traverse&&ch.traverse(o=>{if(o.geometry) o.geometry.dispose()}) }
  for(const st of S.storeys){
    const grp=new THREE.Group(); st.group=grp; world.add(grp);
    st.meshes=[]; const list=st.els; let n=0; for(const e of list) n+=e.pos.length;
    const pos=new Float32Array(n), col=new Float32Array(n); let off=0;
    for(const e of list){ pos.set(e.pos,off); e.vs=off/3; e.vc=e.pos.length/3; off+=e.pos.length; const c=GREY[e.type]||(e.cat==='line'?[.82,.83,.84]:[.64,.66,.68]); for(let v=e.vs;v<e.vs+e.vc;v++){col[v*3]=c[0];col[v*3+1]=c[1];col[v*3+2]=c[2]} }
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const m=new THREE.Mesh(g,matEl); m.userData={st,els:list}; grp.add(m); st.meshes.push(m);
    if(n<1.5e6){ const ed=new THREE.LineSegments(new THREE.EdgesGeometry(g,35),new THREE.LineBasicMaterial({color:0x51606c,transparent:true,opacity:.28})); grp.add(ed) }
    st.lblGroup=new THREE.Group(); grp.add(st.lblGroup);
  }
  paintAll(); applyCut(); fit3D();
}
function build3DLabels(){
  for(const st of S.storeys){ if(!st.lblGroup) continue;
    for(const c of [...st.lblGroup.children]){ st.lblGroup.remove(c); if(c.geometry) c.geometry.dispose(); if(c.material){ if(c.material.map) c.material.map.dispose(); c.material.dispose() } }
    const its=areaItems(st.name); const z=st.elev+0.03;
    for(const it of its){ try{ const sh=new THREE.Shape(it.pts.map(p=>new THREE.Vector2(p[0],p[1]))); sh.holes=it.holes.map(h=>new THREE.Path(h.map(p=>new THREE.Vector2(p[0],p[1]))));
        const hh=it.a.hach&&it.a.hach.p?it.a.hach:null;
        const ms=new THREE.Mesh(new THREE.ShapeGeometry(sh),new THREE.MeshBasicMaterial({color:new THREE.Color(it.color||css('--area')),transparent:true,opacity:hh?.2:.42,side:THREE.DoubleSide,depthWrite:false})); ms.position.z=z; ms.renderOrder=3; st.lblGroup.add(ms);
        if(hh){ const hm=new THREE.Mesh(new THREE.ShapeGeometry(sh),new THREE.MeshBasicMaterial({map:hatchTex(hh,hatchColor(hh,it,{area:css('--area')})),transparent:true,opacity:Math.min(1,(hh.op??.85)+.1),side:THREE.DoubleSide,depthWrite:false})); hm.position.z=z+.008; hm.renderOrder=4; st.lblGroup.add(hm) }
        const ln=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(it.pts.map(p=>new THREE.Vector3(p[0],p[1],z+.01))),new THREE.LineBasicMaterial({color:new THREE.Color(css('--area'))})); st.lblGroup.add(ln) }catch(e){} }
    if(st.name!==S.pav) continue;
    const d=symD(); const R=40; // px por diâmetro pequeno na textura
    for(const it of areaItems(st.name)){
      const cv=document.createElement('canvas'); const ctx=cv.getContext('2d');
      const probe=drawLabelMeasure(it.a,R); cv.width=Math.ceil(probe.w+8); cv.height=Math.ceil(probe.h+8);
      ctx.fillStyle='rgba(255,255,255,.82)'; roundRect(ctx,0,0,cv.width,cv.height,8); ctx.fill();
      drawLabel(ctx,it.a,cv.width/2,cv.height/2,R,{filter:true,title:'#b85a0e',ring:'rgba(0,0,0,.35)'});
      const tex=new THREE.CanvasTexture(cv); tex.minFilter=THREE.LinearFilter;
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true})); sp.renderOrder=8;
      const k=d/R; sp.scale.set(cv.width*k,cv.height*k,1); sp.position.set(it.lp[0],it.lp[1],st.elev+0.4+cv.height*k/2); sp.userData={aid:it.a.id}; st.lblGroup.add(sp) }
    for(const sy of symItems(st.name)){ const u=40; const cv=symCanvas(sy.s,u); const tex=new THREE.CanvasTexture(cv); tex.minFilter=THREE.LinearFilter;
      const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true})); sp.renderOrder=9; const k=symSize()*(+sy.s.esc||1)/(2*u);
      sp.scale.set(cv.width*k,cv.height*k,1); sp.position.set(sy.p[0],sy.p[1],st.elev+0.3+cv.height*k/2); sp.userData={sid:sy.s.id}; st.lblGroup.add(sp) }
  }
  req3D();
}
function drawLabelMeasure(a,R){ const c=document.createElement('canvas').getContext('2d'); const b=drawLabel(c,a,0,0,R,{filter:true,title:'#000',ring:'#000'}); return {w:b[2]-b[0],h:b[3]-b[1]} }
function paintAll(){ invalidateData(); if(!S.res) return; build3DLabels(); req3D(); reqPlan() }
function applyCut(){ const st=S.stByName.get(S.pav); for(const s of S.storeys) if(s.group) s.group.visible=!(S.cut&&st)||s.elev<=st.elev+0.01; req3D() }
function fit3D(){ scene.updateMatrixWorld(true); const b=new THREE.Box3(); for(const s of S.storeys) if(s.group&&s.group.visible) for(const m of s.meshes) b.expandByObject(m); if(b.isEmpty()) return;
  const c=b.getCenter(new THREE.Vector3()), sz=b.getSize(new THREE.Vector3()); const r=Math.max(sz.x,sz.y,sz.z)*.85+2;
  ctl.target.copy(c); cam.position.set(c.x-r*.95,c.y+r*.75,c.z+r*1.05); cam.near=Math.max(.05,r/2000); cam.far=r*30; cam.updateProjectionMatrix(); req3D() }
$('bFit').onclick=fit3D;
$('bCut').onclick=()=>{S.cut=!S.cut; $('bCut').setAttribute('aria-pressed',S.cut); applyCut()};
function highlight3D(){ hiGroup.clear(); const e=S.sel&&S.sel.k==='e'?S.sel.el:null;
  if(e){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(e.pos,3));
    const ed=new THREE.LineSegments(new THREE.EdgesGeometry(g,30),new THREE.LineBasicMaterial({color:new THREE.Color(css('--accent')),depthTest:false})); ed.renderOrder=6; hiGroup.add(ed);
    const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:new THREE.Color(css('--accent')),transparent:true,opacity:.35,depthTest:false,side:THREE.DoubleSide})); m.renderOrder=5; hiGroup.add(m) }
  if(S.sel&&S.sel.k==='a'){ const a=areaById(S.sel.id); const st=a&&S.stByName.get(a.pav); const it=st&&areaItems(st.name).find(i=>i.a.id===a.id);
    if(it){ const z=st.elev+0.05; for(const r of [it.pts,...it.holes]){ const pts=r.concat([r[0]]).map(p=>new THREE.Vector3(p[0],p[1],z)); const ln=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:new THREE.Color(css('--area')),depthTest:false})); ln.renderOrder=7; hiGroup.add(ln) } } }
  req3D() }
const ray=new THREE.Raycaster(); let downAt=null;
const visMeshes=()=>{ const m=[]; for(const s of S.storeys) if(s.group&&s.group.visible) m.push(...s.meshes); return m };
let zp=null;
const wheelDelta=ev=>{ let d=ev.deltaY*(ev.deltaMode===1?33:ev.deltaMode===2?400:1); return Math.max(-120,Math.min(120,d)) };
views.addEventListener('wheel',ev=>{ if(ev.target!==c3d) return; ev.preventDefault(); ev.stopPropagation();
  const r=c3d.getBoundingClientRect(); const k=Math.exp(wheelDelta(ev)*(ev.ctrlKey?0.006:0.0013));
  const now=performance.now(); let Pp=null;
  if(zp&&now-zp.t<250&&Math.hypot(zp.x-ev.clientX,zp.y-ev.clientY)<4) Pp=zp.p;
  else { ray.setFromCamera(new THREE.Vector2(((ev.clientX-r.left)/r.width)*2-1,-((ev.clientY-r.top)/r.height)*2+1),cam); const h=ray.intersectObjects(visMeshes(),false)[0];
    if(h) Pp=h.point.clone(); else { const n=cam.getWorldDirection(new THREE.Vector3()); Pp=ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n,ctl.target),new THREE.Vector3()) } }
  if(!Pp) return; zp={t:now,x:ev.clientX,y:ev.clientY,p:Pp};
  if(k<1&&cam.position.distanceTo(Pp)<.4) return;
  cam.position.sub(Pp).multiplyScalar(k).add(Pp); ctl.target.sub(Pp).multiplyScalar(k).add(Pp); req3D() },{capture:true,passive:false});
c3d.addEventListener('mousedown',ev=>{ if(ev.button===1) ev.preventDefault() });
c3d.addEventListener('auxclick',ev=>{ if(ev.button===1&&ev.detail>=2) fit3D() });
c3d.addEventListener('pointerdown',ev=>{downAt=[ev.clientX,ev.clientY]});
c3d.addEventListener('pointerup',ev=>{ if(!downAt||ev.button!==0) {downAt=null; return} const d=Math.hypot(ev.clientX-downAt[0],ev.clientY-downAt[1]); downAt=null; if(d>6) return; pick3D(ev) });
function pick3D(ev){
  const r=c3d.getBoundingClientRect(); const m=new THREE.Vector2(((ev.clientX-r.left)/r.width)*2-1,-((ev.clientY-r.top)/r.height)*2+1);
  ray.setFromCamera(m,cam);
  const st0=S.stByName.get(S.pav); if(st0&&st0.lblGroup&&st0.lblGroup.children.length){ const h=ray.intersectObjects(st0.lblGroup.children.filter(o=>o.isSprite),false)[0]; if(h){ const ud=h.object.userData; if(ud.sid){ select({k:'s',id:ud.sid}); return } if(ud.aid){ select({k:'a',id:ud.aid}); return } } }
  const hit=ray.intersectObjects(visMeshes(),false)[0]; if(!hit){ select(null); return }
  const md=hit.object.userData; const vi=hit.faceIndex*3; const e=md.els.find(x=>vi>=x.vs&&vi<x.vs+x.vc); if(!e) return;
  if(S.pav!==e.st.name){ S.pav=e.st.name; $('selPav').value=S.pav; applyCut(); build3DLabels(); renderSide() }
  const lp=world.worldToLocal(hit.point.clone());
  for(const it of areaItems(e.st.name)) if(inPoly(it.pts,lp.x,lp.y)&&!it.holes.some(h=>inPoly(h,lp.x,lp.y))){ select({k:'a',id:it.a.id}); return }
  select({k:'e',el:e});
}

/* ======================= planta ======================= */
const P={s:20,tx:0,ty:0,dpr:1,W:0,H:0,lastMove:0}; let needPlan=true; const reqPlan=()=>{needPlan=true};
function sizePlan(){ const r=views.getBoundingClientRect(); P.dpr=Math.min(2,window.devicePixelRatio||1); P.W=r.width; P.H=r.height; cplan.width=Math.max(1,Math.round(r.width*P.dpr)); cplan.height=Math.max(1,Math.round(r.height*P.dpr)) }
function planBB(st){ let [x0,y0,x1,y1]=st.bb; for(const it of areaItems(st.name)){ x0=Math.min(x0,it.bb[0]); y0=Math.min(y0,it.bb[1]); x1=Math.max(x1,it.bb[2]); y1=Math.max(y1,it.bb[3]) } const h=symSize(); for(const it of symItems(st.name)){ x0=Math.min(x0,it.p[0]-h); y0=Math.min(y0,it.p[1]-h); x1=Math.max(x1,it.p[0]+h); y1=Math.max(y1,it.p[1]+h) } return [x0,y0,x1,y1] }
function fitPlan(){ const st=S.stByName.get(S.pav); if(!st||!P.W) return; const [x0,y0,x1,y1]=planBB(st); const w=x1-x0, h=y1-y0; const padB=64;
  P.s=Math.min((P.W-32)/w,(P.H-padB-32)/h); P.fitS=P.s; P.fitW=P.W; P.fitH=P.H; P.tx=P.W/2-(x0+w/2)*P.s; P.ty=(P.H-padB)/2+16+(y0+h/2)*P.s; P.fitted=S.pav; reqPlan() }
const toM=(px,py)=>[(px-P.tx)/P.s,-(py-P.ty)/P.s];
const toS=(x,y)=>[x*P.s+P.tx,-y*P.s+P.ty];
const baseCv=document.createElement('canvas'); let baseKey='', baseView=null, settleT=null;
let LBOX=[];
function drawPlan(){
  const ctx=cplan.getContext('2d'); const st=S.stByName.get(S.pav); const D=P.dpr;
  const fixed=[S.pav,cplan.width,cplan.height,TKV,st?JSON.stringify(S.bgs[bgKey(st)]||0)+((bgImgs.get(bgKey(st))||{}).naturalWidth||0):''].join('|');
  const moving=performance.now()-P.lastMove<160;
  ctx.setTransform(1,0,0,1,0,0);
  if(moving&&baseView&&baseView.fixed===fixed&&P.s/baseView.s<6&&P.s/baseView.s>1/6){
    const k=P.s/baseView.s; ctx.fillStyle=css('--plan-bg'); ctx.fillRect(0,0,cplan.width,cplan.height);
    ctx.setTransform(k,0,0,k,D*(P.tx-baseView.tx*k),D*(P.ty-baseView.ty*k)); ctx.drawImage(baseCv,0,0);
    clearTimeout(settleT); settleT=setTimeout(reqPlan,170);
  } else {
    const key=fixed+'|'+P.s+'|'+P.tx+'|'+P.ty;
    if(key!==baseKey){ renderBase(st); baseKey=key; baseView={s:P.s,tx:P.tx,ty:P.ty,fixed} }
    ctx.drawImage(baseCv,0,0);
  }
  ctx.setTransform(1,0,0,1,0,0);
  const V={s:P.s,tx:P.tx,ty:P.ty,D};
  LBOX=st?drawAreas(ctx,st,V,screenPal(),{fill:'area',fillA:.07,lw:1.6*P.dpr,hlw:P.dpr,filter:true,min:window.MAPA_MIN,selId:S.sel&&S.sel.k==='a'?S.sel.id:null}):[];
  SBOX=st?drawSyms(ctx,st,V,css('--ink'),{selId:S.sel&&S.sel.k==='s'?S.sel.id:null,selC:css('--accent')}):[];
  if(st&&S.sel&&S.sel.k==='e'&&S.sel.el.st===st){ ctx.save(); ctx.setTransform(D*P.s,0,0,-D*P.s,D*P.tx,D*P.ty); ctx.strokeStyle=css('--accent'); ctx.lineWidth=3/P.s; ctx.stroke(geo2(S.sel.el).edge); ctx.restore() }
  drawOverlay(ctx);
}
let TKV=0;
function renderBase(st){
  if(baseCv.width!==cplan.width||baseCv.height!==cplan.height){baseCv.width=cplan.width; baseCv.height=cplan.height}
  const ctx=baseCv.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle=css('--plan-bg'); ctx.fillRect(0,0,baseCv.width,baseCv.height);
  if(!st) return; const V={s:P.s,tx:P.tx,ty:P.ty,D:P.dpr};
  const hasBg=drawBg(ctx,st,V);
  renderStructure(ctx,st,V,screenPal(),hasBg?.55:1);
}
function drawOverlay(ctx){
  const D=P.dpr; ctx.setTransform(D,0,0,D,0,0);
  // escala gráfica
  if(S.res&&window.innerWidth>=640){ const len=niceLen(80/P.s); const lw=len*P.s; ctx.fillStyle=css('--muted'); ctx.strokeStyle=css('--muted'); ctx.lineWidth=1.5; const bx=P.W-lw-16, by=P.H-14;
    ctx.beginPath(); ctx.moveTo(bx,by-4); ctx.lineTo(bx,by); ctx.lineTo(bx+lw,by); ctx.lineTo(bx+lw,by-4); ctx.stroke(); ctx.font='500 11px "IBM Plex Mono",monospace'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(len+' m',bx+lw/2,by-10) }
  // pendências de segurança abertas neste pavimento (marcadas na planta pelo painel de Pendências)
  SEGHIT=[]; if(S.res&&!S.rev) for(const p of SEGP){ if(!p.ponto||p.ponto.pav!==S.pav) continue; const s=toS(p.ponto.x-S.res.origin[0],p.ponto.y-S.res.origin[1]);
    ctx.save(); ctx.translate(s[0],s[1]); ctx.beginPath(); ctx.moveTo(0,-15); ctx.lineTo(13,8); ctx.lineTo(-13,8); ctx.closePath(); ctx.fillStyle='#f3d500'; ctx.fill(); ctx.lineWidth=2; ctx.strokeStyle='#c23b2f'; ctx.stroke();
    ctx.fillStyle='#14222e'; ctx.font='700 13px "Titillium Web",sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('!',0,1);
    if(p.numero){ ctx.font='600 10px "IBM Plex Mono",monospace'; ctx.fillStyle='#c23b2f'; ctx.fillText('#'+p.numero,0,18) } ctx.restore(); SEGHIT.push({x:s[0],y:s[1],p}) }
  const m=S.mode; if(!m) return;
  if(m.k==='sym'&&m.hover){ const s=toS(m.hover[0],m.hover[1]); ctx.globalAlpha=.6; drawSym(ctx,{t:m.t,rot:m.rot,txt:(SYMBY[m.t]||{}).txt||''},s[0],s[1],Math.max(6,symSize()*P.s/2),css('--ink')); ctx.globalAlpha=1; return }
  if(m.k!=='draw') return; const col=css('--area');
  if(m.hover&&m.snap){ const s=toS(m.hover[0],m.hover[1]); ctx.strokeStyle=css('--ink'); ctx.lineWidth=2; ctx.strokeRect(s[0]-6,s[1]-6,12,12) }
  if(!m.pts.length) return;
  const L=m.pts[m.pts.length-1], a=toS(L[0],L[1]);
  if(m.ortho&&m.dir){ ctx.save(); ctx.setLineDash([6,5]); ctx.strokeStyle=css('--accent'); ctx.globalAlpha=.7; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(a[0],a[1]); ctx.lineTo(a[0]+m.dir[0]*5000,a[1]-m.dir[1]*5000); ctx.stroke(); ctx.restore() }
  if(m.align&&m.hover){ const q=toS(m.align[0],m.align[1]), h=toS(m.hover[0],m.hover[1]); ctx.save(); ctx.setLineDash([3,4]); ctx.strokeStyle=css('--ink'); ctx.globalAlpha=.55; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(q[0],q[1]); ctx.lineTo(h[0],h[1]); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(q[0]-4,q[1]-4); ctx.lineTo(q[0]+4,q[1]+4); ctx.moveTo(q[0]+4,q[1]-4); ctx.lineTo(q[0]-4,q[1]+4); ctx.stroke(); ctx.restore() }
  ctx.strokeStyle=col; ctx.fillStyle=col; ctx.lineWidth=2.5; ctx.beginPath(); m.pts.forEach((p,i)=>{const s=toS(p[0],p[1]); i?ctx.lineTo(s[0],s[1]):ctx.moveTo(s[0],s[1])}); if(m.hover){const s=toS(m.hover[0],m.hover[1]); ctx.lineTo(s[0],s[1])} ctx.stroke();
  ctx.globalAlpha=.18; ctx.fill(); ctx.globalAlpha=1;
  m.pts.forEach((p,i)=>{const s=toS(p[0],p[1]); ctx.beginPath(); ctx.arc(s[0],s[1],i===0?7:4.5,0,TAU); ctx.fillStyle=i===0?'#fff':col; ctx.fill(); ctx.strokeStyle=col; ctx.lineWidth=2; ctx.stroke()});
  if(m.hover){ const h=toS(m.hover[0],m.hover[1]); const len=Math.hypot(m.hover[0]-L[0],m.hover[1]-L[1]); if(len>1e-3){ let deg=Math.atan2(m.hover[1]-L[1],m.hover[0]-L[0])*180/Math.PI; if(deg<0) deg+=360;
    const txt=f2(len)+' m · '+Math.round(deg)%360+'°'; ctx.font='600 11px "IBM Plex Mono",monospace'; const tw=ctx.measureText(txt).width+12; const x=(a[0]+h[0])/2+10, y=(a[1]+h[1])/2-22;
    ctx.fillStyle=css('--ink'); roundRect(ctx,x,y,tw,18,4); ctx.fill(); ctx.fillStyle=css('--panel'); ctx.textAlign='left'; ctx.textBaseline='middle'; ctx.fillText(txt,x+6,y+9.5) } }
}
function niceLen(v){ const p=Math.pow(10,Math.floor(Math.log10(v))); for(const k of [1,2,5,10]) if(k*p>=v) return k*p; return 10*p }
function roundRect(c,x,y,w,h,r){ c.beginPath(); c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r); c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath() }

/* interação na planta */
const ptrs=new Map(); let gest=null, tapStart=null, hoverEv=null, hoverRaf=0;
const lblAt=(x,y)=>{ for(let i=LBOX.length-1;i>=0;i--){ const b=LBOX[i].b; if(x>=b[0]-3&&x<=b[2]+3&&y>=b[1]-3&&y<=b[3]+3) return LBOX[i].id } return null };
cplan.addEventListener('pointerdown',ev=>{ if(ev.button===1) ev.preventDefault(); cplan.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId,[ev.offsetX,ev.offsetY]);
  if(ev.pointerType==='mouse'&&(ev.button===1||ev.button===2)){ tapStart=null; startGesture(); return }
  if(ptrs.size===2){ tapStart=null; startGesture(); return }
  tapStart={x:ev.offsetX,y:ev.offsetY,t:Date.now(),btn:ev.button};
  if(S.mode&&S.mode.k==='bg'&&ev.button===0){ gest={bgMove:true,x:ev.offsetX,y:ev.offsetY}; return }
  if(!S.mode&&ev.button===0&&!S.readOnly&&!S.rev){ const sid=symAt(ev.offsetX,ev.offsetY); if(sid){ const it=symItems(S.pav).find(i=>i.s.id===sid); if(it){ gest={sym:sid,x:ev.offsetX,y:ev.offsetY,p0:it.p.slice(),moved:false}; return } } }
  if(!S.mode&&ev.button===0&&!S.readOnly&&!S.rev){ const id=lblAt(ev.offsetX,ev.offsetY); if(id){ const it=areaItems(S.pav).find(i=>i.a.id===id); if(it){ gest={label:id,x:ev.offsetX,y:ev.offsetY,lp0:it.lp.slice(),moved:false}; return } } }
  startGesture();
});
function dropPtr(id){ ptrs.delete(id); if(!ptrs.size){ gest=null; tapStart=null } else startGesture() }
cplan.addEventListener('pointermove',ev=>{
  if(ev.pointerType==='mouse'&&ptrs.has(ev.pointerId)&&ev.buttons===0){ dropPtr(ev.pointerId) }
  if(ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId,[ev.offsetX,ev.offsetY]);
  if(gest&&gest.bgMove){ const st=S.stByName.get(S.pav); const bg=S.bgs[bgKey(st)]; if(bg){ bg.cx+=(ev.offsetX-gest.x)/P.s; bg.cy-=(ev.offsetY-gest.y)/P.s; gest.x=ev.offsetX; gest.y=ev.offsetY; baseKey=''; reqPlan() } return }
  lastPlanEv={offsetX:ev.offsetX,offsetY:ev.offsetY,shiftKey:ev.shiftKey};
  if(gest&&gest.sym){ const dx=ev.offsetX-gest.x, dy=ev.offsetY-gest.y; if(!gest.moved&&Math.hypot(dx,dy)<5) return; gest.moved=true; tapStart=null; S.symTmp={id:gest.sym,p:[gest.p0[0]+dx/P.s,gest.p0[1]-dy/P.s]}; cplan.style.cursor='grabbing'; reqPlan(); return }
  if(gest&&gest.label){ const dx=ev.offsetX-gest.x, dy=ev.offsetY-gest.y; if(!gest.moved&&Math.hypot(dx,dy)<5) return; gest.moved=true; tapStart=null; S.lblTmp={id:gest.label,lp:[gest.lp0[0]+dx/P.s,gest.lp0[1]-dy/P.s]}; cplan.style.cursor='grabbing'; reqPlan(); return }
  if(gest&&ptrs.size){ moveGesture(); return }
  if(ev.pointerType==='mouse'){ hoverEv=ev; if(!hoverRaf) hoverRaf=requestAnimationFrame(()=>{ hoverRaf=0; if(hoverEv) hoverTip(hoverEv) }) }
});
async function endPtr(ev){
  if(!ptrs.has(ev.pointerId)) return;
  ptrs.delete(ev.pointerId);
  if(gest&&gest.bgMove){ gest=null; const st=S.stByName.get(S.pav); saveBgDebounced(bgKey(st)); return }
  if(gest&&gest.sym){ const g=gest; gest=null; cplan.style.cursor='';
    if(g.moved&&S.symTmp){ const y=symById(g.sym); const ab=m2abs(S.symTmp.p); if(y){ const ny=clone(y); ny.x=ab[0]; ny.y=ab[1]; await Store.put('simbolos',ny) } S.symTmp=null; afterDataChange(); select({k:'s',id:g.sym}); return }
    S.symTmp=null; if(ev.type==='pointerup') select({k:'s',id:g.sym}); tapStart=null; return }
  if(gest&&gest.label){ const g=gest; gest=null; cplan.style.cursor='';
    if(g.moved&&S.lblTmp){ const a=areaById(g.label); const lp=S.lblTmp.lp; if(a){ const na=clone(a); const ab=m2abs(lp); na.lx=ab[0]; na.ly=ab[1]; await Store.saveArea(na); } S.lblTmp=null; afterDataChange(); if(!S.sel||S.sel.id!==g.label) select({k:'a',id:g.label}); return }
    S.lblTmp=null; if(ev.type==='pointerup') select({k:'a',id:g.label}); tapStart=null; return }
  if(ptrs.size>=1){ startGesture(); return }
  gest=null;
  if(tapStart&&ev.type==='pointerup'){ const d=Math.hypot(ev.offsetX-tapStart.x,ev.offsetY-tapStart.y); if(d<6&&Date.now()-tapStart.t<600&&tapStart.btn===0) planTap(ev.offsetX,ev.offsetY,ev) }
  tapStart=null;
}
cplan.addEventListener('pointerup',endPtr); cplan.addEventListener('pointercancel',endPtr);
cplan.addEventListener('lostpointercapture',ev=>{ if(ptrs.has(ev.pointerId)) dropPtr(ev.pointerId) });
window.addEventListener('blur',()=>{ ptrs.clear(); gest=null; tapStart=null; if(S.lblTmp||S.symTmp){S.lblTmp=null; S.symTmp=null; reqPlan()} });
cplan.addEventListener('pointerleave',()=>{hoverEv=null; $('tip').hidden=true});
cplan.addEventListener('auxclick',ev=>{ if(ev.button===1&&ev.detail>=2) fitPlan() });
cplan.addEventListener('contextmenu',ev=>ev.preventDefault());
cplan.addEventListener('wheel',ev=>{ ev.preventDefault(); const k=Math.exp(-wheelDelta(ev)*(ev.ctrlKey?0.006:0.0012));
  if(S.mode&&S.mode.k==='bg'&&ev.shiftKey){ const st=S.stByName.get(S.pav); const bg=S.bgs[bgKey(st)]; if(bg){ bg.w*=k; baseKey=''; reqPlan(); saveBgDebounced(bgKey(st)) } return }
  zoomAt(ev.offsetX,ev.offsetY,k) },{passive:false});
const sLim=()=>{ const f=P.fitS||20; return [Math.max(.3,f*.3),Math.min(800,Math.max(f*40,60))] };
function zoomAt(x,y,k){ const m=toM(x,y); const [a,b]=sLim(); P.s=Math.max(a,Math.min(b,P.s*k)); P.tx=x-m[0]*P.s; P.ty=y+m[1]*P.s; P.lastMove=performance.now(); reqPlan() }
function startGesture(){ const v=[...ptrs.values()]; if(!v.length){gest=null;return} if(v.length===1) gest={lx:v[0][0],ly:v[0][1]}; else { const c=[(v[0][0]+v[1][0])/2,(v[0][1]+v[1][1])/2]; gest={pinch:true,c,d:Math.hypot(v[0][0]-v[1][0],v[0][1]-v[1][1]),s:P.s,m:toM(c[0],c[1])} } }
function moveGesture(){ const v=[...ptrs.values()];
  if(gest.pinch&&v.length>=2){ const c=[(v[0][0]+v[1][0])/2,(v[0][1]+v[1][1])/2]; const d=Math.hypot(v[0][0]-v[1][0],v[0][1]-v[1][1]); const [a,b2]=sLim(); P.s=Math.max(a,Math.min(b2,gest.s*d/Math.max(1,gest.d))); P.tx=c[0]-gest.m[0]*P.s; P.ty=c[1]+gest.m[1]*P.s; P.lastMove=performance.now(); reqPlan(); return }
  if(!gest.pinch&&v.length===1){ P.tx+=v[0][0]-gest.lx; P.ty+=v[0][1]-gest.ly; gest.lx=v[0][0]; gest.ly=v[0][1]; P.lastMove=performance.now(); reqPlan() } }
function hitPlan(x,y){ const st=S.stByName.get(S.pav); if(!st) return {}; const [mx,my]=toM(x,y);
  const sid=symAt(x,y); if(sid) return {sym:symById(sid),mx,my};
  const lid=lblAt(x,y); if(lid) return {area:areaById(lid),label:true,mx,my};
  let area=null; const items=areaItems(st.name); for(let i=items.length-1;i>=0;i--){ const b=items[i].bb; if(mx<b[0]||mx>b[2]||my<b[1]||my>b[3]) continue; if(inPoly(items[i].pts,mx,my)&&!items[i].holes.some(h=>inPoly(h,mx,my))){area=items[i].a;break} }
  let el=null; const tol=4/P.s; const g=stGrid(st).get(Math.floor(mx)+','+Math.floor(my))||[]; const cand=g.filter(e=>mx>=e.bb[0]-tol&&mx<=e.bb[3]+tol&&my>=e.bb[1]-tol&&my<=e.bb[4]+tol).sort((a,b)=>(a.cat==='slab')-(b.cat==='slab')); for(const e of cand) if(inElem(e,mx,my)){el=e;break}
  return {area,el,mx,my} }
function hoverTip(ev){ const tip=$('tip');
  if(S.mode&&S.mode.k==='sym'){ S.mode.hover=toM(ev.offsetX,ev.offsetY); cplan.style.cursor='copy'; tip.hidden=true; reqPlan(); return }
  if(S.mode&&S.mode.k==='draw'){ const [mx,my]=toM(ev.offsetX,ev.offsetY); const chk=drawCandidate(mx,my,ev); cplan.style.cursor=chk.ok?'crosshair':'not-allowed'; S.mode.hover=chk.ok?[chk.x,chk.y]:null; S.mode.snap=!!chk.snap; reqPlan();
    if(chk.ok&&!chk.snap){tip.hidden=true} else { tip.textContent=chk.ok?(chk.why||'encaixa'):chk.short; tip.style.left=ev.offsetX+'px'; tip.style.top=ev.offsetY+'px'; tip.hidden=false } return }
  if(S.mode){ tip.hidden=true; return }
  const h=hitPlan(ev.offsetX,ev.offsetY); const edit=!S.readOnly&&!S.rev; cplan.style.cursor=(h.label||h.sym)&&edit?'grab':'';
  let t=''; if(h.sym) t=((SYMBY[h.sym.t]||{}).n||'Símbolo')+(h.sym.txt?' · '+h.sym.txt:'')+(edit?' · arraste para mover':''); else if(h.area) t=(h.area.titulo||'Área sem título')+(h.label&&edit?' · arraste para mover o rótulo':''); else if(h.el) t=h.el.label+' · '+tname(h.el.type);
  if(!t){tip.hidden=true; return} tip.textContent=t; tip.style.left=ev.offsetX+'px'; tip.style.top=ev.offsetY+'px'; tip.hidden=false }
function planTap(x,y,ev){
  if(!S.mode){ const h=SEGHIT.find(k=>Math.hypot(k.x-x,k.y-2-y)<16); if(h){ abrirSegPend(h.p); return } }
  if(S.mode&&S.mode.k==='sym'){ const p=toM(x,y); placeSym(p[0],p[1]); return }
  if(S.mode&&S.mode.k==='draw'){ const p=toM(x,y); const m=S.mode;
    if(m.pts.length>=3){ const f=toS(m.pts[0][0],m.pts[0][1]); if(Math.hypot(f[0]-x,f[1]-y)<14){ finishArea(m.pts.slice()); return } }
    const chk=drawCandidate(p[0],p[1],ev); if(!chk.ok){ toast(chk.msg,2600); return }
    m.pts.push([+chk.x.toFixed(3),+chk.y.toFixed(3)]); renderDrawbar(); if(lastPlanEv) hoverTip(Object.assign({},lastPlanEv,{shiftKey:!!(ev&&ev.shiftKey)})); reqPlan(); return }
  if(S.mode) return;
  const h=hitPlan(x,y);
  if(h.sym){ select({k:'s',id:h.sym.id}); return }
  if(h.area){ select({k:'a',id:h.area.id}); return }
  if(h.el){ select({k:'e',el:h.el}); return }
  select(null);
}
function setView(v){ S.view=v; $('v3d').setAttribute('aria-pressed',v==='3d'); $('vPlan').setAttribute('aria-pressed',v==='plan'); c3d.hidden=v!=='3d'; cplan.hidden=v!=='plan'; $('vb3d').hidden=v!=='3d'; $('vbPlan').hidden=v!=='plan'; $('tip').hidden=true; if(v==='plan'){ sizePlan(); if(!P.fitted||P.fitted!==S.pav) fitPlan(); reqPlan() } else { build3DLabels(); req3D() } renderLegend() }
$('v3d').onclick=()=>{ if(S.mode&&S.mode.k==='draw'){toast('Conclua ou cancele o desenho antes de trocar de vista.'); return} setView('3d') };
$('vPlan').onclick=()=>setView('plan');
$('bPFit').onclick=fitPlan;
$('demoChip').onclick=()=>$('bIfc').click();

/* ======================= desenhar área ======================= */
function startDraw(aid){ if(!canEdit()) return; if(!S.res){ toast('Carregue um modelo IFC primeiro.'); return }
  let pav=S.pav; if(aid){ const a=areaById(aid); if(!a) return; if(!S.stByName.get(a.pav)){ toast('O pavimento "'+a.pav+'" não existe no modelo carregado.'); return } pav=a.pav }
  if(!S.stByName.get(pav)){ toast('Escolha um pavimento.'); return }
  if(S.mode) endMode(); S.pav=pav; $('selPav').value=pav; applyCut(); S.mode={k:'draw',aid:aid||null,pts:[]};
  setView('plan'); if(P.fitted!==S.pav) fitPlan(); renderDrawbar(); renderSide() }
function endMode(){ S.mode=null; cplan.style.cursor=''; $('drawbar').hidden=true; $('legend').hidden=false; $('tip').hidden=true; reqPlan(); renderLegend() }
function renderDrawbar(){ const b=$('drawbar'); const m=S.mode; if(!m||m.k==='bg'){ if(!m) b.hidden=true; return }
  if(m.k==='sympick'){ const grp=[...new Set(SYMS.map(x=>x.g))];
    b.innerHTML=`<div class="who">Escolha o símbolo e clique na planta para colocar</div><div class="sympal">${grp.map(g=>`<span class="gh">${esc(g)}</span>`+SYMS.filter(x=>x.g===g).map(x=>`<button class="symb" data-y="${x.k}"><canvas width="56" height="56"></canvas>${esc(x.n)}</button>`).join('')).join('')}</div><button class="btn sm ghost" id="dEnd">Fechar</button>`;
    b.querySelectorAll('[data-y]').forEach(bt=>{ paintSymIcon(bt.querySelector('canvas'),bt.dataset.y,0); bt.onclick=()=>{ S.mode={k:'sym',t:bt.dataset.y,rot:0}; renderDrawbar() } });
  } else if(m.k==='sym'){ const d=SYMBY[m.t];
    b.innerHTML=`<div class="who"><canvas id="dIco" width="44" height="44" style="width:22px;height:22px;vertical-align:-6px;margin-right:4px"></canvas>Colocando: ${esc(d.n)} · ${esc(S.pav)}</div><span class="muted" style="font-size:.8rem">Clique na planta para colocar · R gira 45°</span>
      <button class="ibtn" id="dRl" title="Girar 45° no sentido anti-horário">⟲ 45°</button><span class="mono" style="font-size:.8rem;min-width:4ch;text-align:center">${normRot(m.rot)}°</span><button class="ibtn" id="dRr" title="Girar 45° no sentido horário">⟳ 45°</button><button class="ibtn" id="dPick">Trocar símbolo</button><button class="btn sm ghost" id="dEnd">Concluir</button>`;
    paintSymIcon($('dIco'),m.t,m.rot); $('dRl').onclick=()=>{ m.rot=normRot((m.rot||0)+45); renderDrawbar(); reqPlan() }; $('dRr').onclick=()=>{ m.rot=normRot((m.rot||0)-45); renderDrawbar(); reqPlan() }; $('dPick').onclick=()=>{ S.mode={k:'sympick'}; renderDrawbar() };
  } else if(m.k==='draw'){
    const hadF=document.activeElement&&document.activeElement.id==='dLen'; const keep=hadF?$('dLen').value:'';
    const a=m.aid?areaById(m.aid):null; const n=m.pts.length;
    b.innerHTML=`<div class="who">${a?'Redesenhando o contorno de “'+esc(a.titulo||'área')+'”':'Nova área'} · ${esc(S.pav)}</div>
      <span class="muted dh${n<3?' comeco':''}" style="font-size:.8rem;width:100%;text-align:center">${matchMedia('(pointer:coarse)').matches?'Toque nos cantos da área, um de cada vez.'+(n?'':' Dois dedos movem e aproximam.'):'Clique nos cantos da área. Os pontos encaixam nos cantos e bordas da estrutura e das áreas vizinhas'} · ${n} ponto${n===1?'':'s'}</span>
      <div class="seg" role="group" aria-label="Modo de desenho"><button data-o="0" aria-pressed="${!S.orto}" title="Pontos livres">Livre</button><button data-o="90" aria-pressed="${S.orto==90}" title="Segmentos na horizontal e na vertical (F8)">Orto 90°</button><button data-o="45" aria-pressed="${S.orto==45}" title="Segmentos a cada 45°">45°</button></div>
      <input id="dLen" class="lenin" inputmode="decimal" autocomplete="off" placeholder="comprimento (m)" aria-label="Comprimento do próximo segmento, em metros" ${n?'':'disabled'}>
      <button class="ibtn" id="dUndo" ${n?'':'disabled'}>Desfazer ponto</button><button class="btn sm" id="dClose" ${n>=3?'':'disabled'}>Fechar área</button>
      <button class="btn sm ghost" id="dEnd">Cancelar</button>
      <span class="muted kh" style="width:100%;text-align:center;font-size:.72rem">F8 liga e desliga o orto · Shift inverte enquanto segura · digite o comprimento e Enter para avançar · Enter sem número fecha a área · Backspace desfaz</span>`;
    b.querySelectorAll('[data-o]').forEach(x=>x.onclick=()=>setOrto(+x.dataset.o));
    $('dUndo').onclick=()=>{m.pts.pop(); renderDrawbar(); reqPlan()};
    $('dClose').onclick=()=>finishArea(m.pts.slice());
    const li=$('dLen'); li.onkeydown=ev=>{ if(ev.key==='Enter'){ ev.preventDefault(); if(li.value.trim()){ const v=li.value; li.value=''; addByLength(v) } else if(m.pts.length>=3) finishArea(m.pts.slice()) } else if(ev.key==='Backspace'&&!li.value&&m.pts.length){ ev.preventDefault(); m.pts.pop(); renderDrawbar(); reqPlan() } else if(ev.key==='F8'){ ev.preventDefault(); setOrto(S.orto?0:90) } };
    if(hadF&&!li.disabled){ li.value=keep; li.focus() }
  } else return;
  $('dEnd').onclick=()=>endMode(); b.hidden=false; $('legend').hidden=true;
}
function rawAreasOn(pav,except){ const out=[]; if(!S.res) return out; for(const a of A_()) if(a.pav===pav&&a.id!==except&&a.pts&&a.pts.length>2) out.push({a,pts:a.pts.map(abs2m),holes:(a.holes||[]).map(h=>h.map(abs2m))}); return out }
function snapPoint(pav,x,y,except){ const tolV=10/P.s, tolE=7/P.s; let best=null; const ar=rawAreasOn(pav,except);
  for(const a of ar) for(const r of [a.pts,...a.holes]) for(let i=0;i<r.length;i++){ const d=Math.hypot(r[i][0]-x,r[i][1]-y); if(d<tolV&&(!best||d<best.d)) best={x:r[i][0],y:r[i][1],d} }
  if(best) return best;
  for(const a of ar) for(const r of [a.pts,...a.holes]) for(let i=0,j=r.length-1;i<r.length;j=i++){ const A=r[j],B=r[i]; const dx=B[0]-A[0],dy=B[1]-A[1]; const l=dx*dx+dy*dy; if(!l) continue; let t=((x-A[0])*dx+(y-A[1])*dy)/l; t=Math.max(0,Math.min(1,t)); const px=A[0]+t*dx,py=A[1]+t*dy; const d=Math.hypot(px-x,py-y); if(d<tolE&&(!best||d<best.d)) best={x:px,y:py,d} }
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
  const ex=S.mode&&S.mode.aid;
  const sn=snapPoint(st.name,x,y,ex); if(sn) return {ok:true,x:sn.x,y:sn.y,snap:true,why:'encaixa na área vizinha'};
  let px=x, py=y, snap=false, why='';
  const ss=snapStructure(st,x,y); if(ss){ px=ss.x; py=ss.y; snap=true; why=ss.corner?'encaixa no canto':'encaixa na borda' }
  const bad=insideOther(px,py); if(bad) return bad;
  return {ok:true,x:px,y:py,snap,why};
}
const ringC=pts=>{ const r=pts.map(p=>[p[0],p[1]]); const f=r[0], l=r[r.length-1]; if(f[0]!==l[0]||f[1]!==l[1]) r.push([f[0],f[1]]); return r };
const unC=r=>{ const o=r.slice(); if(o.length>1&&o[0][0]===o[o.length-1][0]&&o[0][1]===o[o.length-1][1]) o.pop(); return o };
function clipNewArea(pav,ptsM,except){
  const subj=[ringC(ptsM)]; let res=[subj];
  if(window.polygonClipping){ try{ const others=rawAreasOn(pav,except).map(a=>[ringC(a.pts),...a.holes.map(ringC)]); if(others.length) res=polygonClipping.difference(res,...others) }catch(e){ console.warn('recorte',e); res=[subj] } }
  const parts=[]; for(const poly of res){ const pts=unC(poly[0]); const holes=poly.slice(1).map(unC); const ar=polyArea(pts)-holes.reduce((s,h)=>s+polyArea(h),0); if(pts.length>=3&&ar>0.05) parts.push({pts:pts.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)]),holes:holes.map(h=>h.map(p=>[+p[0].toFixed(3),+p[1].toFixed(3)])),ar}) }
  parts.sort((a,b)=>b.ar-a.ar); const total=parts.reduce((s,q)=>s+q.ar,0); parts.cut=Math.abs(total-polyArea(ptsM))>0.05; return parts;
}
async function finishArea(ptsM){
  const m=S.mode; if(!m) return; const pav=S.pav; const parts=clipNewArea(pav,ptsM,m.aid);
  const aid=m.aid; if(!aid||!parts.length) endMode();
  if(!parts.length){ toast('A área ficou vazia: ela cai toda sobre áreas já registradas.',4500); return }
  if(parts.length>1) toast('A área ficou dividida em '+parts.length+' partes pelas áreas vizinhas; ficou só a maior.',5000);
  else if(parts.cut) toast('A parte que ficava sobre outra área foi recortada.',4000);
  const q=parts[0]; const geo={pav,pts:q.pts.map(m2abs)}; if(q.holes.length) geo.holes=q.holes.map(h=>h.map(m2abs));
  if(aid){ const a=areaById(aid); if(!a){ endMode(); return } const na=Object.assign(clone(a),geo); if(!q.holes.length) delete na.holes; if(na.lx!=null&&!inPoly(q.pts,...abs2m([na.lx,na.ly]))){ delete na.lx; delete na.ly } const ok=await Store.saveArea(na); if(ok===false){ toast('O contorno não foi salvo e continua na tela. Quando a internet voltar, feche a área de novo.',7000); return } endMode(); afterDataChange(); if(ok){ select({k:'a',id:aid}); toast('Contorno atualizado.') } return }
  areaForm(null,geo);
}

/* ======================= seleção e ficha ======================= */
function select(s){ S.sel=s; const dd=$('detail'); delete dd.dataset.sid; renderDetail(); renderList(); highlight3D(); reqPlan() }
const dotsHtml=(a,k)=>{ k=k||5; return '<span class="dots">'+risksOf(a).map(r=>`<i title="${esc(GBY[r.g].n+' · '+INT[r.i].n+(r.ag?' · '+r.ag:''))}" style="width:${(k*INT[r.i].m).toFixed(1)}px;height:${(k*INT[r.i].m).toFixed(1)}px;background:${GBY[r.g].c}"></i>`).join('')+'</span>' };
function renderDetail(){
  const d=$('detail'); const s=S.sel; if(!s){ d.hidden=true; d.innerHTML=''; return } d.hidden=false;
  if(s.k==='a'){ const a=areaById(s.id); if(!a){ S.sel=null; d.hidden=true; return }
    const rs=risksOf(a); const inModel=!!S.stByName.get(a.pav);
    d.innerHTML=`<h2><span>Área</span><button class="btn sm ghost" id="dX" aria-label="Fechar ficha">Fechar</button></h2>
      <div class="fhead"><div><h3>${esc(a.titulo||'Área sem título')}</h3><small>${esc(a.pav)} · ${f1(areaOf(a))} m²${inModel?'':' · pavimento fora do modelo'}</small></div></div>
      <div class="rtab">${rs.length?rs.map(r=>`<div class="rrow"><span class="sym"><i style="width:${(9*INT[r.i].m).toFixed(1)}px;height:${(9*INT[r.i].m).toFixed(1)}px;background:${GBY[r.g].c}"></i></span><div><b>${esc(r.ag||'Agente não informado')}</b><br><span>${GBY[r.g].n} · ${INT[r.i].n}</span></div></div>`).join(''):'<p class="muted" style="margin:.5em 0">Nenhum risco cadastrado nesta área.</p>'}</div>
      <dl class="kv">${a.trab?`<dt>Trabalhadores expostos</dt><dd>${esc(a.trab)}</dd>`:''}${a.hach&&a.hach.p?`<dt>Hachura</dt><dd>${esc((HATCH.find(x=>x.k===a.hach.p)||{}).n||'')} · ${esc(String(a.hach.e).replace('.',','))} m</dd>`:''}${a.obs?`<dt>Medidas e observações</dt><dd>${esc(a.obs)}</dd>`:''}</dl>
      ${a.por&&a.atualizado?`<p class="muted" style="margin:.6em 0 0;font-size:.78rem">Editada por ${esc((window.Nuvem&&Nuvem.pessoas?Nuvem.pessoas.nome(a.por):String(a.por).split('@')[0]))} em ${new Date(a.atualizado).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}</p>`:''}
      ${a.sug?'<p class="muted" style="margin:.6em 0 0;font-size:.8rem;color:var(--warn)">Área sugerida pelo modelo: confira na obra se o risco existe nesta fase.</p>':''}
      ${S.rev?'<p class="muted" style="margin:.6em 0 0">Revisão emitida: somente leitura.</p>':`<p class="muted" style="margin:.6em 0 0;font-size:.8rem">Arraste o título na planta para reposicionar o rótulo.</p>
      <div class="acts"><button class="btn sm" id="dEd">Editar riscos</button><button class="btn sm ghost" id="dDraw">Redesenhar contorno</button>${a.lx!=null?'<button class="btn sm ghost" id="dLbl">Centralizar rótulo</button>':''}<button class="btn sm ghost" id="dCopy">Copiar para…</button><button class="btn sm danger" id="dDel">Excluir</button></div>`}`;
    if(!S.rev){
    $('dEd').onclick=()=>areaForm(a.id); $('dDraw').onclick=()=>startDraw(a.id); $('dCopy').onclick=()=>copyForm(a.id);
    if($('dLbl')) $('dLbl').onclick=async()=>{ if(!canEdit()) return; const na=clone(a); delete na.lx; delete na.ly; await Store.saveArea(na); afterDataChange() };
    $('dDel').onclick=()=>{ if(!canEdit()) return; confirmSheet('Excluir “'+(a.titulo||'área')+'”?','A área e os '+(a.riscos||[]).length+' risco(s) dela saem do mapa do '+a.pav+'.','Excluir',async()=>{ S.sel=null; await Store.removeArea(a.id); afterDataChange() }) }; }
  } else if(s.k==='s'){ const y=symById(s.id); if(!y){ S.sel=null; d.hidden=true; return }
    if(d.dataset.sid===y.id&&d.contains(document.activeElement)&&/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    renderSymDetail(d,y);
  } else if(s.k==='e'){ const e=s.el;
    d.innerHTML=`<h2><span>${esc(tname(e.type))}</span><button class="btn sm ghost" id="dX">Fechar</button></h2>
      <div class="fhead"><div><h3 style="color:var(--ink)">${esc(e.label)}</h3><small>${esc(e.st.name)}${e.objType?' · '+esc(e.objType):''}</small></div></div>
      <dl class="kv"><dt>Dimensões</dt><dd class="mono">${f2(e.bb[3]-e.bb[0])} × ${f2(e.bb[4]-e.bb[1])} × ${f2(e.bb[5]-e.bb[2])} m</dd>${e.tag&&e.tag!==e.label?`<dt>Marca</dt><dd>${esc(e.tag)}</dd>`:''}<dt>GlobalId</dt><dd class="mono" style="font-size:.74rem">${esc(e.gid)}</dd></dl>
      <details style="margin-top:10px" id="dProps"><summary>Propriedades do IFC</summary><div class="props" id="propsBox"></div></details>`;
    $('dProps').addEventListener('toggle',()=>{ if(!$('dProps').open) return; let pr=[]; try{pr=S.res.props(e.eid)}catch(x){} $('propsBox').innerHTML=pr.length?'<table>'+pr.map(p=>`<tr><td>${esc(p.k)}</td><td>${esc(p.v)}</td></tr>`).join('')+'</table>':'<span class="muted">Sem propriedades no arquivo.</span>' });
  }
  $('dX').onclick=()=>select(null);
  if(window.MAPA_FICHA) MAPA_FICHA(d,s);
  if(window.innerWidth<1000&&s) setTimeout(()=>{ try{ d.scrollIntoView({block:'nearest',behavior:'smooth'}) }catch(e){} },30);
}

/* ======================= listas ======================= */
function renderList(){
  const L=$('alist'); const pav=S.pav; $('areaTtl').textContent='Áreas'+(pav?' · '+pav:'');
  const as=pav?areasOfPav(pav):[];
  if(!as.length){ const canEx=(!S.res||S.isDemo)&&!S.areas.length&&Store.kind!=='db';
    L.innerHTML=`<div class="empty-s"><span class="muted">${S.res?'Nenhuma área marcada neste pavimento. Toque em “+ Nova área” e clique nos cantos da área na planta; depois escolha o título e os riscos.':'Carregue o modelo IFC da obra para marcar as áreas.'}${canEx?' Também dá para carregar o exemplo do térreo (mapa feito à mão, redesenhado sobre o modelo de exemplo).':''}</span>${canEx?'<div class="acts"><button class="btn sm ghost" id="eEx">Carregar exemplo</button></div>':''}</div>`;
    if($('eEx')) $('eEx').onclick=loadExample; return }
  const selId=S.sel&&S.sel.k==='a'?S.sel.id:null;
  L.innerHTML=as.map(a=>{ const n=(a.riscos||[]).length; return `<button class="ai" data-a="${esc(a.id)}" aria-current="${a.id===selId}"><span class="t">${esc(a.titulo||'Área sem título')}${a.sug?'<span class="pill sug">sugestão</span>':''}</span>${dotsHtml(a)}<small>${n} risco${n===1?'':'s'} · ${f1(areaOf(a))} m²${a.trab?' · '+esc(a.trab)+' trab.':''}</small></button>` }).join('');
  L.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{ select({k:'a',id:b.dataset.a}); if(S.view==='plan') focusArea(b.dataset.a) });
}
function focusArea(id){ const it=areaItems(S.pav).find(i=>i.a.id===id); if(!it) return; const [mx,my]=[(it.bb[0]+it.bb[2])/2,(it.bb[1]+it.bb[3])/2]; const [sx,sy]=toS(mx,my); if(sx<40||sy<40||sx>P.W-40||sy>P.H-80){ P.tx+=P.W/2-sx; P.ty+=(P.H-60)/2-sy; reqPlan() } }
function fillPavSelect(){ $('selPav').innerHTML=S.storeys.slice().reverse().map(s=>`<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('') }
function changePav(name){ if(S.mode&&S.mode.k==='draw'){ toast('Conclua o desenho antes de trocar de pavimento.'); $('selPav').value=S.pav; return } if(S.rev){ const r=curRev(); if(r&&r.pav!==name) S.rev=null } S.pav=name; $('selPav').value=name; if(S.sel&&S.sel.k==='a'){ const a=areaById(S.sel.id); if(a&&a.pav!==name) S.sel=null } applyCut(); build3DLabels(); renderSide(); if(S.view==='plan') fitPlan(); reqPlan() }
$('selPav').onchange=()=>changePav($('selPav').value);
function renderTower(){
  const T=$('tower'); if(!S.storeys.length){ T.innerHTML='<span class="muted">Carregue um modelo IFC.</span>'; return }
  const extra=[...new Set(A_().map(a=>a.pav))].filter(p=>!S.stByName.get(p));
  T.innerHTML=S.storeys.slice().reverse().map(st=>{ const as=A_().filter(a=>a.pav===st.name); const gs=new Set(); as.forEach(a=>risksOf(a).forEach(r=>gs.add(r.g)));
    return `<button class="tr" data-s="${esc(st.name)}" aria-current="${st.name===S.pav}"><span>${esc(st.name)}</span><span class="dots">${GR.filter(g=>gs.has(g.k)).map(g=>`<i style="width:8px;height:8px;background:${g.c}"></i>`).join('')}</span><span class="c">${as.length||'·'}</span></button>` }).join('')+
    (extra.length?`<p class="muted" style="font-size:.76rem;margin:.5em 0 0">Áreas em pavimentos que não existem neste modelo: ${extra.map(esc).join(', ')}.</p>`:'');
  T.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>changePav(b.dataset.s));
}
function renderSide(){ renderList(); renderRevs(); renderTower(); renderDetail() }
function renderLegend(){
  const L=$('legend');
  let h='<b class="lbl">Riscos</b>'+GR.map(g=>`<span class="lg"><i style="width:11px;height:11px;background:${g.c}"></i>${g.n}</span>`).join('')+'<span class="lg muted">tamanho = intensidade: <i style="width:6px;height:6px;background:var(--muted)"></i>P <i style="width:10px;height:10px;background:var(--muted)"></i>M <i style="width:14px;height:14px;background:var(--muted)"></i>G</span>';
  if(window.matchMedia('(pointer:fine)').matches) h+='<span class="muted" style="width:100%">Roda: zoom no cursor · botão do meio: mover'+(S.view==='3d'?' (Shift + meio: girar)':'')+' · duplo clique no meio: enquadrar</span>';
  L.innerHTML=h; $('demoChip').hidden=!(S.res&&S.isDemo);
}
function renderChips(){ $('gchips').innerHTML=GR.map(g=>`<button class="gchip" data-g="${g.k}" aria-pressed="${!S.hide.has(g.k)}" title="${g.n}"><i style="background:${g.c}"></i><span>${g.n}</span></button>`).join('');
  $('gchips').querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{ const k=b.dataset.g; if(S.hide.has(k)) S.hide.delete(k); else S.hide.add(k); renderChips(); build3DLabels(); reqPlan() }) }
function afterDataChange(){ paintAll(); renderSide(); renderLegend(); if(S.mode) renderDrawbar(); highlight3D() }

/* ======================= formulários ======================= */
function openSheet(title,body,foot){ $('ovlT').textContent=title; $('ovlB').innerHTML=body; $('ovlF').innerHTML=foot; $('ovl').hidden=false; setTimeout(()=>{const f=$('ovlB').querySelector('input:not([type=checkbox]):not([type=range]):not([type=file]),select,textarea'); if(f&&window.innerWidth>700) f.focus()},30) }
function closeSheet(){ $('ovl').hidden=true; $('ovlB').innerHTML=''; $('ovlF').innerHTML=''; closeSheet.onClose&&closeSheet.onClose(); closeSheet.onClose=null }
$('ovl').addEventListener('click',ev=>{ if(ev.target===$('ovl')) closeSheet() });
document.addEventListener('keydown',ev=>{ const tg=ev.target, inField=!!(tg&&/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName));
  if(ev.key==='Escape'){ if(!$('ovl').hidden) closeSheet(); else if(S.mode){ if(S.mode.k==='draw'&&S.mode.pts.length){S.mode.pts=[]; reqPlan(); renderDrawbar()} else if(S.mode.k==='sym'){ S.mode={k:'sympick'}; renderDrawbar(); reqPlan() } else endMode() } return }
  if(!$('ovl').hidden) return; const m=S.mode;
  if(m&&m.k==='draw'){ if(tg&&tg.id==='dLen') return;
    if(ev.key==='F8'){ ev.preventDefault(); setOrto(S.orto?0:90); return }
    if(inField) return;
    if(/^[0-9.,]$/.test(ev.key)&&m.pts.length){ const i=$('dLen'); if(i&&!i.disabled){ ev.preventDefault(); i.focus(); i.value+=ev.key } return }
    if(ev.key==='Enter'&&m.pts.length>=3){ ev.preventDefault(); finishArea(m.pts.slice()); return }
    if(ev.key==='Backspace'&&m.pts.length){ ev.preventDefault(); m.pts.pop(); renderDrawbar(); reqPlan(); return }
    return }
  if(inField) return;
  if(m&&m.k==='sym'&&(ev.key==='r'||ev.key==='R')){ m.rot=normRot((m.rot||0)+(ev.shiftKey?-45:45)); renderDrawbar(); reqPlan(); return }
  if(!m&&S.sel&&S.sel.k==='s'&&(ev.key==='Delete'||ev.key==='Backspace')){ ev.preventDefault(); delSym(S.sel.id) } });
function confirmSheet(title,text,okTxt,fn){ openSheet(title,`<p style="margin:0">${esc(text)}</p>`,`<button class="btn ghost" id="cNo">Cancelar</button><button class="btn danger" id="cOk">${esc(okTxt)}</button>`); $('cNo').onclick=closeSheet; $('cOk').onclick=async()=>{ closeSheet(); await fn() } }
$('dlTit').innerHTML=PRESETS.map(p=>`<option value="${esc(p[0])}">`).join('');
function areaForm(aid,geo){
  if(!canEdit()) return;
  const a=aid?areaById(aid):{id:uid('a-'),pav:geo.pav,titulo:'',riscos:[],trab:'',obs:''}; if(!a) return;
  let rs=clone(a.riscos||[]);
  openSheet(aid?'Editar área':'Nova área · '+(geo?geo.pav:a.pav),`<form id="fA" class="fg" autocomplete="off">
    <div class="fld full"><label for="aTit">Título da área</label><input id="aTit" list="dlTit" value="${esc(a.titulo||'')}" placeholder="Ex.: Baia de armazenamento de materiais"></div>
    <div class="fld full"><label for="aPre">Preencher riscos com um modelo (opcional)</label><select id="aPre"><option value="">Escolha um modelo de área…</option>${PRESETS.map((p,i)=>`<option value="${i}">${esc(p[0])}</option>`).join('')}</select></div>
    <div class="fsec"><span>Riscos · NR-5</span><button type="button" class="btn sm" id="aAdd">+ Risco</button></div>
    <div class="full" id="rkBox" style="display:grid;gap:8px"></div>
    <div class="fsec"><span>Hachura</span></div>
    <div class="full hpick" id="hPick" role="group" aria-label="Padrão da hachura"></div>
    <div id="hOpts"><div class="fld"><label for="hCor">Cor</label><select id="hCor">${HCOL.map(([v,n])=>`<option value="${v}">${esc(n)}</option>`).join('')}</select></div>
      <div class="fld"><label for="hEsp">Espaçamento (m)</label><input id="hEsp" inputmode="decimal"></div>
      <div class="fld"><label for="hAng">Ângulo</label><select id="hAng">${[0,30,45,60,90,135].map(v=>`<option value="${v}">${v}°</option>`).join('')}</select></div>
      <div class="fld"><label for="hOp">Intensidade</label><input type="range" id="hOp" min="10" max="100" step="5"></div></div>
    <div class="fld"><label for="aTrab">Trabalhadores expostos</label><input id="aTrab" inputmode="numeric" value="${esc(a.trab||'')}" placeholder="Ex.: 4"></div>
    <div class="fld full"><label for="aObs">Medidas de proteção e observações</label><textarea id="aObs" placeholder="Ex.: uso de protetor auricular; proteção nas partes móveis">${esc(a.obs||'')}</textarea></div>
    </form>`,
    `<span class="msg" id="aMsg"></span><button class="btn ghost" id="aCan">Cancelar</button><button class="btn" id="aSave">${aid?'Salvar':'Salvar área'}</button>`);
  const box=$('rkBox');
  let h=a.hach&&a.hach.p?clone(a.hach):{p:''};
  const predC=()=>{ let best=null; for(const r of rs) if(GBY[r.g]&&INT[r.i]&&(!best||IORD[r.i]>IORD[best.i])) best=r; return best?GBY[best.g].c:css('--area') };
  const drawH=()=>{ const P0=$('hPick'); if(!P0) return; P0.innerHTML=HATCH.map(x=>`<button type="button" data-h="${x.k}" aria-pressed="${(h.p||'')===x.k}"><canvas width="108" height="68"></canvas>${esc(x.n)}</button>`).join('');
    P0.querySelectorAll('[data-h]').forEach(bt=>{ const p=bt.dataset.h; const hh=p?(p===h.p?h:Object.assign(hatchDef(p),h.p?{c:h.c}:{})):null; hatchPreview(bt.querySelector('canvas'),hh,predC());
      bt.onclick=()=>{ if(!p) h={p:''}; else if(p!==h.p){ const d=hatchDef(p); h=h.p?Object.assign(d,{c:h.c,e:(h.p==='pontos')===(p==='pontos')?h.e:d.e}):d } syncH() } });
    const o=$('hOpts'); o.style.display=h.p?'':'none';
    if(h.p){ $('hCor').value=h.c||'risco'; $('hEsp').value=String(h.e??.5).replace('.',','); $('hAng').value=String(h.ang??0); $('hAng').disabled=h.p==='pontos'||h.p==='solido'; $('hEsp').disabled=h.p==='solido'; $('hOp').value=Math.round((h.op??.85)*100) } };
  const syncH=()=>drawH();
  const readRs=()=>{ box.querySelectorAll('.rk').forEach((row,i)=>{ if(rs[i]) rs[i].ag=row.querySelector('input').value.trim() }) };
  const foca=(i,b)=>{ const e=box.querySelector('.rk[data-i="'+i+'"] [data-'+b+']'); if(e) e.focus() };   // a lista foi refeita: o teclado segue o risco
  const draw=()=>{ box.innerHTML=rs.length?rs.map((r,i)=>{ const g=GBY[r.g]; return `<div class="rk" data-i="${i}">
      <span class="gname" style="color:${g.t}">${g.n} · ${INT[r.i].n}</span>
      <span class="gpick" role="group" aria-label="Grupo">${GR.map(x=>`<button type="button" data-g="${x.k}" aria-pressed="${x.k===r.g}" title="${x.n}" aria-label="${x.n}" style="background:${x.c}"></button>`).join('')}</span>
      <span class="ipick" role="group" aria-label="Intensidade">${['P','M','G'].map(k=>`<button type="button" data-in="${k}" aria-pressed="${k===r.i}" title="${INT[k].n}">${k}</button>`).join('')}</span>
      <input list="dl_${r.g}" value="${esc(r.ag||'')}" placeholder="Agente: ${esc(g.ex[0])}" aria-label="Agente de risco">
      <span class="rm"><button type="button" data-up title="Subir" aria-label="Subir ${esc(r.ag||g.n)}">↑</button><button type="button" data-dn title="Descer" aria-label="Descer ${esc(r.ag||g.n)}">↓</button><button type="button" data-rm title="Remover" aria-label="Remover ${esc(r.ag||g.n)}">✕</button></span></div>` }).join('')+GR.map(g=>`<datalist id="dl_${g.k}">${g.ex.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`).join('')
      :'<p class="muted" style="margin:0">Nenhum risco ainda. Use “+ Risco” ou escolha um modelo de área.</p>';
    box.querySelectorAll('.rk').forEach(row=>{ const i=+row.dataset.i;
      row.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{ readRs(); rs[i].g=b.dataset.g; draw() });
      row.querySelectorAll('[data-in]').forEach(b=>b.onclick=()=>{ readRs(); rs[i].i=b.dataset.in; draw() });
      row.querySelector('[data-rm]').onclick=()=>{ readRs(); rs.splice(i,1); draw() };
      row.querySelector('[data-up]').onclick=()=>{ readRs(); if(i>0){ [rs[i-1],rs[i]]=[rs[i],rs[i-1]] } draw(); foca(Math.max(0,i-1),'up') };
      row.querySelector('[data-dn]').onclick=()=>{ readRs(); if(i<rs.length-1){ [rs[i+1],rs[i]]=[rs[i],rs[i+1]] } draw(); foca(Math.min(rs.length-1,i+1),'dn') }; }); drawH() };
  draw();
  $('hCor').onchange=()=>{ h.c=$('hCor').value; drawH() };
  $('hEsp').onchange=()=>{ const v=parseFloat($('hEsp').value.replace(',','.')); if(v>0) h.e=Math.max(.05,Math.min(10,v)); drawH() };
  $('hAng').onchange=()=>{ h.ang=+$('hAng').value; drawH() };
  $('hOp').oninput=()=>{ h.op=+$('hOp').value/100; const P0=$('hPick').querySelector('[aria-pressed="true"] canvas'); if(P0&&h.p) hatchPreview(P0,h,predC()) };
  $('aAdd').onclick=()=>{ readRs(); rs.push({g:'aci',i:'P',ag:''}); draw(); const ins=box.querySelectorAll('.rk input'); if(ins.length) ins[ins.length-1].focus() };
  const applyPre=i=>{ const p=PRESETS[i]; if(!p) return; readRs(); rs=p[1].map(([g,k,ag])=>({g,i:k,ag})); if(!$('aTit').value.trim()) $('aTit').value=p[0]; draw() };
  $('aPre').onchange=()=>{ const i=$('aPre').value; if(i==='') return; if(rs.length&&rs.some(r=>r.ag)){ readRs() } applyPre(+i); $('aPre').value='' };
  $('aTit').addEventListener('change',()=>{ if(rs.length) return; const i=PRESETS.findIndex(p=>norm(p[0])===norm($('aTit').value)); if(i>=0) applyPre(i) });
  $('aCan').onclick=closeSheet;
  $('aSave').onclick=async()=>{ readRs(); const t=$('aTit').value.trim(); if(!t){ $('aMsg').textContent='Dê um título para a área.'; $('aMsg').className='msg err'; $('aTit').focus(); return }
    const na=Object.assign(clone(a),geo||{}); na.titulo=t; na.riscos=rs.map(r=>({g:r.g,i:r.i,ag:r.ag||''})); na.trab=$('aTrab').value.trim(); na.obs=$('aObs').value.trim(); if(!na.criado) na.criado=new Date().toISOString(); if(h.p) na.hach={p:h.p,c:h.c||'risco',e:+h.e||.5,ang:+(h.ang??0),op:+(h.op??.85)}; else delete na.hach;
    $('aSave').disabled=true; $('aMsg').textContent='Salvando…'; $('aMsg').className='msg'; const ok=await Store.saveArea(na);
    if(ok===false){ $('aSave').disabled=false; $('aMsg').textContent='Não foi salvo. O que você preencheu continua aqui: confira a internet e salve de novo.'; $('aMsg').className='msg err'; return }
    if(ok){ closeSheet(); afterDataChange(); select({k:'a',id:na.id}); toast(aid?'Área salva.':'Área criada. Arraste o título na planta se quiser mudar a posição do rótulo.') } };
}
function copyForm(aid){
  if(!canEdit()) return;
  const a=areaById(aid); if(!a) return; const sts=S.storeys.slice().reverse().filter(s=>s.name!==a.pav);
  openSheet('Copiar “'+(a.titulo||'área')+'”',`<p class="muted" style="margin-top:0">Cria uma cópia da área, com os mesmos riscos, no mesmo lugar da planta dos pavimentos escolhidos. Onde já houver área marcada, a cópia é recortada.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px">${sts.map((s,i)=>`<label class="chk"><input type="checkbox" data-s="${i}">${esc(s.name)}</label>`).join('')}</div>`,
    `<span class="msg" id="cpMsg"></span><button class="btn ghost" id="cpC">Cancelar</button><button class="btn" id="cpOk">Copiar</button>`);
  $('cpC').onclick=closeSheet;
  $('cpOk').onclick=async()=>{ const sel=[...$('ovlB').querySelectorAll('[data-s]')].filter(x=>x.checked).map(x=>sts[+x.dataset.s]); if(!sel.length){ $('cpMsg').textContent='Escolha ao menos um pavimento.'; return }
    $('cpOk').disabled=true; let ok=0, skip=0; const ptsM=a.pts.map(abs2m);
    for(const st of sel){ const parts=clipNewArea(st.name,ptsM,null); if(!parts.length){ skip++; continue } const q=parts[0]; const na=clone(a); na.id=uid('a-'); na.pav=st.name; na.pts=q.pts.map(m2abs); if(q.holes.length) na.holes=q.holes.map(h=>h.map(m2abs)); else delete na.holes; na.criado=new Date().toISOString(); if(na.lx!=null&&!inPoly(q.pts,...abs2m([na.lx,na.ly]))){ delete na.lx; delete na.ly } if(await Store.saveArea(na)) ok++; if(Store.kind==='db') await sleep(40) }
    closeSheet(); afterDataChange(); toast(ok+' cópia(s) criada(s)'+(skip?'; '+skip+' pavimento(s) já tinham área ocupando todo o lugar':'')+'.',5000) };
}
$('bNew').onclick=()=>startDraw(null); $('bNewP').onclick=()=>startDraw(null);
$('bVerLista').onclick=()=>$('areaCard').scrollIntoView({behavior:'smooth',block:'start'});
$('bBgM').onclick=()=>{ setView('plan'); $('bBg').click() };

/* ======================= símbolos ======================= */
$('bSimb').onclick=()=>{
  const c=S.cfg; const pct=Math.round((+c.escSimb||1)*100);
  openSheet('Aparência do mapa',`<div style="display:grid;gap:14px">
    <div class="rng"><label for="sEsc">Tamanho dos círculos e símbolos</label><input type="range" id="sEsc" min="30" max="300" step="5" value="${pct}"><output id="sEscO">${pct}%</output></div>
    <p class="muted" style="margin:-6px 0 0">Círculo pequeno com ${f2(symD())} m de diâmetro na planta; médio e grande proporcionais. O título acompanha o tamanho.</p>
    <div class="fld"><span class="l">Título da área</span><div class="seg" role="group"><button type="button" data-tp="abaixo" aria-pressed="${c.tituloPos!=='acima'}">Abaixo dos círculos</button><button type="button" data-tp="acima" aria-pressed="${c.tituloPos==='acima'}">Acima dos círculos</button></div></div>
    <label class="chk"><input type="checkbox" id="sAgr" ${c.agrupar?'checked':''}><span>Juntar riscos de mesma intensidade num círculo dividido em fatias (opção prevista na NR-5). Desmarcado, cada risco é um círculo, como no mapa da obra.</span></label></div>`,
    `<button class="btn" id="sOk">Pronto</button>`);
  let t=null; const save=()=>{ clearTimeout(t); t=setTimeout(()=>Store.saveCfg(),500) };
  $('sEsc').oninput=()=>{ c.escSimb=+$('sEsc').value/100; $('sEscO').textContent=$('sEsc').value+'%'; paintAll(); save() };
  $('ovlB').querySelectorAll('[data-tp]').forEach(b=>b.onclick=()=>{ c.tituloPos=b.dataset.tp; $('ovlB').querySelectorAll('[data-tp]').forEach(x=>x.setAttribute('aria-pressed',x===b)); paintAll(); save() });
  $('sAgr').onchange=()=>{ c.agrupar=$('sAgr').checked; paintAll(); save() };
  $('sOk').onclick=closeSheet;
};

/* ======================= hachuras ======================= */
const HATCH=[{k:'',n:'Nenhuma'},{k:'diag',n:'Diagonal'},{k:'cruz',n:'Cruzada'},{k:'grade',n:'Grade'},{k:'horiz',n:'Linhas'},{k:'pontos',n:'Pontos'},{k:'solido',n:'Sólida'}];
const HCOL=[['risco','Cor do risco de maior intensidade'],['area','Laranja (contorno das áreas)'],['#5cb531','Verde'],['#1736e0','Azul'],['#e3141b','Vermelho'],['#f3d500','Amarelo'],['#6c4a33','Marrom'],['#59646e','Cinza'],['#1b2733','Preto']];
const hatchDef=p=>({p,c:p==='grade'?'#5cb531':'risco',e:p==='pontos'||p==='grade'?.6:.5,ang:p==='diag'||p==='cruz'?45:0,op:p==='solido'?.3:.85});
function hatchColor(h,it,pal){ return h.c==='risco'?(it.color||pal.area):h.c==='area'?pal.area:(h.c||pal.area) }
function drawHatch(ctx,it,V,pal,lw){ const h=it.a.hach; if(!h||!h.p) return; const col=hatchColor(h,it,pal); const k=V.D*V.s; const e=Math.max(.05,+h.e||.5);
  const [x0,y0,x1,y1]=it.bb; const many=(x1-x0)*(y1-y0)/(e*e)>60000;
  ctx.save(); ctx.setTransform(k,0,0,-k,V.D*V.tx,V.D*V.ty); ctx.clip(it.path,'evenodd'); ctx.globalAlpha=h.op??.85; ctx.strokeStyle=col; ctx.fillStyle=col;
  if(h.p==='solido'||e*k<3||many){ if(h.p!=='solido') ctx.globalAlpha*=.3; ctx.fill(it.path,'evenodd'); ctx.restore(); return }
  ctx.lineWidth=lw/k;
  if(h.p==='pontos'){ const r=Math.max(lw*1.2/k,e*.08); ctx.beginPath(); let i=0; for(let x=Math.floor(x0/e)*e;x<=x1+e;x+=e,i++){ const oy=(i%2)?e/2:0; for(let y=Math.floor(y0/e)*e-e;y<=y1+e;y+=e){ ctx.moveTo(x+r,y+oy); ctx.arc(x,y+oy,r,0,TAU) } } ctx.fill(); ctx.restore(); return }
  const a0=+(h.ang??0); const fam=h.p==='cruz'||h.p==='grade'?[a0,a0+90]:[a0];
  const cx=(x0+x1)/2, cy=(y0+y1)/2, R=Math.hypot(x1-x0,y1-y0)/2+e; ctx.beginPath();
  for(const a of fam){ const r=a*Math.PI/180, ux=Math.cos(r), uy=Math.sin(r), nx=-uy, ny=ux; const c0=Math.round((cx*nx+cy*ny)/e), n=Math.ceil(R/e);
    for(let i=-n;i<=n;i++){ const d=(c0+i)*e, px=nx*d, py=ny*d, t0=(cx-px)*ux+(cy-py)*uy; ctx.moveTo(px+ux*(t0-R),py+uy*(t0-R)); ctx.lineTo(px+ux*(t0+R),py+uy*(t0+R)) } }
  ctx.stroke(); ctx.restore() }
function hatchPreview(cv,h,color){ const W=cv.width,H=cv.height; const ctx=cv.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,W,H); if(!h||!h.p) return; const s=W/3.2; const hm=H/s;
  const path=new Path2D(); path.rect(0,0,3.2,hm); drawHatch(ctx,{a:{hach:h},bb:[0,0,3.2,hm],path,color},{s,D:1,tx:0,ty:H},{area:css('--area')},2) }
function hatchTex(h,col){ const N=64; const cv=document.createElement('canvas'); cv.width=cv.height=N; const x=cv.getContext('2d'); x.strokeStyle=col; x.fillStyle=col; x.lineWidth=5;
  if(h.p==='solido') x.fillRect(0,0,N,N); else if(h.p==='pontos'){ x.beginPath(); x.arc(N/2,N/2,8,0,TAU); x.fill() } else { x.beginPath(); x.moveTo(0,N/2); x.lineTo(N,N/2); if(h.p==='grade'||h.p==='cruz'){ x.moveTo(N/2,0); x.lineTo(N/2,N) } x.stroke() }
  const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; const e=Math.max(.05,+h.e||.5); t.repeat.set(1/e,1/e); t.rotation=(+(h.ang??0))*Math.PI/180; return t }

/* ======================= símbolos pontuais ======================= */
const SYMS=[
  {k:'ext',n:'Extintor',g:'Emergência e incêndio'},
  {k:'hid',n:'Hidrante',g:'Emergência e incêndio'},
  {k:'saida',n:'Saída de emergência',g:'Emergência e incêndio'},
  {k:'rota',n:'Rota de fuga',g:'Emergência e incêndio'},
  {k:'encontro',n:'Ponto de encontro',g:'Emergência e incêndio'},
  {k:'socorro',n:'Primeiros socorros',g:'Emergência e incêndio'},
  {k:'aten',n:'Atenção (perigo)',g:'Sinalização'},
  {k:'eletr',n:'Perigo: eletricidade',g:'Sinalização'},
  {k:'epi',n:'Uso obrigatório de EPI',g:'Sinalização'},
  {k:'proib',n:'Acesso proibido',g:'Sinalização'},
  {k:'qgbt',n:'Quadro elétrico',g:'Canteiro',txt:'QGBT'},
  {k:'poste',n:'Poste / entrada de energia',g:'Canteiro'},
  {k:'circ',n:'Circulação (seta dupla)',g:'Canteiro'},
  {k:'cacamba',n:'Caçamba de resíduos',g:'Canteiro'},
  {k:'bebedouro',n:'Bebedouro',g:'Canteiro'},
  {k:'texto',n:'Texto livre',g:'Canteiro'}
];
const SYMBY={}; SYMS.forEach((s,i)=>{s.i=i; SYMBY[s.k]=s});
const symSize=()=>symD()*2.6; // tamanho nominal do símbolo (m)
const symById=id=>Y_().find(s=>s.id===id);
const symItems=pav=>dataIdx().syms.get(pav)||NOITEMS;
const normRot=r=>((((+r||0)+180)%360)+360)%360-180;
function drawSymGlyph(ctx,t,u){
  const W='#ffffff', G='#0a8f4a', RD='#d71920', BL='#1360a8', OR='#ef7d00', YE='#f6d000', K='#161b20';
  const sq=f=>{ roundRect(ctx,-u,-u,2*u,2*u,u*.2); ctx.fillStyle=f; ctx.fill() };
  const tri=()=>{ ctx.beginPath(); ctx.moveTo(0,-u*1.02); ctx.lineTo(u*1.08,u*.86); ctx.lineTo(-u*1.08,u*.86); ctx.closePath(); ctx.fillStyle=YE; ctx.fill(); ctx.lineJoin='round'; ctx.lineWidth=u*.14; ctx.strokeStyle=K; ctx.stroke() };
  const bolt=(s,c,dy)=>{ const Pp=[[.18,-1],[-.5,.16],[-.04,.16],[-.22,1],[.5,-.24],[.04,-.24]]; ctx.beginPath(); Pp.forEach((p,i)=>{ const x=p[0]*s, y=p[1]*s+(dy||0); i?ctx.lineTo(x,y):ctx.moveTo(x,y) }); ctx.closePath(); ctx.fillStyle=c; ctx.fill() };
  const head=(x,y,a,s)=>{ ctx.save(); ctx.translate(x,y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(s,0); ctx.lineTo(-s*.6,-s*.75); ctx.lineTo(-s*.6,s*.75); ctx.closePath(); ctx.fill(); ctx.restore() };
  ctx.save(); ctx.lineCap='round';
  switch(t){
    case 'ext': sq(RD); ctx.fillStyle=W; roundRect(ctx,-u*.3,-u*.32,u*.6,u*1.02,u*.22); ctx.fill(); ctx.fillRect(-u*.13,-u*.58,u*.26,u*.24); ctx.strokeStyle=W; ctx.lineWidth=u*.13; ctx.beginPath(); ctx.moveTo(u*.1,-u*.48); ctx.quadraticCurveTo(u*.62,-u*.52,u*.55,u*.15); ctx.stroke(); break;
    case 'hid': sq(RD); ctx.fillStyle=W; ctx.font='700 '+(u*1.35)+'px "Titillium Web","Segoe UI",Arial,sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('H',0,u*.08); break;
    case 'saida': roundRect(ctx,-u*1.5,-u*.82,u*3,u*1.64,u*.18); ctx.fillStyle=G; ctx.fill(); ctx.strokeStyle=W; ctx.lineWidth=u*.13; ctx.strokeRect(u*.45,-u*.56,u*.66,u*1.12); ctx.beginPath(); ctx.moveTo(-u*1.15,0); ctx.lineTo(u*.02,0); ctx.stroke(); ctx.fillStyle=W; head(u*.12,0,0,u*.34); break;
    case 'rota': ctx.beginPath(); ctx.moveTo(-u,-u*.34); ctx.lineTo(u*.12,-u*.34); ctx.lineTo(u*.12,-u*.82); ctx.lineTo(u*1.05,0); ctx.lineTo(u*.12,u*.82); ctx.lineTo(u*.12,u*.34); ctx.lineTo(-u,u*.34); ctx.closePath(); ctx.fillStyle=G; ctx.fill(); ctx.lineJoin='round'; ctx.strokeStyle=W; ctx.lineWidth=u*.08; ctx.stroke(); break;
    case 'encontro': sq(G); ctx.fillStyle=W; for(let i=0;i<4;i++){ ctx.save(); ctx.rotate(i*Math.PI/2); ctx.beginPath(); ctx.moveTo(0,-u*.2); ctx.lineTo(-u*.26,-u*.64); ctx.lineTo(u*.26,-u*.64); ctx.closePath(); ctx.fill(); ctx.restore() } ctx.beginPath(); ctx.arc(0,0,u*.12,0,TAU); ctx.fill(); break;
    case 'socorro': sq(G); ctx.fillStyle=W; ctx.fillRect(-u*.2,-u*.62,u*.4,u*1.24); ctx.fillRect(-u*.62,-u*.2,u*1.24,u*.4); break;
    case 'aten': tri(); ctx.fillStyle=K; ctx.fillRect(-u*.09,-u*.42,u*.18,u*.7); ctx.beginPath(); ctx.arc(0,u*.55,u*.11,0,TAU); ctx.fill(); break;
    case 'eletr': tri(); bolt(u*.5,K,u*.14); break;
    case 'epi': ctx.beginPath(); ctx.arc(0,0,u,0,TAU); ctx.fillStyle=BL; ctx.fill(); ctx.fillStyle=W; ctx.beginPath(); ctx.arc(0,u*.18,u*.52,Math.PI,0); ctx.closePath(); ctx.fill(); roundRect(ctx,-u*.72,u*.14,u*1.44,u*.2,u*.08); ctx.fill(); ctx.fillRect(-u*.07,-u*.42,u*.14,u*.2); break;
    case 'proib': ctx.beginPath(); ctx.arc(0,0,u*.9,0,TAU); ctx.fillStyle=W; ctx.fill(); ctx.lineWidth=u*.2; ctx.strokeStyle=RD; ctx.stroke(); ctx.beginPath(); ctx.moveTo(-u*.62,-u*.62); ctx.lineTo(u*.62,u*.62); ctx.stroke(); break;
    case 'qgbt': ctx.fillStyle=OR; ctx.fillRect(-u*.66,-u,u*1.32,u*2); ctx.strokeStyle='#7a3d00'; ctx.lineWidth=u*.08; ctx.strokeRect(-u*.66,-u,u*1.32,u*2); bolt(u*.62,K,0); break;
    case 'poste': ctx.beginPath(); ctx.arc(0,0,u*.8,0,TAU); ctx.fillStyle=OR; ctx.fill(); ctx.lineWidth=u*.1; ctx.strokeStyle='#7a3d00'; ctx.stroke(); ctx.beginPath(); ctx.arc(0,0,u*.22,0,TAU); ctx.fillStyle='#7a3d00'; ctx.fill(); break;
    case 'circ': ctx.strokeStyle='#36a447'; ctx.fillStyle='#36a447'; ctx.lineWidth=u*.13; ctx.beginPath(); ctx.moveTo(-u*.7,0); ctx.lineTo(u*.7,0); ctx.stroke(); head(u*.76,0,0,u*.34); head(-u*.76,0,Math.PI,u*.34); break;
    case 'cacamba': ctx.beginPath(); ctx.moveTo(-u*1.05,-u*.55); ctx.lineTo(u*1.05,-u*.55); ctx.lineTo(u*.75,u*.6); ctx.lineTo(-u*.75,u*.6); ctx.closePath(); ctx.fillStyle='#8a949c'; ctx.fill(); ctx.lineWidth=u*.1; ctx.strokeStyle='#3d464e'; ctx.stroke(); ctx.beginPath(); for(const x of [-.4,0,.4]){ ctx.moveTo(x*u,-u*.35); ctx.lineTo(x*u*.85,u*.42) } ctx.lineWidth=u*.07; ctx.stroke(); break;
    case 'bebedouro': sq(BL); ctx.fillStyle=W; ctx.beginPath(); ctx.moveTo(0,-u*.62); ctx.bezierCurveTo(u*.5,-u*.05,u*.48,u*.58,0,u*.58); ctx.bezierCurveTo(-u*.48,u*.58,-u*.5,-u*.05,0,-u*.62); ctx.fill(); break;
  }
  ctx.restore() }
const symExt=t=>t==='saida'?1.6:1.12;
// desenha o símbolo centrado em (X,Y) px; u = meio-tamanho em px; devolve a caixa
function drawSym(ctx,s,X,Y,u,ink){ const r=(+s.rot||0)*Math.PI/180;
  if(s.t==='texto'){ const fs=u*1.1; ctx.font='600 '+fs+'px "Source Sans 3","Segoe UI",Arial,sans-serif'; const lines=String(s.txt||'Texto').split('\n'); const w=Math.max(...lines.map(l=>ctx.measureText(l).width));
    ctx.save(); ctx.translate(X,Y); ctx.rotate(-r); ctx.fillStyle=ink; ctx.textAlign='center'; ctx.textBaseline='middle'; lines.forEach((l,i)=>ctx.fillText(l,0,(i-(lines.length-1)/2)*fs*1.15)); ctx.restore();
    const R=Math.hypot(w/2,lines.length*fs*.6)+2; return [X-R,Y-R,X+R,Y+R] }
  ctx.save(); ctx.translate(X,Y); ctx.rotate(-r); drawSymGlyph(ctx,s.t,u); ctx.restore();
  const ex=symExt(s.t); const box=[X-u*ex,Y-u*ex,X+u*ex,Y+u*ex];
  if(s.txt&&u>2.5){ const fs=u*.72; ctx.font='600 '+fs+'px "Source Sans 3","Segoe UI",Arial,sans-serif'; ctx.fillStyle=ink; ctx.textAlign='left'; ctx.textBaseline='middle'; const tx=X+u*ex+u*.25; ctx.fillText(s.txt,tx,Y); box[2]=tx+ctx.measureText(s.txt).width }
  return box }
function drawSyms(ctx,st,V,ink,o){ const its=symItems(st.name); const out=[]; const u0=symSize()*V.s*V.D/2; if(u0<1.2) return out; ctx.setTransform(1,0,0,1,0,0);
  for(const it of its){ const p=(S.symTmp&&S.symTmp.id===it.s.id)?S.symTmp.p:it.p; const X=V.D*(p[0]*V.s+V.tx), Y=V.D*(-p[1]*V.s+V.ty); const u=u0*(+it.s.esc||1);
    const b=drawSym(ctx,it.s,X,Y,u,ink);
    if(o&&o.selId===it.s.id){ const g=3*V.D; ctx.save(); ctx.setLineDash([4*V.D,3*V.D]); ctx.strokeStyle=o.selC; ctx.lineWidth=1.5*V.D; ctx.strokeRect(b[0]-g,b[1]-g,b[2]-b[0]+2*g,b[3]-b[1]+2*g); ctx.restore() }
    out.push({id:it.s.id,b:b.map(v=>v/V.D)}) }
  return out }
function symCanvas(s,u){ const m=document.createElement('canvas').getContext('2d'); let w=u*symExt(s.t)*2+6, h=w, tw=0;
  if(s.t==='texto'){ m.font='600 '+(u*1.1)+'px "Source Sans 3",sans-serif'; const lines=String(s.txt||'Texto').split('\n'); w=Math.max(...lines.map(l=>m.measureText(l).width))+10; h=lines.length*u*1.3+10 }
  else if(s.txt){ m.font='600 '+(u*.72)+'px "Source Sans 3",sans-serif'; tw=m.measureText(s.txt).width+u*.5 }
  const c=document.createElement('canvas'); c.width=Math.ceil(w+tw*2); c.height=Math.ceil(h); const x=c.getContext('2d');
  if(s.t==='texto'){ x.fillStyle='rgba(255,255,255,.85)'; roundRect(x,0,0,c.width,c.height,6); x.fill() }
  drawSym(x,s,c.width/2,c.height/2,u,'#1b2733'); return c }
function paintSymIcon(cv,t,rot){ if(!cv) return; const x=cv.getContext('2d'); x.setTransform(1,0,0,1,0,0); x.clearRect(0,0,cv.width,cv.height); const u=cv.width*(t==='saida'?.29:.4);
  if(t==='texto'){ x.fillStyle=css('--ink'); x.font='700 '+(cv.width*.5)+'px "Source Sans 3",sans-serif'; x.textAlign='center'; x.textBaseline='middle'; x.fillText('Aa',cv.width/2,cv.height/2); return }
  x.save(); x.translate(cv.width/2,cv.height/2); x.rotate(-(rot||0)*Math.PI/180); drawSymGlyph(x,t,u); x.restore() }
let SBOX=[];
const symAt=(x,y)=>{ for(let i=SBOX.length-1;i>=0;i--){ const b=SBOX[i].b; if(x>=b[0]-3&&x<=b[2]+3&&y>=b[1]-3&&y<=b[3]+3) return SBOX[i].id } return null };
function openSymPalette(){ if(!canEdit()) return; if(!S.res){ toast('Carregue um modelo IFC primeiro.'); return } if(S.mode&&S.mode.k==='draw'){ toast('Conclua ou cancele o desenho da área antes.'); return } S.mode={k:'sympick'}; setView('plan'); renderDrawbar() }
async function placeSym(x,y){ const m=S.mode; const d=SYMBY[m.t]; const ab=m2abs([x,y]);
  const s={id:uid('s-'),pav:S.pav,t:m.t,x:ab[0],y:ab[1],rot:normRot(m.rot),esc:1,txt:d.txt||'',criado:new Date().toISOString()};
  if(m.t==='texto'){ openSheet('Texto na planta',`<div class="fld"><label for="txT">Texto</label><textarea id="txT" placeholder="Ex.: Poço"></textarea></div>`,`<button class="btn ghost" id="txC">Cancelar</button><button class="btn" id="txOk">Colocar</button>`);
    $('txC').onclick=closeSheet; $('txOk').onclick=async()=>{ const t=$('txT').value.trim(); if(!t){ closeSheet(); return } s.txt=t; $('txOk').disabled=true; const ok=await Store.put('simbolos',s); if(ok){ closeSheet(); afterDataChange() } else if($('txOk')) $('txOk').disabled=false }; return }
  if(await Store.put('simbolos',s)){ afterDataChange(); toast(d.n+' colocado. Clique de novo para colocar outro, ou Concluir.',2200) } }
async function delSym(id){ if(!canEdit()) return; const y=symById(id); if(!y) return; if(S.sel&&S.sel.id===id) S.sel=null; await Store.del('simbolos',id); afterDataChange(); toast((SYMBY[y.t]||{n:'Símbolo'}).n+' excluído.',1800) }
let symSaveT=null; function symLive(y){ const i=S.syms.findIndex(x=>x.id===y.id); if(i>=0) S.syms[i]=y; invalidateData(); reqPlan(); clearTimeout(symSaveT); symSaveT=setTimeout(()=>{ Store.put('simbolos',y).then(()=>{ build3DLabels() }) },600) }
function renderSymDetail(d,y){ const df=SYMBY[y.t]||{n:y.t}; const ro=!!(S.readOnly||S.rev);
  d.innerHTML=`<h2><span>Símbolo</span><button class="btn sm ghost" id="dX">Fechar</button></h2>
    <div class="fhead"><canvas id="symIco" width="88" height="88" style="width:44px;height:44px"></canvas><div><h3 style="color:var(--ink)">${esc(df.n)}</h3><small>${esc(y.pav)}${y.txt&&y.t!=='texto'?' · '+esc(y.txt):''}</small></div></div>
    ${ro?'<p class="muted" style="margin:.4em 0 0">Somente leitura.</p>':`<div style="display:grid;gap:10px">
      <div class="fld"><label for="yTxt">${y.t==='texto'?'Texto':'Legenda ao lado (opcional)'}</label>${y.t==='texto'?`<textarea id="yTxt">${esc(y.txt||'')}</textarea>`:`<input id="yTxt" value="${esc(y.txt||'')}" placeholder="${y.t==='ext'?'Ex.: PQS 4 kg':y.t==='epi'?'Ex.: capacete e óculos':y.t==='qgbt'?'Ex.: QGBT':'Opcional'}">`}</div>
      <div class="rng"><label for="yRot">Rotação</label><input type="range" id="yRot" min="-180" max="180" step="5" value="${normRot(y.rot)}"><output id="yRotO">${normRot(y.rot)}°</output></div>
      <div class="rng"><label for="yEsc">Tamanho</label><input type="range" id="yEsc" min="40" max="400" step="10" value="${Math.round((+y.esc||1)*100)}"><output id="yEscO">${Math.round((+y.esc||1)*100)}%</output></div></div>
      <p class="muted" style="margin:.6em 0 0;font-size:.8rem">Arraste o símbolo na planta para mudar de lugar. A tecla Delete apaga o símbolo selecionado.</p>
      <div class="acts"><button class="btn sm ghost" id="yRl">⟲ 45°</button><button class="btn sm ghost" id="yRr">⟳ 45°</button><button class="btn sm ghost" id="yDup">Duplicar</button><button class="btn sm danger" id="yDel">Excluir</button></div>`}`;
  d.dataset.sid=y.id; paintSymIcon($('symIco'),y.t,y.rot);
  if(ro) return;
  const setRot=v=>{ y.rot=normRot(v); $('yRot').value=y.rot; $('yRotO').textContent=y.rot+'°'; paintSymIcon($('symIco'),y.t,y.rot); symLive(y) };
  $('yTxt').oninput=()=>{ y.txt=$('yTxt').value; symLive(y) };
  $('yRot').oninput=()=>setRot(+$('yRot').value);
  $('yEsc').oninput=()=>{ y.esc=+$('yEsc').value/100; $('yEscO').textContent=$('yEsc').value+'%'; symLive(y) };
  $('yRl').onclick=()=>setRot((+y.rot||0)+45); $('yRr').onclick=()=>setRot((+y.rot||0)-45);
  $('yDel').onclick=()=>delSym(y.id);
  $('yDup').onclick=async()=>{ const n=clone(y); n.id=uid('s-'); const off=symSize()*1.4; n.x=+(n.x+off).toFixed(3); n.criado=new Date().toISOString(); if(await Store.put('simbolos',n)){ afterDataChange(); select({k:'s',id:n.id}) } };
}

/* ======================= desenho em linha reta (orto, como no AutoCAD) ======================= */
let lastPlanEv=null;
function orthoStep(ev){ const sh=!!(ev&&ev.shiftKey); const o=+S.orto||0; return sh?(o?0:90):o }
function setOrto(v){ S.orto=+v||0; lsSet('mr_orto',S.orto); renderDrawbar(); if(lastPlanEv&&S.mode&&S.mode.k==='draw') hoverTip(lastPlanEv) }
function insideOther(x,y){ const st=S.stByName.get(S.pav); if(!st) return {ok:false,msg:'Escolha um pavimento.',short:'—'}; const ex=S.mode&&S.mode.aid;
  for(const a of rawAreasOn(st.name,ex)) if(inPoly(a.pts,x,y)&&!a.holes.some(h=>inPoly(h,x,y))) return {ok:false,msg:'Esse ponto já está dentro de “'+(a.a.titulo||'outra área')+'”. A área registrada antes tem prioridade.',short:'dentro de '+(a.a.titulo||'outra área')};
  return null }
// procura, sobre a linha orto, um ponto de encontro com bordas ou alinhamento com cantos perto do cursor
function trackOnRay(L,u,t){ const st=S.stByName.get(S.pav); const p=[L[0]+u[0]*t,L[1]+u[1]*t]; const tolV=10/P.s, tolE=8/P.s; let best=null;
  const consider=(tt,why,d,area,ref)=>{ if(tt<=1e-4) return; if(!best||d<best.d) best={t:tt,why,d,area,ref} };
  const ar=rawAreasOn(st.name,S.mode.aid); const verts=[], segs=[];
  for(const a of ar) for(const r of [a.pts,...a.holes]){ for(const q of r) verts.push([q,true]); for(let i=0,j=r.length-1;i<r.length;j=i++) segs.push([r[j][0],r[j][1],r[i][0],r[i][1],true]) }
  const g=stGrid(st); const seen=new Set();
  for(let cx=Math.floor(p[0]-tolV);cx<=Math.floor(p[0]+tolV);cx++) for(let cy=Math.floor(p[1]-tolV);cy<=Math.floor(p[1]+tolV);cy++){ const l=g.get(cx+','+cy); if(!l) continue;
    for(const e of l){ if(seen.has(e)) continue; seen.add(e); const s=geo2(e).segs; for(let i=0;i<s.length;i+=4){ verts.push([[s[i],s[i+1]],false],[[s[i+2],s[i+3]],false]); segs.push([s[i],s[i+1],s[i+2],s[i+3],false]) } } }
  for(const [q,isA] of verts){ const d=Math.hypot(q[0]-p[0],q[1]-p[1]); if(d>tolV) continue; const tt=(q[0]-L[0])*u[0]+(q[1]-L[1])*u[1]; const off=Math.abs((q[0]-L[0])*u[1]-(q[1]-L[1])*u[0]); const on=off<1e-3; consider(tt,on?(isA?'canto da área vizinha':'canto'):'alinhado ao canto',d*.6,isA&&on,on?null:q) }
  for(const q of S.mode.pts.slice(0,-1)){ const tt=(q[0]-L[0])*u[0]+(q[1]-L[1])*u[1]; if(Math.abs(tt-t)<tolV){ const off=Math.abs((q[0]-L[0])*u[1]-(q[1]-L[1])*u[0]); const on=off<1e-3; consider(tt,on?'ponto já marcado':'alinhado a um ponto marcado',Math.abs(tt-t)*.7,false,on?null:q) } }
  for(const [ax,ay,bx,by,isA] of segs){ const dx=bx-ax,dy=by-ay; const den=u[0]*dy-u[1]*dx; if(Math.abs(den)<1e-9) continue; const tt=((ax-L[0])*dy-(ay-L[1])*dx)/den; const ss=((ax-L[0])*u[1]-(ay-L[1])*u[0])/den; if(ss<-1e-6||ss>1+1e-6) continue; const d=Math.abs(tt-t); if(d<tolE) consider(tt,isA?'borda da área vizinha':'encontra a borda',d,isA,null) }
  return best }
function drawCandidate(mx,my,ev){ const m=S.mode; m.dir=null; m.align=null; m.ortho=false; const step=m.pts.length?orthoStep(ev):0;
  if(!step){ const c=drawPointCheck(mx,my); if(m.pts.length){ const L=m.pts[m.pts.length-1]; const dx=(c.ok?c.x:mx)-L[0],dy=(c.ok?c.y:my)-L[1],l=Math.hypot(dx,dy); if(l>1e-6) m.dir=[dx/l,dy/l] } return c }
  const L=m.pts[m.pts.length-1]; const sr=step*Math.PI/180; let ang=Math.atan2(my-L[1],mx-L[0]); ang=Math.round(ang/sr)*sr; const u=[Math.cos(ang),Math.sin(ang)].map(v=>Math.abs(v)<1e-12?0:v);
  let t=Math.max(0,(mx-L[0])*u[0]+(my-L[1])*u[1]); m.dir=u; m.ortho=true;
  const tr=trackOnRay(L,u,t); if(tr){ t=tr.t; m.align=tr.ref }
  const x=L[0]+u[0]*t, y=L[1]+u[1]*t;
  if(!(tr&&tr.area)){ const bad=insideOther(x,y); if(bad) return bad }
  return {ok:true,x,y,snap:!!tr,why:tr?tr.why:'',ortho:true} }
function addByLength(v){ const m=S.mode; if(!m||m.k!=='draw') return; if(!m.pts.length){ toast('Marque o primeiro ponto com o mouse; depois digite o comprimento.'); return }
  const len=parseFloat(String(v).replace(',','.')); if(!(len>0)){ toast('Digite um comprimento em metros, como 3,5.'); return }
  const u=m.dir; if(!u){ toast('Aponte o mouse na direção do segmento e digite o comprimento.'); return }
  const L=m.pts[m.pts.length-1]; const x=L[0]+u[0]*len, y=L[1]+u[1]*len; const bad=insideOther(x,y); if(bad){ toast(bad.msg,2600); return }
  m.pts.push([+x.toFixed(3),+y.toFixed(3)]); m.hover=null; renderDrawbar(); if(lastPlanEv) hoverTip(lastPlanEv); reqPlan() }
['keydown','keyup'].forEach(tp=>document.addEventListener(tp,ev=>{ if(ev.key!=='Shift'||!S.mode||S.mode.k!=='draw'||!lastPlanEv) return; lastPlanEv=Object.assign({},lastPlanEv,{shiftKey:tp==='keydown'}); hoverTip(lastPlanEv) }));

/* ======================= revisões ======================= */
const revsOf=pav=>S.revs.filter(r=>r.pav===pav).sort((a,b)=>(parseInt(a.rev,10)||0)-(parseInt(b.rev,10)||0)||String(a.criado).localeCompare(String(b.criado)));
const lastRev=pav=>{ const l=revsOf(pav); return l[l.length-1]||null };
const nextRevNum=pav=>{ const l=revsOf(pav); return pad(l.length?Math.max(...l.map(r=>parseInt(r.rev,10)||0))+1:1) };
const STRIPK=new Set(['atualizado','criado']);
function stable(o){ if(Array.isArray(o)) return '['+o.map(stable).join(',')+']'; if(o&&typeof o==='object') return '{'+Object.keys(o).filter(k=>!STRIPK.has(k)&&k[0]!=='_').sort().map(k=>JSON.stringify(k)+':'+stable(o[k])).join(',')+'}'; return JSON.stringify(o) }
const liveOf=pav=>({areas:S.areas.filter(a=>a.pav===pav),syms:S.syms.filter(s=>s.pav===pav)});
const byId=(x,y)=>x.id<y.id?-1:1;
const sigOf=(areas,syms)=>stable({a:areas.slice().sort(byId),s:syms.slice().sort(byId)});
function changedSince(pav){ const r=lastRev(pav); if(!r) return true; const l=liveOf(pav); return sigOf(l.areas,l.syms)!==sigOf(r.areas||[],r.syms||[]) }
const curRev=()=>S.rev?S.revs.find(r=>r.id===S.rev)||null:null;
function canEdit(){ if(S.readOnly){ roMsg(); return false } if(S.rev){ const r=curRev(); toast('Você está vendo a revisão R'+(r?r.rev:'')+'. Volte à versão atual para editar.'); return false } return true }
function renderRevs(){ const C=$('revList'); const pav=S.pav; $('revTtl').textContent='Revisões'+(pav?' · '+pav:''); if(!pav||!S.res){ C.innerHTML='<span class="muted">Carregue um modelo IFC.</span>'; $('bRev').disabled=true; renderRevBar(); return }
  const l=revsOf(pav).slice().reverse(); const lr=lastRev(pav); const ch=changedSince(pav);
  C.innerHTML=`<button class="rv" data-r="" aria-current="${!S.rev}"><b>Atual</b><span class="pill ${lr&&!ch?'ok':'warn'}">${lr?(ch?'alterada desde a R'+esc(lr.rev):'igual à R'+esc(lr.rev)):'nenhuma revisão emitida'}</span></button>`+
    l.map(r=>`<button class="rv" data-r="${esc(r.id)}" aria-current="${S.rev===r.id}"><b>R${esc(r.rev)}</b><span class="mono">${fmtD(r.data)}</span><small>${esc(r.desc||'Sem descrição')} · ${(r.areas||[]).length} áreas · ${(r.syms||[]).length} símbolos</small></button>`).join('');
  C.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>viewRev(b.dataset.r||null));
  $('bRev').disabled=!!S.rev||S.readOnly; renderRevBar() }
function renderRevBar(){ const b=$('revbar'); const r=curRev(); if(!r){ b.hidden=true; b.innerHTML=''; return } b.hidden=false;
  b.innerHTML=`<span>Vendo a <b>R${esc(r.rev)}</b> de ${fmtD(r.data)} · ${esc(r.pav)} · somente leitura</span><button class="btn sm" id="rvBack">Voltar à atual</button>${S.readOnly?'':'<button class="btn sm ghost" id="rvRest">Restaurar esta revisão</button><button class="btn sm danger" id="rvDel">Excluir</button>'}`;
  $('rvBack').onclick=()=>viewRev(null); if($('rvRest')) $('rvRest').onclick=()=>restoreRev(r.id); if($('rvDel')) $('rvDel').onclick=()=>deleteRev(r.id) }
function viewRev(id){ if(S.mode) endMode(); S.rev=id||null; const r=curRev(); if(r&&S.pav!==r.pav&&S.stByName.get(r.pav)){ S.pav=r.pav; $('selPav').value=r.pav; applyCut() } S.sel=null; afterDataChange(); if(S.view==='plan') fitPlan() }
async function emitRev(pav,n,data,desc){ const l=liveOf(pav); const strip=o=>{ const c=clone(o); delete c.atualizado; return c };
  const r={id:uid('r-'),pav,rev:n,data,desc:desc||'',areas:l.areas.map(strip),syms:l.syms.map(strip),criado:new Date().toISOString()};
  const ok=await Store.put('revisoes',r); if(ok){ const pk=bgKey(S.stByName.get(pav)||{name:pav}); S.cfg.pranchas[pk]=Object.assign({},S.cfg.pranchas[pk]||{},{revisao:n,data}); Store.saveCfg() }
  afterDataChange(); return ok?r:null }
function revForm(){ if(!canEdit()) return; const pav=S.pav; if(!pav) return; const lr=lastRev(pav); const l=liveOf(pav); const same=lr&&!changedSince(pav);
  openSheet('Emitir revisão · '+pav,`<p class="muted" style="margin-top:0">Guarda uma cópia do mapa deste pavimento como está agora (${l.areas.length} áreas e ${l.syms.length} símbolos). A revisão pode ser reaberta, exportada ou restaurada depois, e aparece no quadro de revisões da prancha.</p>
    ${same?`<p class="muted" style="color:var(--warn)">Nada mudou desde a R${esc(lr.rev)}.</p>`:''}
    <form class="fg" id="fR" autocomplete="off"><div class="fld"><label for="rNum">Revisão</label><input id="rNum" value="${nextRevNum(pav)}"></div><div class="fld"><label for="rDat">Data</label><input type="date" id="rDat" value="${today()}"></div>
    <div class="fld full"><label for="rDesc">O que mudou</label><input id="rDesc" placeholder="Ex.: betoneira mudou para o fundo do terreno" value="${lr?'':'Emissão inicial'}"></div></form>`,
    `<span class="msg" id="rMsg"></span><button class="btn ghost" id="rC">Cancelar</button><button class="btn" id="rOk">Emitir</button>`);
  $('rC').onclick=closeSheet;
  $('rOk').onclick=async()=>{ const n=$('rNum').value.trim(); const msg=$('rMsg'); if(!n){ msg.textContent='Informe o número da revisão.'; msg.className='msg err'; return } if(revsOf(pav).some(r=>r.rev===n)){ msg.textContent='Já existe a R'+n+' neste pavimento.'; msg.className='msg err'; return }
    const dt=$('rDat').value||today(), desc=$('rDesc').value.trim(); closeSheet(); if(await emitRev(pav,n,dt,desc)) toast('Revisão R'+n+' emitida.') } }
function restoreRev(id){ const r=S.revs.find(x=>x.id===id); if(!r||S.readOnly) return;
  confirmSheet('Restaurar a R'+r.rev+'?','O mapa atual do '+r.pav+' é substituído pelo da R'+r.rev+' ('+(r.areas||[]).length+' áreas e '+(r.syms||[]).length+' símbolos). As revisões emitidas continuam guardadas; se quiser manter o estado atual, emita uma revisão dele antes.','Restaurar',async()=>{
    const l=liveOf(r.pav), em=new Date().toISOString(), nova=o=>Object.assign(clone(o),{atualizado:em}); const A=(r.areas||[]).map(nova), Y=(r.syms||[]).map(nova);
    const fora=(l,n)=>{ const ids=new Set(n.map(x=>x.id)); return l.filter(x=>!ids.has(x.id)).map(x=>x.id) }; const xA=fora(l.areas,A), xY=fora(l.syms,Y);
    toast('Restaurando…',20000); const res=Store.kind==='db'?await Store.trocar([...A.map(a=>['areas',a]),...Y.map(y=>['simbolos',y])],[['areas',xA],['simbolos',xY]]):'ok';
    if(res==='nada'){ toast('A R'+r.rev+' não foi restaurada: o mapa atual continua como estava. Confira a internet e tente de novo.',8000); return }
    const juntar=(l,n,x)=>{ const ids=new Set([...n.map(o=>o.id),...(res==='ok'?x:[])]); return l.filter(o=>!ids.has(o.id)).concat(n) }; S.areas=juntar(S.areas,A,xA); S.syms=juntar(S.syms,Y,xY); if(Store.kind!=='db') Store.persistLocal();
    S.rev=null; S.sel=null; afterDataChange(); toast(res==='ok'?'R'+r.rev+' restaurada como versão atual.':'As áreas da R'+r.rev+' voltaram, mas a internet caiu antes de tirar as que não estavam nela. Restaure de novo para terminar.',res==='ok'?4000:9000) }) }
function deleteRev(id){ const r=S.revs.find(x=>x.id===id); if(!r||S.readOnly) return; confirmSheet('Excluir a R'+r.rev+'?','A cópia guardada desta revisão do '+r.pav+' é apagada. O mapa atual não muda.','Excluir',async()=>{ if(S.rev===id) S.rev=null; await Store.del('revisoes',id); afterDataChange() }) }
$('bRev').onclick=revForm;

/* ======================= sugestões pelo IFC (bordas de laje e aberturas) ======================= */
const R3=p=>[Math.round(p[0]*1000)/1000,Math.round(p[1]*1000)/1000];
function trisMP(t){ const out=[]; for(let i=0;i<t.length;i+=6){ const a=R3([t[i],t[i+1]]),b=R3([t[i+2],t[i+3]]),c=R3([t[i+4],t[i+5]]); const ar=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); if(Math.abs(ar)<1e-6) continue; out.push([[a,b,c,a]]) } return out }
function pcSafe(fn,a,rest){ try{ return fn(a,...rest) }catch(e){ let acc=a; for(const x of rest){ try{ acc=fn(acc,x) }catch(e2){ console.warn('geometria',e2&&e2.message) } } return acc } }
function unionAll(list){ let cur=list.filter(x=>x&&x.length); if(!cur.length) return []; while(cur.length>1){ const nx=[]; for(let i=0;i<cur.length;i+=12) nx.push(pcSafe(polygonClipping.union,cur[i],cur.slice(i+1,i+12))); cur=nx } return cur[0] }
function slabFootprint(st){ const parts=[]; for(const e of st.els){ if(e.cat!=='slab'&&e.cat!=='mid') continue; const tr=trisMP(geo2(e).tris); if(tr.length) parts.push(unionAll(tr)) } if(!parts.length) return null;
  let fp=unionAll(parts);
  // fechamento morfológico: junta lajes separadas por frestas pequenas (até 2×CLOSE) e some com as frestas entre peças
  const CLOSE=.25; const dil=unionAll(fp.map(poly=>unionAll([poly,...poly.flatMap(r=>stripRects(r,CLOSE))])));
  const er=unionAll(dil.flatMap(poly=>poly.flatMap(r=>stripRects(r,CLOSE)))); fp=dil; if(er.length) fp=pcSafe(polygonClipping.difference,dil,[er]);
  const vs=[]; for(const e of st.els){ const g=geo2(e); if(!g.vtris) continue; for(const vt of g.vtris){ const tr=trisMP(vt); if(tr.length) vs.push(unionAll(tr)) } }
  if(vs.length) fp=pcSafe(polygonClipping.difference,fp,[unionAll(vs)]); return fp }
function cleanRing(r){ r=unC(r); let out=r.slice(); for(let pass=0;pass<3;pass++){ const nx=[]; for(let i=0;i<out.length;i++){ const a=out[(i-1+out.length)%out.length], b=out[i], c=out[(i+1)%out.length]; if(Math.hypot(b[0]-a[0],b[1]-a[1])<.005) continue; const cr=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]); if(Math.abs(cr)<1e-4) continue; nx.push(b) } if(nx.length===out.length) break; out=nx; if(out.length<3) break } return out }
function stripRects(ring,w){ const out=[]; const r=unC(ring); for(let i=0;i<r.length;i++){ const A=r[i],B=r[(i+1)%r.length]; const dx=B[0]-A[0],dy=B[1]-A[1],L=Math.hypot(dx,dy); if(L<1e-3) continue; const nx=-dy/L*w, ny=dx/L*w; const q=[R3([A[0]+nx,A[1]+ny]),R3([B[0]+nx,B[1]+ny]),R3([B[0]-nx,B[1]-ny]),R3([A[0]-nx,A[1]-ny])]; out.push([[...q,q[0]]]) } return out }
const SUG={per:{t:'Periferia da laje',r:[['aci','G','Queda de altura'],['aci','M','Queda de materiais']],obs:'Sugerida pelo modelo (borda da laje). Conferir guarda-corpo e rodapé conforme a NR-18.',h:{p:'diag',c:'risco',e:.4,ang:45,op:.8}},
  abe:{t:'Abertura no piso',r:[['aci','G','Queda de altura (abertura no piso)'],['aci','M','Queda de materiais']],obs:'Sugerida pelo modelo (shaft, poço ou vão sem laje). Conferir fechamento ou guarda-corpo conforme a NR-18.',h:{p:'cruz',c:'risco',e:.3,ang:45,op:.8}}};
function sugCompute(st,o){ const fp=slabFootprint(st); if(!fp||!fp.length) return []; const out=[];
  for(const poly of fp){ const outer=poly[0]; if(polyArea(unC(outer))<4) continue;
    if(o.per){ const band=pcSafe(polygonClipping.intersection,unionAll(stripRects(outer,o.w)),[[outer]]); if(band.length) out.push({tipo:'per',geom:band}) }
    if(o.abe) for(const h of poly.slice(1)){ const hr=unC(h); const ar=polyArea(hr); const bb=bboxOf(hr); let per=0; for(let i=0;i<hr.length;i++){ const a=hr[i],b=hr[(i+1)%hr.length]; per+=Math.hypot(b[0]-a[0],b[1]-a[1]) } if(ar<o.min||Math.min(bb[2]-bb[0],bb[3]-bb[1])<.4||2*ar/per<.2) continue; out.push({tipo:'abe',geom:unionAll([[h],...stripRects(h,o.w2)])}) } }
  return out }
async function sugCreate(sel,o,onProg){ let n=0, nA=0;
  for(let i=0;i<sel.length;i++){ const st=sel[i]; onProg&&onProg(i,st); await sleep(15);
    if(o.rep) for(const a of S.areas.filter(a=>a.pav===st.name&&a.sug)) await Store.del('areas',a.id);
    let res=[]; try{ res=sugCompute(st,o) }catch(e){ console.warn('sugestão',st.name,e); continue }
    for(const r of res){ const others=rawAreasOn(st.name,null).map(a=>[ringC(a.pts),...a.holes.map(ringC)]); let g=r.geom; if(others.length) g=pcSafe(polygonClipping.difference,g,others);
      for(const poly of g){ const pts=cleanRing(poly[0]); if(pts.length<3) continue; const holes=poly.slice(1).map(cleanRing).filter(h=>h.length>=3); const ar=polyArea(pts)-holes.reduce((s,h)=>s+polyArea(h),0); if(ar<(r.tipo==='per'?1:.3)) continue;
        const Pp=SUG[r.tipo]; const a={id:uid('a-'),pav:st.name,titulo:Pp.t,riscos:Pp.r.map(([g2,i2,ag])=>({g:g2,i:i2,ag})),trab:'',obs:Pp.obs,sug:true,hach:Object.assign({},Pp.h),pts:pts.map(p=>m2abs(p)),criado:new Date().toISOString()};
        if(holes.length) a.holes=holes.map(h=>h.map(p=>m2abs(p)));
        if(await Store.put('areas',a)){ n++; if(r.tipo==='abe') nA++ } if(Store.kind==='db') await sleep(30) } } }
  return {n,nA} }
function sugForm(){ if(!canEdit()) return; if(!S.res){ toast('Carregue um modelo IFC primeiro.'); return } if(!window.polygonClipping){ toast('A biblioteca de geometria não carregou. Verifique a conexão.'); return } if(S.mode) endMode();
  const sts=S.storeys.filter(s=>s.els.some(e=>e.cat==='slab')); if(!sts.length){ toast('O modelo não tem lajes para analisar.'); return } const low=Math.min(...sts.map(s=>s.elev));
  openSheet('Sugerir riscos pelo modelo',`<p class="muted" style="margin-top:0">O painel procura no IFC as <b>bordas das lajes</b> e as <b>aberturas no piso</b> (shafts, poço do elevador, vãos sem laje) e cria áreas de queda de altura nos pavimentos escolhidos. Elas vêm hachuradas e marcadas como sugestão: revise e apague o que não se aplica à fase atual da obra.</p>
    <div class="fsec" style="display:block">Pavimentos</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin:8px 0 14px" id="gSts">${sts.slice().reverse().map(s=>`<label class="chk"><input type="checkbox" data-s="${esc(s.name)}" ${s.elev>low+.5?'checked':''}>${esc(s.name)}</label>`).join('')}</div>
    <div class="fg"><label class="chk"><input type="checkbox" id="gPer" checked><span>Periferia das lajes</span></label><div class="fld"><label for="gW">Largura da faixa na borda (m)</label><input id="gW" inputmode="decimal" value="1,0"></div>
    <label class="chk"><input type="checkbox" id="gAbe" checked><span>Aberturas no piso</span></label><div class="fld"><label for="gMin">Área mínima da abertura (m²)</label><input id="gMin" inputmode="decimal" value="0,5"></div>
    <label class="chk full"><input type="checkbox" id="gRep" checked><span>Apagar as sugestões criadas antes nesses pavimentos</span></label></div>
    <p class="muted" style="font-size:.8rem;margin-bottom:0">O pavimento mais baixo com laje vem desmarcado, porque a borda no nível do chão não costuma ser risco de queda. As áreas que você já marcou têm prioridade: a sugestão é recortada onde houver outra área.</p>`,
    `<span class="msg" id="gMsg"></span><button class="btn ghost" id="gC">Cancelar</button><button class="btn" id="gOk">Criar áreas</button>`);
  $('gC').onclick=closeSheet;
  $('gOk').onclick=async()=>{ const sel=[...$('gSts').querySelectorAll('[data-s]')].filter(x=>x.checked).map(x=>S.stByName.get(x.dataset.s)).filter(Boolean); const msg=$('gMsg'); if(!sel.length){ msg.textContent='Escolha ao menos um pavimento.'; msg.className='msg err'; return }
    const num=v=>parseFloat(String(v).replace(',','.')); const o={per:$('gPer').checked,abe:$('gAbe').checked,w:Math.max(.2,num($('gW').value)||1),w2:.5,min:Math.max(.05,num($('gMin').value)||.5),rep:$('gRep').checked};
    if(!o.per&&!o.abe){ msg.textContent='Marque periferia, aberturas ou as duas.'; msg.className='msg err'; return }
    $('gOk').disabled=true; msg.className='msg'; const r=await sugCreate(sel,o,(i,st)=>{ msg.textContent='Analisando '+st.name+' ('+(i+1)+'/'+sel.length+')…' });
    closeSheet(); afterDataChange(); if(S.view==='plan') fitPlan();
    toast(r.n?r.n+' área(s) sugerida(s) criada(s)'+(r.nA?', '+r.nA+' delas em aberturas':'')+'. Revise cada uma antes de exportar.':'Nenhuma borda ou abertura encontrada nos pavimentos escolhidos.',6500) } }
$('bSug').onclick=sugForm; $('bSym').onclick=openSymPalette;

/* ======================= imagem de fundo ======================= */
const bgImgs=new Map(); const bgKey=st=>st?norm(st.name).replace(/ /g,'-')||'pav':'pav';
async function loadBgImage(key){ const bg=S.bgs[key]; if(!bg) return; let src=null;
  if(bg.asset) src=await Store.blobUrl(bg.asset).catch(()=>null); else { const b=await idbGet('bg:'+key).catch(()=>null); if(b) src=URL.createObjectURL(b) }
  if(!src) return; const im=new Image(); im.onload=()=>{ baseKey=''; reqPlan() }; im.src=src; bgImgs.set(key,im) }
let bgT=null; function saveBgDebounced(key){ clearTimeout(bgT); bgT=setTimeout(()=>Store.saveBg(key),700) }
$('bBg').onclick=()=>{
  const st=S.stByName.get(S.pav); if(!st) return; const key=bgKey(st); const bg=S.bgs[key];
  openSheet('Imagem de fundo · '+st.name,`<p class="muted" style="margin-top:0">Coloque por baixo da planta o layout do canteiro ou um mapa de risco antigo (foto ou PDF convertido em imagem) e desenhe as áreas por cima. Depois de ajustar, toque em “Mover a imagem” e arraste-a até casar com a estrutura.</p>
    <div class="fg"><div class="fld full"><label for="bgF">Imagem (JPG ou PNG)</label><input type="file" id="bgF" accept="image/*"></div></div>
    ${bg?`<div style="display:grid;gap:10px;margin-top:12px"><div class="rng"><label for="bgW">Largura</label><input type="range" id="bgW" min="5" max="150" step="0.1" value="${bg.w}"><output id="bgWo">${f1(bg.w)} m</output></div>
    <div class="rng"><label for="bgR">Rotação</label><input type="range" id="bgR" min="-180" max="180" step="0.5" value="${bg.rot||0}"><output id="bgRo">${bg.rot||0}°</output></div>
    <div class="rng"><label for="bgO">Transparência</label><input type="range" id="bgO" min="10" max="100" step="5" value="${Math.round((bg.op??.5)*100)}"><output id="bgOo">${Math.round((bg.op??.5)*100)}%</output></div></div>`:''}`,
    `${bg?'<button class="btn danger" id="bgDel" style="margin-right:auto">Remover imagem</button><button class="btn ghost" id="bgMove">Mover a imagem</button>':''}<button class="btn" id="bgOk">Fechar</button>`);
  $('bgOk').onclick=closeSheet;
  $('bgF').onchange=async ev=>{ const f=ev.target.files[0]; if(!f) return; const w=Math.round((st.bb[2]-st.bb[0])*10)/10; const nb={w,rot:0,op:.5,cx:(st.bb[0]+st.bb[2])/2+S.res.origin[0],cy:(st.bb[1]+st.bb[3])/2+S.res.origin[1],nome:f.name};
    if(Store.kind==='db'&&Store.assets){ try{ const r=await Store.assets.upload(f); nb.asset=r.id }catch(e){ toast('Não foi possível enviar a imagem ('+(e&&e.code||'erro')+'). Ela ficará só neste navegador.'); await idbPut('bg:'+key,f).catch(()=>{}) } }
    else await idbPut('bg:'+key,f).catch(()=>{});
    S.bgs[key]=nb; await Store.saveBg(key); await loadBgImage(key); closeSheet(); setView('plan'); $('bBg').click() };
  if(bg){ const upd=()=>{ bg.w=+$('bgW').value; bg.rot=+$('bgR').value; bg.op=+$('bgO').value/100; $('bgWo').textContent=f1(bg.w)+' m'; $('bgRo').textContent=bg.rot+'°'; $('bgOo').textContent=Math.round(bg.op*100)+'%'; baseKey=''; reqPlan(); saveBgDebounced(key) }; ['bgW','bgR','bgO'].forEach(i=>$(i).oninput=upd);
    $('bgMove').onclick=()=>{ closeSheet(); S.mode={k:'bg'}; const b=$('drawbar'); b.innerHTML='<div class="who">Arraste a imagem até casar com a estrutura · Shift + roda do mouse muda o tamanho</div><button class="btn sm" id="dEnd">Pronto</button>'; b.hidden=false; $('legend').hidden=true; $('dEnd').onclick=endMode };
    $('bgDel').onclick=async()=>{ const a=bg.asset; delete S.bgs[key]; bgImgs.delete(key); await Store.saveBg(key); idbDel('bg:'+key).catch(()=>{}); if(a&&Store.assets) Store.assets.delete(a).catch(()=>{}); closeSheet(); baseKey=''; reqPlan() } }
};

/* ======================= prancha (PDF e imagem) ======================= */
const FMT={A4:[297,210],A3:[420,297],A2:[594,420],A1:[841,594]};
const ESCALAS=[50,75,100,125,150,200,250,500];
let logoImg=null;
async function loadLogo(){ const l=S.cfg.logo; logoImg=null; if(!l) return; let src=null; if(l.asset) src=await Store.blobUrl(l.asset).catch(()=>null); else { const b=await idbGet('logo').catch(()=>null); if(b) src=URL.createObjectURL(b) } if(!src) return; await new Promise(r=>{ const im=new Image(); im.onload=()=>{logoImg=im; r()}; im.onerror=r; im.src=src }) }
function sheetDefaults(st){ const pk=bgKey(st); const pr=S.cfg.pranchas[pk]||{}; const c=S.cfg.carimbo||{}; const e=S.cfg.exp||{};
  return {endereco:c.endereco||S.cfg.obra||'',proprietario:c.proprietario||'',execucao:c.execucao||'',projetista:c.projetista||'',
    desenho:pr.desenho||('PL. BAIXA – '+st.name.toUpperCase()),numero:pr.numero||'01',revisao:pr.revisao||'01',data:pr.data||today(),
    fmt:e.fmt||'A3',esc:e.esc||'fit',quadro:e.quadro!==false,bg:!!e.bg,fill:!!e.fill,dpi:e.dpi||200} }
// folha base: moldura, legenda e carimbo (como o mapa de risco da obra); ppm = pixels por mm
function sheetBase(o,ppm,desenho,numero){
  const [Wmm,Hmm]=FMT[o.fmt]||FMT.A3; const k=Hmm/297; const cv=document.createElement('canvas'); cv.width=Math.round(Wmm*ppm); cv.height=Math.round(Hmm*ppm);
  const ctx=cv.getContext('2d'); const X=v=>v*ppm;
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
  const mL=25, mO=o.fmt==='A4'?7:10; const F=[mL,mO,Wmm-mO,Hmm-mO];
  const font=(w,sz,fam)=>w+' '+X(sz)+'px '+(fam||'"Source Sans 3","Segoe UI",Arial,sans-serif');
  const line=(x0,y0,x1,y1,c,w)=>{ ctx.beginPath(); ctx.moveTo(X(x0),X(y0)); ctx.lineTo(X(x1),X(y1)); ctx.strokeStyle=c||'#1b2733'; ctx.lineWidth=X(w||.25); ctx.stroke() };
  const rect=(x,y,w,h,c,lw)=>{ ctx.strokeStyle=c||'#1b2733'; ctx.lineWidth=X(lw||.25); ctx.strokeRect(X(x),X(y),X(w),X(h)) };
  const text=(t,x,y,sz,o2)=>{ o2=o2||{}; ctx.font=font(o2.w||400,sz,o2.fam); ctx.fillStyle=o2.c||'#1b2733'; ctx.textAlign=o2.al||'left'; ctx.textBaseline=o2.bl||'alphabetic'; let s=String(t||''); if(o2.max){ while(s.length>1&&ctx.measureText(s).width>X(o2.max)) s=s.slice(0,-2)+'…' } ctx.fillText(s,X(x),X(y)) };
  const cW=125*k, cH=62*k, lgW=56*k, gap=4*k; const cX=F[2]-cW, cY=F[3]-cH; const lgX=cX-gap-lgW, lgY=cY;
  const sT=o.symTypes||[]; const sRows=Math.max(1,Math.floor((cH-9.5*k)/(5.2*k))); const sCols=Math.ceil(sT.length/sRows); const sCW=44*k; const sW=sCols*sCW; const sX=lgX-(sT.length?gap+sW:0);
  const rR=(o.revRows||[]).slice(-4); const rh=4.2*k; const tabH=rR.length?rh*(rR.length+1):0; const tY=cY-tabH;
  const blocks=()=>{ ctx.setTransform(1,0,0,1,0,0); ctx.fillStyle='#fff'; ctx.fillRect(X(sX),X(lgY),X(F[2]-sX),X(cH)); if(tabH) ctx.fillRect(X(cX),X(tY),X(cW),X(tabH));
    rect(F[0],F[1],F[2]-F[0],F[3]-F[1],'#1b2733',.5);
    // legenda
    const LC='#1aa3dc'; rect(lgX,lgY,lgW,cH,LC,.3); text('Legenda:',lgX+lgW/2,lgY+7.2*k,6.2*k,{al:'center',c:LC,fam:'"Titillium Web","Segoe UI",Arial,sans-serif'}); line(lgX,lgY+9.5*k,lgX+lgW,lgY+9.5*k,LC,.3);
    const c1=18*k, cw=(lgW-c1)/3; const hY=lgY+9.5*k, hH=5*k; text('Risco:',lgX+1.2*k,hY+3.7*k,2.6*k,{c:LC}); ['Pequeno','Médio','Grande'].forEach((t,i)=>text(t,lgX+c1+cw*i+cw/2,hY+3.6*k,2.1*k,{al:'center',c:LC}));
    line(lgX,hY+hH,lgX+lgW,hY+hH,LC,.3); line(lgX+c1,hY,lgX+c1,lgY+cH,LC,.3); for(let i=1;i<3;i++) line(lgX+c1+cw*i,hY,lgX+c1+cw*i,lgY+cH,LC,.3);
    const rH=(cH-9.5*k-hH)/5; const dS=2.8*k;
    GR.forEach((g,gi)=>{ const y=hY+hH+rH*gi; if(gi) line(lgX,y,lgX+lgW,y,LC,.3); text(g.leg,lgX+1.2*k,y+rH/2+1*k,2.5*k,{c:g.k==='erg'?'#b39500':g.c,w:600,max:c1-1.6*k});
      ['P','M','G'].forEach((ik,i)=>{ const r=X(dS*INT[ik].m/2); drawCircle(ctx,X(lgX+c1+cw*i+cw/2),X(y+rH/2),Math.min(r,X(rH*.42)),[g.c],'rgba(0,0,0,.3)') }) });
    // carimbo
    rect(cX,cY,cW,cH,'#1b2733',.35); const rc=cW-31*k; const rows=[8,9,9,8,14,14].map(v=>v*k); let yy=cY; const Y=[]; rows.forEach(h=>{Y.push(yy); yy+=h});
    line(cX,Y[1],F[2],Y[1]); text(o.endereco,cX+rc/2,Y[0]+5.3*k,2.6*k,{al:'center',max:cW-4*k});
    for(let i=2;i<6;i++) line(cX,Y[i],cX+rc,Y[i]); line(cX+rc,Y[1],cX+rc,F[3]); [Y[2],Y[3],Y[4],Y[5]].forEach(v=>line(cX+rc,v,F[2],v));
    const lab=(t,x,y0)=>text(t,x+1*k,y0+2.6*k,1.7*k,{c:'#4a5966'});
    lab('PROPRIETÁRIO:',cX,Y[1]); text(o.proprietario,cX+22*k,Y[1]+6*k,2.6*k,{max:rc-24*k});
    lab('PROJETO:',cX,Y[2]); text('MAPA DE RISCO',cX+rc/2,Y[2]+7*k,3.6*k,{al:'center',w:600});
    lab('EXECUÇÃO:',cX,Y[3]); text(o.execucao,cX+20*k,Y[3]+6*k,2.6*k,{max:rc-22*k});
    text(desenho,cX+rc/2,Y[4]+9*k,4*k,{al:'center',w:600,max:rc-4*k});
    if(logoImg){ const h=rows[5]-3*k, w=Math.min(rc-6*k,h*logoImg.naturalWidth/logoImg.naturalHeight); ctx.drawImage(logoImg,X(cX+rc/2-w/2),X(Y[5]+1.5*k),X(w),X(h)) }
    const rx=cX+rc; lab('DATA:',rx,Y[1]); text(fmtD(o.data),rx+2*k,Y[1]+7*k,2.6*k);
    lab('PROJETISTA:',rx,Y[2]); text(o.projetista,rx+2*k,Y[2]+7*k,2.4*k,{max:27*k});
    lab('ESCALA:',rx,Y[3]); text(o.esc==='fit'?'Sem escala':'1:'+o.esc,rx+2*k,Y[3]+6.4*k,2.6*k);
    lab('NÚMERO DO DESENHO:',rx,Y[4]); text(numero,rx+3*k,Y[4]+10.5*k,3.6*k);
    text('REVISÃO '+o.revisao,rx+15.5*k,Y[5]+9*k,3.2*k,{al:'center'});
    if(sT.length){ const LC='#1aa3dc'; rect(sX,lgY,sW,cH,LC,.3); text('Sinalização:',sX+sW/2,lgY+7*k,5*k,{al:'center',c:LC,fam:'"Titillium Web","Segoe UI",Arial,sans-serif'}); line(sX,lgY+9.5*k,sX+sW,lgY+9.5*k,LC,.3);
      const rh2=(cH-9.5*k)/sRows; for(let c=1;c<sCols;c++) line(sX+c*sCW,lgY+9.5*k,sX+c*sCW,lgY+cH,LC,.3);
      sT.forEach((t,i)=>{ const c=Math.floor(i/sRows), r=i%sRows; const x=sX+c*sCW+1.5*k, y=lgY+9.5*k+r*rh2+rh2/2; const uu=Math.min(rh2*.36,1.9*k)*(t==='saida'?.66:1);
        ctx.save(); ctx.translate(X(x+2.3*k),X(y)); drawSymGlyph(ctx,t,X(uu)); ctx.restore(); text(SYMBY[t].n,x+5.8*k,y+.8*k,2.2*k,{max:sCW-8*k}) }) }
    if(tabH){ rect(cX,tY,cW,tabH,'#1b2733',.3); const c1=13*k, c2=c1+20*k; line(cX+c1,tY,cX+c1,tY+tabH); line(cX+c2,tY,cX+c2,tY+tabH);
      [['REV.',0],['DATA',c1],['DESCRIÇÃO',c2]].forEach(([t,x])=>text(t,cX+x+1.2*k,tY+rh*.68,1.7*k,{c:'#4a5966'}));
      rR.slice().reverse().forEach((r,i)=>{ const y=tY+rh*(i+1); line(cX,y,F[2],y,'#1b2733',.2); text(r.rev,cX+1.5*k,y+rh*.72,2.2*k); text(fmtD(r.data),cX+c1+1.5*k,y+rh*.72,2.2*k); text(r.desc||'—',cX+c2+1.5*k,y+rh*.72,2.2*k,{max:cW-c2-3*k}) }) } };
  return {cv,ctx,X,k,F,cX,cY,cW,cH,lgX,lgW,gap,text,line,blocks,sX,tabH};
}
function buildSheet(st,o,ppm){
  const B=sheetBase(o,ppm,o.desenho,o.numero); const {ctx,X,k,F,cY}=B;
  const pd=5*k; const [x0,y0,x1,y1]=planBB(st); const mg=symD()*2; const bw=x1-x0+2*mg, bh=y1-y0+2*mg;
  const A=[F[0]+pd,F[1]+pd,F[2]-pd,cY-B.tabH-pd], Bq=[F[0]+pd,F[1]+pd,B.sX-pd,F[3]-pd];
  const fitIn=R=>Math.min((R[2]-R[0])/bw,(R[3]-R[1])/bh);
  let R=fitIn(A)>=fitIn(Bq)?A:Bq; let smm;
  if(o.esc==='fit') smm=fitIn(R);
  else { smm=1000/+o.esc; const fits=Rr=>bw*smm<=Rr[2]-Rr[0]+.5&&bh*smm<=Rr[3]-Rr[1]+.5; if(fits(A)) R=A; else if(fits(Bq)) R=Bq; else return {err:'Na escala 1:'+o.esc+' a planta não cabe na folha '+o.fmt+'. Escolha uma escala menor (número maior) ou uma folha maior.'} }
  const V={s:smm*ppm,D:1}; V.tx=X((R[0]+R[2])/2)-((x0+x1)/2)*V.s; V.ty=X((R[1]+R[3])/2)+((y0+y1)/2)*V.s;
  ctx.save(); ctx.beginPath(); ctx.rect(X(F[0]),X(F[1]),X(F[2]-F[0]),X(F[3]-F[1])); ctx.clip();
  let hasBg=false; if(o.bg) hasBg=drawBg(ctx,st,V,(S.bgs[bgKey(st)]||{}).op??.5);
  renderStructure(ctx,st,V,Object.assign({},PAPER,{lw:Math.max(1,.13*ppm)}),hasBg?.6:1);
  drawAreas(ctx,st,V,PAPER,{fill:o.fill,fillA:.14,lw:Math.max(1,.35*ppm),hlw:Math.max(1,.16*ppm),filter:false,selId:null});
  drawSyms(ctx,st,V,'#1b2733');
  ctx.restore(); ctx.setTransform(1,0,0,1,0,0);
  B.blocks();
  return {cv:B.cv,scale:smm};
}
// segunda folha: quadro de riscos de todas as áreas do pavimento
function buildQuadro(st,o,ppm){
  const B=sheetBase(o,ppm,'QUADRO DE RISCOS – '+st.name.toUpperCase(),o.numero+'.2'); const {ctx,X,k,F,cY,text,line}=B;
  const items=areaItems(st.name).slice().sort((a,b)=>b.lp[1]-a.lp[1]||a.lp[0]-b.lp[0]);
  const pd=6*k; const qx=F[0]+pd, qy=F[1]+pd, qw=F[2]-F[0]-2*pd, qh=cY-F[1]-2*pd;
  text('QUADRO DE RISCOS · '+st.name.toUpperCase(),qx,qy+5*k,4.2*k,{w:700,fam:'"Titillium Web","Segoe UI",Arial,sans-serif'});
  text('Grupos e cores conforme o anexo da NR-5: tamanho do círculo = intensidade do risco (pequeno, médio, grande).',qx,qy+10*k,2.2*k,{c:'#4a5966'});
  const top=qy+15*k, avail=qh-15*k;
  const rowsQ=[]; for(const it of items){ rowsQ.push({h:true,a:it.a}); const rs=risksOf(it.a); if(!rs.length) rowsQ.push({none:true}); for(const r of rs) rowsQ.push({r}); if(it.a.obs) rowsQ.push({obs:it.a.obs}) }
  const colGap=7*k; const ncol=Math.max(1,Math.floor((qw+colGap)/(105*k+colGap))); const cwq=(qw-colGap*(ncol-1))/ncol;
  let fs=2.6*k;
  for(let f=2.8*k; f>=1.5*k; f-=.1*k){ const lh=f*1.5, hh=f*2.4; let colH=0, c=1, ok=true; for(const r of rowsQ){ const h=r.h?hh:lh; if(colH+(r.h?hh+lh:h)>avail){ c++; colH=0; if(c>ncol){ok=false;break} } colH+=h } fs=f; if(ok) break }
  const lh=fs*1.5, hh=fs*2.4, gcol=30*fs/2.6; let cx=qx, cy=top, col=1, cut=0;
  for(let i=0;i<rowsQ.length;i++){ const r=rowsQ[i]; const h=r.h?hh:lh; if(cy+(r.h?hh+lh:h)>top+avail){ if(col<ncol){ col++; cx+=cwq+colGap; cy=top } else { cut=rowsQ.length-i; break } }
    if(r.h){ text(r.a.titulo||'Área sem título',cx,cy+fs*1.75,fs*1.1,{w:700,c:PAPER.title,max:cwq-16*k}); if(r.a.trab) text(r.a.trab+' trabalhador'+(r.a.trab==='1'?'':'es'),cx+cwq,cy+fs*1.75,fs*.9,{al:'right',c:'#4a5966'}); line(cx,cy+fs*2.15,cx+cwq,cy+fs*2.15,'#c9d1d7',.15) }
    else if(r.none) text('sem riscos cadastrados',cx+fs*1.7,cy+fs*1.05,fs*.92,{c:'#6b7a86'});
    else if(r.obs) text('Medidas: '+r.obs,cx+fs*1.7,cy+fs*1.05,fs*.88,{c:'#4a5966',max:cwq-fs*1.7});
    else { const g=GBY[r.r.g]; drawCircle(ctx,X(cx+fs*.65),X(cy+fs*.7),X(fs*.21*INT[r.r.i].m),[g.c],'rgba(0,0,0,.3)'); text(g.n+' · '+INT[r.r.i].n,cx+fs*1.7,cy+fs*1.05,fs*.92,{c:'#4a5966'}); text(r.r.ag||'—',cx+fs*1.7+gcol,cy+fs*1.05,fs*.92,{max:cwq-fs*1.7-gcol}) }
    cy+=h }
  if(cut) text('+ '+cut+' linha(s) não couberam nesta folha; use uma folha maior.',qx,top+avail+3*k,2*k,{c:'#c23b2f'});
  B.blocks();
  return {cv:B.cv};
}
let expOpts=null;
function exportSheet(kind){
  const st=S.stByName.get(S.pav); if(!st){ toast('Carregue um modelo e escolha um pavimento.'); return }
  const o=sheetDefaults(st); const n=areaItems(st.name).length;
  const r0=curRev(); const lr=lastRev(st.name); const ch=!r0&&changedSince(st.name);
  o.revisao=r0?r0.rev:(lr&&!ch?lr.rev:nextRevNum(st.name)); o.data=r0?r0.data:(lr&&!ch?lr.data:today());
  const symTypes=[...new Set(symItems(st.name).map(i=>i.s.t))].filter(t=>t!=='texto'&&SYMBY[t]).sort((a,b)=>SYMBY[a].i-SYMBY[b].i);
  let registered=false;
  openSheet('Exportar prancha · '+st.name,`<form class="fg" id="fE" autocomplete="off">
    <div class="prevbox"><canvas id="ePrev" width="10" height="10" aria-label="Prévia da prancha"></canvas><canvas id="ePrev2" width="10" height="10" aria-label="Prévia do quadro de riscos" hidden></canvas></div>
    ${n?'':'<p class="muted full" style="margin:0">Este pavimento ainda não tem áreas marcadas; a prancha sai só com a planta.</p>'}
    ${r0?`<p class="muted full" style="margin:0">Exportando a <b>R${esc(r0.rev)}</b> emitida em ${fmtD(r0.data)}: a prancha sai com o mapa como estava nessa revisão.</p>`:''}
    ${ch&&!S.readOnly?`<div class="full" id="eRegBox" style="display:grid;gap:8px"><label class="chk"><input type="checkbox" id="eReg" checked><span>Registrar como revisão <b id="eRegN">R${esc(o.revisao)}</b> ao exportar (guarda uma cópia deste mapa e entra no quadro de revisões da prancha)</span></label>
      <div class="fld" id="eRegD"><label for="eRegT">O que mudou nesta revisão</label><input id="eRegT" value="${lr?'':'Emissão inicial'}" placeholder="Ex.: betoneira mudou para o fundo do terreno"></div></div>`:''}
    <div class="fsec">Folha</div>
    <div class="fld"><label for="eFmt">Formato</label><select id="eFmt">${Object.keys(FMT).map(f=>`<option ${f===o.fmt?'selected':''}>${f}</option>`).join('')}</select></div>
    <div class="fld"><label for="eEsc">Escala</label><select id="eEsc"><option value="fit" ${o.esc==='fit'?'selected':''}>Ajustar à folha (sem escala)</option>${ESCALAS.map(e=>`<option value="${e}" ${String(o.esc)===String(e)?'selected':''}>1:${e}</option>`).join('')}</select></div>
    <label class="chk full"><input type="checkbox" id="eQd" ${o.quadro?'checked':''}><span>Incluir uma segunda folha com o quadro de riscos (agente, grupo e intensidade de cada área)</span></label>
    <label class="chk full"><input type="checkbox" id="eFill" ${o.fill?'checked':''}><span>Preencher cada área com a cor do risco de maior intensidade</span></label>
    ${S.bgs[bgKey(st)]?`<label class="chk full"><input type="checkbox" id="eBg" ${o.bg?'checked':''}><span>Incluir a imagem de fundo</span></label>`:''}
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
  const read=()=>({endereco:$('eEnd').value.trim(),proprietario:$('eProp').value.trim(),execucao:$('eExe').value.trim(),projetista:$('ePrj').value.trim(),desenho:$('eDes').value.trim(),numero:$('eNum').value.trim(),revisao:$('eRev').value.trim(),data:$('eDat').value||today(),
    fmt:$('eFmt').value,esc:$('eEsc').value,quadro:$('eQd').checked,fill:$('eFill').checked,bg:$('eBg')?$('eBg').checked:false,dpi:+$('eDpi').value,symTypes,revRows:revRowsFor($('eRev').value.trim(),$('eDat').value||today())});
  const regOn=()=>!registered&&$('eReg')&&$('eReg').checked;
  function revRowsFor(rv,dt){ const rn=parseInt(rv,10); const rows=revsOf(st.name).filter(r=>isNaN(rn)||(parseInt(r.rev,10)||0)<=rn).map(r=>({rev:r.rev,data:r.data,desc:r.desc}));
    if(regOn()&&rv&&!rows.some(r=>r.rev===rv)) rows.push({rev:rv,data:dt,desc:$('eRegT').value.trim()}); return rows }
  if($('eReg')){ $('eReg').onchange=()=>{ $('eRegD').style.display=$('eReg').checked?'':'none' }; $('eRev').addEventListener('input',()=>{ $('eRegN').textContent='R'+$('eRev').value.trim() }) }
  const prev=()=>{ const v=read(); const r=buildSheet(st,v,1.6); const msg=$('eMsg'); if(r.err){ msg.textContent=r.err; msg.className='msg err'; return } msg.textContent=v.esc==='fit'?'Escala aproximada 1:'+Math.round(1000/r.scale):''; msg.className='msg'; const c=$('ePrev'); c.width=r.cv.width; c.height=r.cv.height; c.getContext('2d').drawImage(r.cv,0,0); const c2=$('ePrev2'); const q=v.quadro&&n; c2.hidden=!q; if(q){ const r2=buildQuadro(st,v,1.6); c2.width=r2.cv.width; c2.height=r2.cv.height; c2.getContext('2d').drawImage(r2.cv,0,0) } };
  let pt=null; const sched=()=>{ clearTimeout(pt); pt=setTimeout(prev,180) };
  $('fE').addEventListener('input',sched); $('fE').addEventListener('change',sched);
  $('eLogo').onchange=async ev=>{ const f=ev.target.files[0]; if(!f) return; const old=S.cfg.logo;
    if(Store.kind==='db'&&Store.assets){ try{ const r=await Store.assets.upload(f); S.cfg.logo={asset:r.id,nome:f.name}; if(old&&old.asset) Store.assets.delete(old.asset).catch(()=>{}) }catch(e){ toast('Não foi possível enviar o logo ('+(e&&e.code||'erro')+'). Ele ficará só neste navegador.'); await idbPut('logo',f).catch(()=>{}); S.cfg.logo={local:true,nome:f.name} } }
    else { await idbPut('logo',f).catch(()=>{}); S.cfg.logo={local:true,nome:f.name} }
    await Store.saveCfg(); await loadLogo(); prev() };
  if($('eLogoX')) $('eLogoX').onclick=async()=>{ const old=S.cfg.logo; S.cfg.logo=null; logoImg=null; if(old&&old.asset&&Store.assets) Store.assets.delete(old.asset).catch(()=>{}); idbDel('logo').catch(()=>{}); await Store.saveCfg(); $('eLogoX').remove(); prev() };
  $('eC').onclick=closeSheet;
  const remember=v=>{ S.cfg.carimbo={endereco:v.endereco,proprietario:v.proprietario,execucao:v.execucao,projetista:v.projetista}; S.cfg.pranchas[bgKey(st)]={desenho:v.desenho,numero:v.numero,revisao:v.revisao,data:v.data}; S.cfg.exp={fmt:v.fmt,esc:v.esc,quadro:v.quadro,fill:v.fill,bg:v.bg,dpi:v.dpi}; if(!S.readOnly) Store.saveCfg() };
  const go=async kind=>{ let v=read(); const msg=$('eMsg');
    if(regOn()){ if(!v.revisao){ msg.textContent='Informe o número da revisão.'; msg.className='msg err'; return } if(revsOf(st.name).some(r=>r.rev===v.revisao)){ msg.textContent='Já existe a R'+v.revisao+' neste pavimento; use outro número ou desmarque o registro.'; msg.className='msg err'; return }
      msg.textContent='Registrando a R'+v.revisao+'…'; msg.className='msg'; const rr=await emitRev(st.name,v.revisao,v.data,$('eRegT').value.trim()); if(rr){ registered=true; $('eRegBox').hidden=true; v=read() } }
    remember(v); msg.textContent='Gerando…'; msg.className='msg'; await fontsReady(); await sleep(20);
    const [Wmm,Hmm]=FMT[v.fmt]; let dpi=kind==='pdf'?Math.max(200,v.dpi):v.dpi; while((Wmm/25.4*dpi)*(Hmm/25.4*dpi)>15e6&&dpi>90) dpi-=10;
    const r=buildSheet(st,v,dpi/25.4); if(r.err){ msg.textContent=r.err; msg.className='msg err'; return }
    const base='Mapa_de_risco_'+st.name.replace(/[^\wÀ-ú]+/g,'_')+'_R'+(v.revisao||'00').replace(/\W+/g,'');
    const r2=v.quadro&&n?buildQuadro(st,v,dpi/25.4):null;
    if(kind==='png'){ const b=await new Promise(res=>r.cv.toBlob(res,'image/png')); if(!b){ msg.textContent='O navegador não conseguiu gerar a imagem.'; msg.className='msg err'; return } await Store.saveFile(base+'.png',b,'image/png');
      if(r2){ const b2=await new Promise(res=>r2.cv.toBlob(res,'image/png')); if(b2) await Store.saveFile(base+'_quadro.png',b2,'image/png') } }
    else { if(!window.jspdf){ msg.textContent='Carregando o gerador de PDF…'; await libOk('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js') } if(!window.jspdf){ msg.textContent='A biblioteca de PDF não carregou. Verifique a conexão e tente de novo.'; msg.className='msg err'; return }
      const pdf=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:[Wmm,Hmm],compress:true}); pdf.setProperties({title:'Mapa de risco – '+st.name,subject:'Mapa de riscos (NR-5)',creator:'Mapa de Risco'});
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
async function loadDemo(){ if(!window.DEMO_IFC_GZ) await lib(RAIZ+'start.js'); const bin=Uint8Array.from(atob(window.DEMO_IFC_GZ),c=>c.charCodeAt(0)); return await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }
async function openModel(name,buf,isDemo){ const res=await parseIFC(name,buf); if(!res) return false; setupModel(res,name,isDemo); setLoading(false); afterDataChange(); P.fitted=null; setView(S.view); return true }
$('bIfc').onclick=()=>{
  const info=S.res?`<dl class="kv"><dt>Modelo atual</dt><dd>${esc(S.modelName)}${S.isDemo?' (exemplo)':''}</dd><dt>Pavimentos</dt><dd>${S.storeys.length}</dd><dt>Elementos</dt><dd>${S.els.length}</dd></dl>`:'';
  openSheet('Modelo IFC da obra',`${info}${S.isDemo?'<p class="muted"><b>Este é um modelo de exemplo</b> (estrutura simplificada de um edifício). Troque pelo IFC da sua obra.</p>':''}<p class="muted">Importe o IFC de arquitetura ou de estrutura exportado do projeto (Revit, ArchiCAD, TQS, Eberick…). As áreas ficam guardadas em coordenadas do projeto e por nome de pavimento, então continuam no lugar quando o modelo é atualizado.</p>
    ${Store.kind==='db'?'<p class="muted">O arquivo fica salvo na obra, para toda a equipe e para todas as ferramentas (é compactado antes do envio; limite de 50 MB compactado).</p>':'<p class="muted">O arquivo fica guardado neste navegador.</p>'}
    <div class="fg"><div class="fld full"><label for="ifcF">Arquivo .ifc</label><input type="file" id="ifcF" accept=".ifc"></div></div>`,
    `${(!S.isDemo||!S.res)&&Store.kind!=='db'?'<button class="btn ghost" id="ifcDemo" style="margin-right:auto">Abrir modelo de exemplo</button>':''}${S.isDemo&&S.res&&!S.readOnly&&Store.kind!=='db'?'<button class="btn ghost" id="ifcReEx" style="margin-right:auto">Recarregar o exemplo</button>':''}<button class="btn ghost" id="ifcC">Fechar</button>`);
  $('ifcC').onclick=closeSheet;
  if($('ifcReEx')) $('ifcReEx').onclick=()=>{ const n=S.areas.filter(a=>a.exemplo).length+S.syms.filter(y=>y.exemplo).length;
    confirmSheet('Recarregar o exemplo?','As áreas, símbolos e revisões do exemplo ('+n+' peças, inclusive as que foram editadas) voltam à versão original do exemplo. O que foi desenhado fora do exemplo continua.','Recarregar',async()=>{ if(await replaceExample()!==false){ afterDataChange(); if(S.view==='plan') fitPlan(); toast('Exemplo recarregado.') } }) };
  if($('ifcDemo')) $('ifcDemo').onclick=async()=>{ closeSheet(); await openDemo() };
  $('ifcF').onchange=async ev=>{ const f=ev.target.files[0]; if(!f) return; closeSheet(); await importIfcFile(f) };
};
async function gzipBlob(buf){ try{ return await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'))).blob() }catch(e){ return null } }
async function gunzipBuf(buf){ return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }
const MAX_UP=50*1024*1024;
async function importIfcFile(f){ const buf=await f.arrayBuffer(); if(!await openModel(f.name,buf,false)) return; S.cfg.semExemplo=true;
  if(Store.kind==='db'){
    if(S.readOnly){ toast('O modelo abriu só para você. Quem tem acesso de leitura não pode trocar o modelo da equipe.'); return }
    const gz=await gzipBlob(buf); const up=gz||new Blob([buf],{type:'application/octet-stream'});
    if(up.size>MAX_UP){ toast('O modelo abriu, mas mesmo compactado passa de 50 MB e não pode ser salvo no painel.',6000); return }
    toast('Enviando o modelo para a obra…',8000);
    let r=null;
    try{ r=await Nuvem.obras.enviarModelo(S.obra.id,gz?new Blob([gz],{type:'application/gzip'}):up); const old=S.obra.modelo;
      const modelo={asset:r.id,nome:f.name,bytes:f.size,gz:!!gz,em:new Date().toISOString()};
      const gravar=async forcar=>{ S.obra=await Nuvem.obras.trocarModelo(S.obra.id,modelo,forcar?undefined:S.obra.atualizado_em); toast('Modelo salvo na obra: vale para toda a equipe e todas as ferramentas.') };
      try{ await gravar(false) }
      catch(e){ if(e&&e.code!=='conflito') throw e;
        // outra pessoa mexeu na obra (nome ou modelo) depois que a página abriu
        const quem=e.por?Nuvem.pessoas.nome(e.por):'outra pessoa'; if(e.atual) S.obra=e.atual;
        const outro=e.atual&&e.atual.modelo&&old&&e.atual.modelo.asset!==old.asset;
        openSheet('Alteração ao mesmo tempo',`<p style="margin-top:0">${outro?'<b>'+esc(quem)+'</b> trocou o modelo IFC desta obra':'A obra foi alterada por <b>'+esc(quem)+'</b>'} enquanto você estava com a página aberta.</p><p class="muted">Você pode gravar o seu modelo (${esc(f.name)}) como o modelo da obra, ou descartar o seu e recarregar a página com a versão atual.</p>`,
          `<button class="btn ghost" id="cfRec">Descartar o meu e recarregar</button><button class="btn" id="cfGr">Gravar o meu</button>`);
        $('cfRec').onclick=()=>{ Nuvem.obras.apagarArquivo(r.id).catch(()=>{}); location.reload() };
        $('cfGr').onclick=async()=>{ closeSheet(); try{ await gravar(true) }catch(e2){ Store.writeErr(e2) } };
      } }
    catch(e){ if(r) Nuvem.obras.apagarArquivo(r.id).catch(()=>{}); toast('O modelo abriu, mas não foi salvo na obra ('+(e&&e.message||e&&e.code||'erro')+'). Ele ficará só nesta sessão.',7000) } }
  else { idbPut('ifc',{name:f.name,buf}).catch(()=>{}); Store.saveCfg(); toast('Modelo carregado e guardado neste navegador.') } }
async function openDemo(){ try{ if(await openModel('Modelo de exemplo.ifc',await loadDemo(),true)){
    // online, o modelo pertence à obra: o exemplo só abre nesta tela, sem trocar o da equipe
    if(Store.kind==='db'){ toast('Modelo de exemplo aberto só nesta tela. O modelo da obra não foi alterado.',6000); return }
    const old=S.cfg.modelo; S.cfg.modelo=null; S.cfg.semExemplo=false; await Store.saveCfg(); idbDel('ifc').catch(()=>{}); if(old&&old.asset&&Store.assets) Store.assets.delete(old.asset).catch(()=>{}) } }catch(e){ console.error(e); setLoading(false); toast('Não foi possível abrir o modelo de exemplo neste navegador.') } }
$('eIfc').onclick=()=>$('fIfc').click(); $('eDemoM').onclick=openDemo;
$('fIfc').onchange=ev=>{ const f=ev.target.files[0]; ev.target.value=''; if(f) importIfcFile(f) };
views.addEventListener('dragover',ev=>{ if([...ev.dataTransfer.items].some(i=>i.kind==='file')){ev.preventDefault(); views.classList.add('drop')} });
views.addEventListener('dragleave',()=>views.classList.remove('drop'));
views.addEventListener('drop',async ev=>{ ev.preventDefault(); views.classList.remove('drop'); const f=[...ev.dataTransfer.files][0]; if(!f) return; if(/\.ifc$/i.test(f.name)){ if(S.readOnly){roMsg();return} importIfcFile(f) } else toast('Arraste um arquivo .ifc.') });

/* ======================= nome da obra, reset ======================= */
function renderObra(){ const b=$('obraNome'); b.textContent=S.cfg.obra||'Definir nome da obra'; b.style.opacity=S.cfg.obra?'':'.75' }
$('obraNome').onclick=()=>{ if(S.readOnly){roMsg();return} if(Store.kind==='db'&&Nuvem.perfil==='seguranca'){ toast('Só a Engenharia muda o nome da obra.'); return }
  openSheet('Obra',`<form class="fg" id="fO" autocomplete="off"><div class="fld full"><label for="oNome">Nome da obra</label><input id="oNome" value="${esc(S.cfg.obra||'')}" placeholder="Ex.: Residencial X"></div></form>`,
    `<button class="btn ghost" id="oC">Cancelar</button><button class="btn" id="oOk">Salvar</button>`);
  $('oC').onclick=closeSheet; $('oOk').onclick=async()=>{ const nome=$('oNome').value.trim();
    if(Store.kind==='db'){ if(!nome) return; $('oOk').disabled=true;
      try{ S.obra=await Nuvem.obras.alterar(S.obra.id,{nome},S.obra.atualizado_em); S.cfg.obra=S.obra.nome; closeSheet(); renderObra(); document.title=S.obra.nome+' · Mapa de Risco'; toast('Obra renomeada para todas as ferramentas.') }
      catch(e){ closeSheet(); if(e&&e.code==='conflito'){ if(e.atual){ S.obra=e.atual; S.cfg.obra=S.obra.nome; renderObra() } toast('A obra foi alterada por '+(e.por?Nuvem.pessoas.nome(e.por):'outra pessoa')+' agora há pouco. Confira o nome e tente de novo.',7000) } else Store.writeErr(e) }
      return }
    S.cfg.obra=nome; closeSheet(); renderObra(); await Store.saveCfg() } };
function clearModel(){
  for(const ch of [...world.children]) if(ch!==hiGroup){ world.remove(ch); ch.traverse&&ch.traverse(o=>{ if(o.geometry) o.geometry.dispose(); if(o.material&&o.material!==matEl){ if(o.material.map) o.material.map.dispose(); o.material.dispose() } }) }
    hiGroup.clear(); S.res=null; S.modelName=''; S.isDemo=false; S.storeys=[]; S.stById=new Map(); S.stByName=new Map(); S.els=[]; S.byGid=null; S.pav=null; P.fitted=null;
  fillPavSelect(); invalidateData(); baseKey=''; req3D(); reqPlan();
}
$('bReset').onclick=()=>{
  if(S.readOnly){roMsg();return}
  const nA=S.areas.length, nR=S.areas.reduce((s,a)=>s+(a.riscos||[]).length,0), nB=Object.keys(S.bgs).length;
  const db=Store.kind==='db';
  openSheet('Resetar o painel',`<p style="margin-top:0">Isto apaga <b>tudo</b> do Mapa de Risco${db?' desta obra para todas as pessoas que o usam':' neste navegador'}:</p>
    <ul style="margin:.4em 0 1em;padding-left:1.2em;line-height:1.6">${db?'':`<li>o modelo IFC carregado${S.res?' ('+esc(S.modelName)+')':''};</li>`}<li>${nA} área(s) com ${nR} risco(s), ${S.syms.length} símbolo(s) e ${S.revs.length} revisão(ões) emitida(s);</li><li>${nB} imagem(ns) de fundo, o logo${db?'':', o nome da obra'} e os dados do carimbo.</li></ul>
    ${db?'<p class="muted">O cadastro da obra e o modelo IFC continuam, porque são usados pelas outras ferramentas. Para apagar a obra inteira, use “Excluir” na lista de obras.</p>':''}
    <p class="muted">${db?'Tudo vai para a lixeira por 30 dias: dá para restaurar em Administração → Dados.':'Não dá para desfazer. Se quiser guardar uma cópia, exporte as pranchas em PDF antes.'}</p>
    <div class="fg"><div class="fld full"><label for="rsTxt">Para confirmar, digite RESETAR</label><input id="rsTxt" autocomplete="off" autocapitalize="characters"></div></div>`,
    `<button class="btn ghost" id="rsC">Cancelar</button><button class="btn danger" id="rsOk" disabled>Resetar tudo</button>`);
  $('rsTxt').oninput=()=>{ $('rsOk').disabled=$('rsTxt').value.trim().toUpperCase()!=='RESETAR' };
  $('rsC').onclick=closeSheet;
  $('rsOk').onclick=async()=>{ $('rsOk').disabled=true; $('rsOk').textContent='Apagando…'; if(await resetAll()===false){ $('rsOk').disabled=false; $('rsOk').textContent='Resetar tudo'; return } closeSheet(); toast(db?'Mapa de Risco desta obra resetado. O conteúdo ficou 30 dias na lixeira.':'Painel resetado. Importe o IFC da obra para começar.',6000) };
};
async function resetAll(){
  if(S.mode) endMode(); S.sel=null; S.rev=null;
  const ids=S.areas.map(a=>a.id), bgKeys=Object.keys(S.bgs);
  // online: o banco guarda uma cópia na lixeira e apaga (só administradores); os arquivos ficam até a lixeira esvaziar
  const nv=window.Nuvem; let lixeira=false;
  if(Store.kind==='db'&&nv){ const r=await nv.cliente.rpc('painel_resetar',{p_painel:nv.painel});
    if(!r.error) lixeira=true;
    else if(!/painel_resetar|function|schema cache/i.test(r.error.message||'')){ toast('Não foi possível resetar: '+r.error.message,7000); return false } }
  if(Store.kind==='db'&&!lixeira){
    for(const id of ids){ try{ await Store.db.doc('areas/'+id).delete() }catch(e){} }
    for(const y of S.syms){ try{ await Store.db.doc('simbolos/'+y.id).delete() }catch(e){} }
    for(const r of S.revs){ try{ await Store.db.doc('revisoes/'+r.id).delete() }catch(e){} }
    for(const k of bgKeys){ try{ await Store.db.doc('fundos/'+k).delete() }catch(e){} }
    if(Store.assets){ try{ const l=await Store.assets.list(); for(const a of l.assets){ try{ await Store.assets.delete(a.id) }catch(e){} } }catch(e){} }
  } else if(Store.kind!=='db'){
    try{ localStorage.removeItem(LSK) }catch(e){}
    await idbDel('ifc').catch(()=>{}); await idbDel('logo').catch(()=>{}); for(const k of bgKeys) await idbDel('bg:'+k).catch(()=>{});
  }
  S.areas=[]; S.syms=[]; S.revs=[]; S.rev=null; S.bgs={}; bgImgs.clear(); logoImg=null; S.cfg={obra:'',semExemplo:true,escSimb:1,tituloPos:'abaixo',agrupar:false,carimbo:{},pranchas:{},exp:{}};
  if(Store.kind==='db'){ S.cfg.obra=S.obra.nome; await Store.saveCfg(); renderObra(); afterDataChange(); return }
  await Store.saveCfg();
  clearModel(); renderObra(); afterDataChange(); setView('3d'); $('empty').hidden=false;
}
function themeChanged(){ TK={}; TKV++; renderer.setClearColor(new THREE.Color(css('--canvas-bg'))); paintAll(); renderSide(); renderLegend(); renderChips(); highlight3D() }
try{ window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',themeChanged) }catch(e){}
new MutationObserver(themeChanged).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(()=>{ baseKey=''; build3DLabels(); reqPlan() });

/* ======================= exemplo ======================= */
async function loadExample(){ if(S.readOnly){roMsg();return}
  if(!S.res||!S.isDemo){ if(!S.res){ toast('O exemplo usa o modelo de exemplo. Abrindo o modelo…'); await openDemo(); if(!S.res) return } else { toast('O exemplo foi desenhado sobre o modelo de exemplo; abra-o em “Modelo IFC” para usar.'); return } }
  if(await putExample()===false) return; const ex=window.EXAMPLE_AREAS||[];
  S.pav=(ex[0]||{}).pav||S.pav; $('selPav').value=S.pav; applyCut(); afterDataChange(); setView('plan'); fitPlan();
  toast('Exemplo carregado: mapa de risco do térreo feito à mão, redesenhado sobre o modelo de exemplo.',6000) }

// grava o exemplo embutido (as peças que já existirem com o mesmo id ficam como estão)
async function putExample(){ if(!window.EXAMPLE_AREAS) await libOk(RAIZ+'start.js'); const ex=clone(window.EXAMPLE_AREAS||[]), ey=clone(window.EXAMPLE_SYMS||[]), er=window.EXAMPLE_REV?clone(window.EXAMPLE_REV):null;
  for(const a of ex){ if(S.areas.some(x=>x.id===a.id)) continue; if(await Store.put('areas',a)===false) return false; if(Store.kind==='db') await sleep(40) }
  for(const y of ey){ if(S.syms.some(x=>x.id===y.id)) continue; if(await Store.put('simbolos',y)===false) return false; if(Store.kind==='db') await sleep(40) }
  if(er&&!S.revs.some(x=>x.id===er.id)) await Store.put('revisoes',er); return true }
// apaga o que veio do exemplo (áreas, símbolos e revisões marcados como exemplo) e grava o exemplo atual
async function replaceExample(){ for(const a of S.areas.filter(a=>a.exemplo)) await Store.del('areas',a.id); for(const y of S.syms.filter(s=>s.exemplo)) await Store.del('simbolos',y.id); for(const r of S.revs.filter(r=>r.exemplo)) await Store.del('revisoes',r.id);
  S.sel=null; S.rev=null; return putExample() }
// versões antigas do exemplo embutido, sem nenhuma mudança: trocadas sozinhas pela versão atual
const hashStr=s=>{ let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0; return (h>>>0).toString(36)+'-'+s.length };
const OLD_EX_SIGS=['1unxzki-8607','1n84udy-10010','1iustdy-8847'];
async function migrateExample(){ if(S.readOnly) return false; const ea=S.areas.filter(a=>a.exemplo), ey=S.syms.filter(s=>s.exemplo); if(!ea.length) return false;
  if(!OLD_EX_SIGS.includes(hashStr(sigOf(ea,ey)))) return false; await replaceExample(); return true }

/* ======================= pendências: plantas e alertas de segurança ======================= */
let SEGP=[], SEGHIT=[];
// pendências de segurança não fechadas desta obra (com o local marcado na planta)
async function carregarSegPend(){
  if(Store.kind!=='db'||!window.Nuvem) return;
  try{ const {data,error}=await Nuvem.cliente.from('pendencias').select('id,numero,status,ponto,tipo,pavimento').eq('obra',Nuvem.obraId).eq('seguranca',true).neq('status','fechada');
    if(!error){ SEGP=(data||[]).filter(p=>p.ponto&&p.ponto.pav); reqPlan(); if(SEGP.length) toast(SEGP.length+' pendência(s) de segurança aberta(s) marcada(s) na planta (triângulo amarelo).',5000) } }catch(e){}
}
function abrirSegPend(p){
  openSheet('Pendência de segurança'+(p.numero?' #'+p.numero:''),`<p style="margin-top:0"><b>${esc(p.tipo)}</b><br><span class="muted">${esc(p.pavimento)} · ${esc({aberta:'Aberta',em_correcao:'Em correção',corrigida:'Corrigida'}[p.status]||p.status)}</span></p>`,
    `<button class="btn ghost" id="spC">Fechar</button><a class="btn" style="text-decoration:none" href="pendencias.html?obra=${encodeURIComponent(Nuvem.obraId)}&p=${encodeURIComponent(p.id)}">Abrir nas pendências</a>`);
  $('spC').onclick=closeSheet;
}
// Gera uma imagem da planta de cada pavimento (a partir do IFC) para o painel de Pendências
// marcar o local. Roda sozinho quando falta planta ou quando o modelo da obra mudou.
const slugPav=n=>String(n).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'pav';
async function gerarPlantasSePreciso(forcar){
  if(Store.kind!=='db'||S.readOnly||!S.res||S.isDemo||!S.obra||!S.obra.modelo||!window.Nuvem) return;
  const sb=Nuvem.cliente, asset=S.obra.modelo.asset;
  // elevacao: altura do pavimento, para o painel de Pendências ligar os pavimentos às plantas pela ordem
  let comElev=true, {data,error}=await sb.from('pend_plantas').select('pavimento,modelo,caminho,elevacao').eq('obra',S.obra.id);
  if(error){ comElev=false; ({data,error}=await sb.from('pend_plantas').select('pavimento,modelo,caminho').eq('obra',S.obra.id)); if(error) return }
  const sts=S.storeys.filter(st=>st.bb&&isFinite(st.bb[0])&&st.bb[2]>st.bb[0]);
  if(!forcar&&sts.length&&sts.every(st=>(data||[]).some(r=>r.pavimento===st.name&&r.modelo===asset))){
    // plantas prontas sem a altura: só completa a altura
    if(comElev) for(const st of sts){ const r=(data||[]).find(r=>r.pavimento===st.name); if(r&&r.elevacao==null) await sb.from('pend_plantas').update({elevacao:+st.elev.toFixed(3)}).eq('obra',S.obra.id).eq('pavimento',st.name) }
    return }
  toast('Preparando as plantas dos pavimentos para as pendências…',6000);
  const velhos=(data||[]).map(r=>r.caminho), novos=[], o=S.res.origin;
  for(const st of sts){ try{
    const [x0,y0,x1,y1]=st.bb; const mg=1.5; const w=x1-x0+2*mg, h=y1-y0+2*mg; const s=Math.min(2200/w,2200/h); const W=Math.round(w*s), H=Math.round(h*s);
    const cv=document.createElement('canvas'); cv.width=W; cv.height=H; const ctx=cv.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,W,H);
    renderStructure(ctx,st,{s,tx:(mg-x0)*s,ty:(y1+mg)*s,D:1},Object.assign({},PAPER,{lw:1.2}),1);
    const blob=await new Promise(r=>cv.toBlob(r,'image/png')); if(!blob) continue;
    const caminho='pendencias/'+S.obra.id+'/plantas/'+slugPav(st.name)+'-'+Date.now().toString(36)+'.png';
    const up=await sb.storage.from('arquivos').upload(caminho,blob,{contentType:'image/png'}); if(up.error) throw up.error;
    const bb=[+(x0-mg+o[0]).toFixed(3),+(y0-mg+o[1]).toFixed(3),+(x1+mg+o[0]).toFixed(3),+(y1+mg+o[1]).toFixed(3)];
    const lin={obra:S.obra.id,pavimento:st.name,caminho,bb,w:W,h:H,modelo:asset}; if(comElev) lin.elevacao=+st.elev.toFixed(3);
    const r=await sb.from('pend_plantas').upsert(lin); if(r.error) throw r.error;
    novos.push(caminho);
  }catch(e){ console.warn('planta',st.name,e) } }
  const apagar=velhos.filter(c=>!novos.includes(c)); if(apagar.length&&novos.length) sb.storage.from('arquivos').remove(apagar).catch(()=>{});
  if(novos.length) toast('Plantas prontas: '+novos.length+' pavimento(s) disponíveis para marcar o local das pendências.',5000);
}

// a página nova (novo/risco.js) usa estas partes para o cartaz, a placa e as pendências ligadas; a clássica não usa
window.Mapa={S,Store,P,PAPER,GR,GBY,INT,IORD,esc,clone,toast,openSheet,closeSheet,confirmSheet,select,changePav,setView,startDraw,canEdit,areaOf,areaById,areasOfPav,areaItems,risksOf,predominant,lastRev,changedSince,fontsReady,renderStructure,drawAreas,drawSyms,planBB,m2abs,carregarSegPend,afterDataChange};

/* ======================= início ======================= */
(async function boot(){
  renderLegend(); renderChips(); setLoading(true,'Abrindo o painel','Conectando aos dados…',0.02);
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
      '<button class="btn ghost" onclick="location.reload()">Recarregar</button><a class="btn" href="index.html?ferramenta=risco" style="text-decoration:none">Ver as obras</a>');
    return;
  }
  if(Store.kind==='db'){ document.title=S.obra.nome+' · Mapa de Risco'; $('eDemoM').hidden=true }
  else { $('bObras').href='index.html'; $('bObras').textContent='← Início'; }
  $('modeChip').textContent=Store.kind==='db'?(S.semLer?'Sem os dados':'Online'+(S.readOnly?' · leitura':'')):'Dados neste navegador';
  $('modeChip').title=Store.kind==='db'?(S.readOnly?'Você pode ver o painel, mas não pode alterar.':'Tudo que você registra fica salvo online e aparece para quem entrar nesta obra.'):'Modo local: os registros ficam só neste navegador.';
  renderObra(); loadLogo();
  let migrated=false; try{ migrated=await migrateExample() }catch(e){ console.warn('exemplo',e) }
  let ok=false;
  try{
    const md=Store.modelo();
    if(Store.kind==='db'&&md&&md.asset){ setLoading(true,md.nome,'Baixando modelo…',0.05); const u=await Store.blobUrl(md.asset).catch(e=>{ console.warn(e); return null }); const r=u?await fetch(u):null; if(r&&r.ok){ let b=await r.arrayBuffer(); if(md.gz) b=await gunzipBuf(b); ok=await openModel(md.nome,b,false) } else toast('Não foi possível baixar o modelo salvo na obra.') }
    if(!ok&&Store.kind!=='db'){ const c=await idbGet('ifc').catch(()=>null); if(c&&c.buf) ok=await openModel(c.name,c.buf,false) }
  }catch(e){ console.warn(e) }
  if(!ok&&Store.kind!=='db'&&!S.cfg.semExemplo){ try{ ok=await openModel('Modelo de exemplo.ifc',await loadDemo(),true) }catch(e){ console.error(e); toast('Não foi possível abrir o modelo de exemplo neste navegador.') } }
  setLoading(false); if(!ok){ $('empty').hidden=false; setView('3d') }
  else { const q=new URLSearchParams(location.search), ar=areaById(q.get('area')), pv=ar?ar.pav:q.get('pav'); if(pv&&S.stByName.get(pv)){ changePav(pv); if(ar) select({k:'a',id:ar.id}) }   // QR da placa e do cartaz
    carregarSegPend(); setTimeout(()=>gerarPlantasSePreciso().catch(e=>console.warn('plantas',e)),1500) }
  for(const k of Object.keys(S.bgs)) loadBgImage(k);
  renderSide(); renderLegend();
  if(migrated) toast('O exemplo antigo guardado neste navegador foi trocado pela versão corrigida.',6000);
})();
window.addEventListener('error',e=>{ console.error(e.error||e.message) });
})();

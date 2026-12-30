/* =====================================================================
   Mapa de Risco — conexão com o banco online (Supabase) e tela de login
   ---------------------------------------------------------------------
   - Com o config.js preenchido: pede login, lê e grava tudo no Supabase
     e atualiza a tela quando outra pessoa salva alguma coisa.
   - Obras: cadastro comum (nome + modelo IFC) usado por todas as ferramentas.
     Cada ferramenta guarda os dados dela em painel = "ferramenta:obra".
   - Perfis: cada pessoa tem um perfil (Administrador, Engenharia, Segurança,
     Campo ou Consulta) e vê só as obras liberadas para ela.
   - Conflitos: ao salvar, confere se outra pessoa salvou o mesmo item antes.
   - Sem o config.js preenchido: o painel funciona só neste navegador
     (modo local), como o arquivo HTML original.
   Não é preciso mexer neste arquivo; as configurações ficam no config.js.
   ===================================================================== */
(function () {
  'use strict';
  // pasta do site (as páginas de novo/ usam este mesmo arquivo)
  const RAIZ = new URL('.', document.currentScript.src).pathname, AQUI = location.origin + location.pathname.replace('/novo/', '/') + location.search;
  let pronto;
  window.NUVEM_PRONTA = new Promise(r => (pronto = r));

  // config.js com erro de digitação (aspa ou vírgula faltando) não define
  // MAPA_CONFIG; avisa em vez de cair calado no modo local.
  if (!window.MAPA_CONFIG) {
    console.error('config.js não carregou ou tem erro de sintaxe.');
    mostrarFalha('O arquivo config.js não carregou ou tem um erro de digitação (confira aspas e vírgulas). Corrija e recarregue a página.');
    return;
  }
  const C = window.MAPA_CONFIG;
  // Aceita o endereço copiado com /rest/v1/ ou barra no fim.
  C.supabaseUrl = String(C.supabaseUrl || '').trim().replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/i, '');
  C.supabaseAnonKey = String(C.supabaseAnonKey || '').trim();

  const temConfig = !!(C.supabaseUrl && C.supabaseAnonKey);
  if (!temConfig) { pronto(null); return; }
  if (!window.supabase || !window.supabase.createClient) {
    console.error('Biblioteca do Supabase não carregou.');
    mostrarFalha('Não foi possível carregar a conexão com o banco online. Verifique a internet e recarregue a página.');
    return;
  }

  const hashInicial = location.hash || '';

  /* ---------------- perfis: o que cada um vê e edita ---------------- */
  const PERFIS = { admin: 'Administrador', engenharia: 'Engenharia', seguranca: 'Segurança', campo: 'Campo', consulta: 'Consulta', producao: 'Produção', almoxarifado: 'Almoxarifado' };
  const FERR_NOMES = [['risco', 'Mapa de Risco'], ['concretagem', 'Mapa de Concretagem'], ['fachada', 'Mapa de Fachadas'], ['pendencias', 'Pendências'], ['personalizacao', 'Modificações'], ['ceramica', 'Cerâmicas'], ['almox', 'Almoxarifado'], ['planejamento', 'Planejamento'], ['conferencia', 'Conferências (FVQ)'], ['asbuilt', 'As-built']];
  // personalizacao: Campo vê as que afetam os seus ofícios (para dar "Estou ciente")
  // ceramica e almox: Almoxarifado recebe material e registra entregas (só essas ferramentas)
  // conferencia (FVQ): só o Administrador
  // asbuilt: quem prepara e quem mede é a Engenharia; Campo (pedreiro, servente) não usa
  const VE = { admin: ['risco', 'concretagem', 'fachada', 'pendencias', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'conferencia', 'asbuilt'], engenharia: ['risco', 'concretagem', 'fachada', 'pendencias', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'asbuilt'],
    seguranca: ['risco', 'pendencias', 'planejamento'], campo: ['pendencias', 'personalizacao', 'planejamento'], consulta: ['risco', 'concretagem', 'fachada', 'pendencias', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'asbuilt'], almoxarifado: ['ceramica', 'almox', 'planejamento'],
    producao: ['risco', 'concretagem', 'fachada', 'pendencias', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'asbuilt'] };   // mestre e encarregado: não fecham pendência; o que gravam é a regra de cada ferramenta
  const EDITA = { admin: ['risco', 'concretagem', 'fachada', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'conferencia', 'asbuilt'], engenharia: ['risco', 'concretagem', 'fachada', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'asbuilt'], seguranca: ['risco'], campo: [], consulta: [], producao: [], almoxarifado: ['ceramica', 'almox'] };
  const podeVer = f => (VE[perfil] || []).includes(f);
  const podeEditar = f => (EDITA[perfil] || []).includes(f);
  const temObra = id => obrasLib === null || obrasLib.includes(id);
  function aplicarPerfil(p, ofs, obs, tit) {
    perfil = PERFIS[p] ? p : 'consulta'; titulo = tit || '';
    admin = perfil === 'admin';
    papel = ['admin', 'engenharia', 'seguranca'].includes(perfil) ? 'editor' : 'leitor';
    cargo = { admin: 'engenharia', engenharia: 'engenharia', seguranca: 'seguranca', campo: 'encarregado' }[perfil] || null;
    disciplinas = Array.isArray(ofs) ? ofs : [];
    obrasLib = admin || !Array.isArray(obs) ? null : obs;
  }
  let precisaSenha = /type=(invite|recovery|signup)/.test(hashInicial);
  /* ---------------- Ver como: o administrador vê o site como outra pessoa, nesta aba, sem gravar nada ----------------
     O banco responde como a pessoa e trava qualquer gravação (antes_do_pedido, em banco.sql). Arquivos e funções não passam
     por lá: são travados aqui. O que a página guardaria no aparelho vai para um lugar à parte, apagado na saída. */
  let comoQuem = null; try { comoQuem = sessionStorage.getItem('obra-ver-como'); } catch (e) {}
  const A_PARTE = ' (ver como)';
  if (comoQuem) { const abrir = indexedDB.open.bind(indexedDB); IDBFactory.prototype.open = (n, v) => { try { const l = JSON.parse(sessionStorage.getItem('obra-ver-como-bd') || '[]'); if (!l.includes(n + A_PARTE)) sessionStorage.setItem('obra-ver-como-bd', JSON.stringify([...l, n + A_PARTE])); } catch (e) {} return v ? abrir(n + A_PARTE, v) : abrir(n + A_PARTE); }; }
  const naoGrava = () => new Response('{"message":"Você está vendo como outra pessoa: nada é gravado.","code":"42501","statusCode":"403"}', { status: 403, headers: { 'content-type': 'application/json' } });
  const soLeitura = (url, o) => { const u = String(url.url || url), m = String((o && o.method) || url.method || 'GET').toUpperCase();
    return m !== 'GET' && m !== 'HEAD' && (/\/functions\/v1\//.test(u) || /\/auth\/v1\/user/.test(u) || /\/storage\/v1\/object\/(?!sign|list|info)/.test(u))
      ? Promise.resolve(naoGrava()) : rede(url, o).then(async r => r.status >= 400 && (await r.clone().text()).includes('25006') ? naoGrava() : r); };   // 25006: o banco travou a gravação
  /* ---------------- sinal preso: conecta e não responde ----------------
     Leitura: 9 s sem chegar nada (nem o começo, nem o resto) e desiste, para a página usar a cópia; durante 30 s as seguintes
     desistem em 4 s, senão uma tela com várias leituras em fila esperaria todas. Baixar arquivo grande não é cortado enquanto
     vier algum pedaço. Envio de registro: 25 s mais o tempo do tamanho a 5 KB por segundo. Função do servidor (cópia de segurança…): 3 min.
     Envio de arquivo: só é cortado com 40 s sem andar. O navegador conta como enviado o que ainda está na fila do aparelho; por isso,
     se o arquivo andou e parou, a próxima tentativa dele espera o dobro, até dar tempo de subir tudo a 2 KB por segundo.
     O nome AbortError evita as 3 tentativas a mais do Supabase; o texto é o que as páginas já entendem como falta de sinal. */
  const cru = window.fetch.bind(window), travou = () => new DOMException('Failed to fetch: o sinal não respondeu a tempo', 'AbortError'); let presoAte = 0;
  const LE_RPC = /\/rpc\/(modificados|inicio|inicio_obras|meu_acesso|papel_atual|eh_admin|meu_cargo|quem_sou|banco_versao|frente_impedimentos|rompimentos_resumo|alm_resumo|plan_resumo|feriados_do_ano)\b/;
  const espera = () => Date.now() < presoAte ? 4000 : 9000;
  const tamanho = b => typeof b === 'string' ? b.length : b instanceof Blob ? b.size : b instanceof FormData ? [...b.values()].reduce((s, v) => s + (v.size || String(v).length), 0) : (b && b.byteLength) || 0;
  const paciencia = new Map();   // endereço do arquivo -> espera da próxima tentativa
  // o fetch não conta quanto já subiu; o XMLHttpRequest conta
  const sobe = (u, m, o, sinal) => new Promise((ok, nao) => {
    const x = new XMLHttpRequest(), ms = paciencia.get(u) || 40000; let t, andou = 0;
    const fim = e => { clearTimeout(t); nao(e); }, parar = () => { fim(sinal.reason || travou()); x.abort(); };
    const conta = () => { clearTimeout(t); t = setTimeout(() => { if (andou) paciencia.set(u, Math.min(ms * 2, 40000 + tamanho(o.body) / 2)); presoAte = Date.now() + 30000; fim(travou()); x.abort(); }, ms); };
    x.open(m, u); new Headers(o.headers).forEach((v, k) => x.setRequestHeader(k, v));
    x.upload.onprogress = e => { if (e.loaded > andou) { andou = e.loaded; conta(); } }; x.onerror = () => fim(travou());
    x.onload = () => { clearTimeout(t); paciencia.delete(u); ok(new Response([204, 205, 304].includes(x.status) ? null : x.responseText, { status: x.status, statusText: x.statusText, headers: { 'content-type': x.getResponseHeader('content-type') || 'application/json' } })); };
    if (sinal) { if (sinal.aborted) return parar(); sinal.addEventListener('abort', parar, { once: true }); }
    conta(); x.send(o.body);
  });
  async function rede(url, o) {
    o = o || {}; const u = String(url.url || url), m = String(o.method || url.method || 'GET').toUpperCase(), le = m === 'GET' || m === 'HEAD' || LE_RPC.test(u) || /\/auth\/v1\/token\?grant_type=refresh/.test(u);
    // a sessão não se renovou a tempo e o pedido sairia sem a pessoa: o banco responderia "nada" ou "sem acesso"
    if (usuario && /\/(rest|storage)\/v1\//.test(u) && new Headers(o.headers).get('authorization') === 'Bearer ' + C.supabaseAnonKey) throw travou();
    if (!navigator.onLine) throw travou();   // sem rede não há o que esperar
    if (m !== 'GET' && /\/storage\/v1\/object\//.test(u) && o.body && typeof o.body !== 'string') return sobe(u, m, o, o.signal);
    const ctl = new AbortController(); let t; if (o.signal) { if (o.signal.aborted) ctl.abort(o.signal.reason); else o.signal.addEventListener('abort', () => ctl.abort(o.signal.reason), { once: true }); }
    const conta = ms => { clearTimeout(t); t = setTimeout(() => { presoAte = Date.now() + 30000; ctl.abort(travou()); }, ms); };
    conta(le ? espera() : /\/functions\/v1\//.test(u) ? 180000 : 25000 + tamanho(o.body) / 5);
    try {
      const r = await cru(url, Object.assign({}, o, { signal: ctl.signal })); if (le) presoAte = 0;
      if (!r.body || !le || m === 'HEAD') { clearTimeout(t); return r; }
      conta(9000); const vigia = new TransformStream({ transform(x, c) { conta(9000); c.enqueue(x); }, flush() { clearTimeout(t); } });
      return new Response(r.body.pipeThrough(vigia), { status: r.status, statusText: r.statusText, headers: r.headers });
    } catch (e) { clearTimeout(t); throw e; }
  }
  // sessão vencida com sinal preso: o Supabase tentaria renovar por 30 s antes de cada pedido
  const P = window.supabase.SupabaseClient && window.supabase.SupabaseClient.prototype, daSessao = P && P._getAccessToken;
  if (daSessao) P._getAccessToken = function () { let t; return Promise.race([daSessao.call(this), new Promise((_, nao) => { t = setTimeout(() => { presoAte = Date.now() + 30000; nao(travou()); }, espera() + 1000); })]).finally(() => clearTimeout(t)); };
  if (comoQuem) window.fetch = soLeitura;   // vale também para quem chama a função direto
  const verComo = async e => { if (await naoEnviadas()) { alert('Há registros seus ainda não enviados. Espere enviar antes de ver como outra pessoa.'); return; }
    sessionStorage.setItem('obra-ver-como', String(e).trim().toLowerCase()); location.href = RAIZ + 'index.html'; };
  function pararDeVerComo(msg) {
    try { for (const n of JSON.parse(sessionStorage.getItem('obra-ver-como-bd') || '[]')) indexedDB.deleteDatabase(n); for (const k of ['obra-ver-como', 'obra-ver-como-bd']) sessionStorage.removeItem(k); } catch (e) {}
    if (msg) alert(msg); location.href = RAIZ + 'admin.html';
  }
  function faixaVerComo() {
    const f = document.createElement('div'); f.id = 'verComo'; f.setAttribute('role', 'status');
    f.style.cssText = 'position:sticky;top:0;z-index:9000;display:flex;gap:12px;align-items:center;justify-content:center;padding:4px 12px;background:#ffd21f;color:#16212b;font:600 15px/1.3 system-ui,sans-serif';
    f.innerHTML = `<span>Vendo como ${esc(pessoas.nome(comoQuem))}. Nada é gravado.</span><button type="button" style="min-height:44px;padding:0 14px;border:2px solid #16212b;border-radius:6px;background:none;color:inherit;font:inherit;flex:none">Voltar a ser eu</button>`;
    f.querySelector('button').onclick = () => pararDeVerComo(); document.body.prepend(f);
  }
  const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    global: comoQuem ? { headers: { 'X-Client-Info': 'obra-ver-como/' + comoQuem }, fetch: soLeitura } : { fetch: rede }
  });
  const T = 'registros';
  const BUCKET = C.bucket || 'arquivos';
  const slug = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  // Cada página de ferramenta define window.NUVEM_FERRAMENTA (ex.: 'risco') antes
  // de carregar este arquivo; a página inicial não define. Na versão nova: <body data-ferramenta="risco">.
  const APELIDO = { almoxarifado: 'almox', modificacoes: 'personalizacao', ceramicas: 'ceramica' };
  const pedida = slug(window.NUVEM_FERRAMENTA || (document.body && document.body.dataset.ferramenta) || ''), ferramenta = APELIDO[pedida] || pedida;
  const qs = new URLSearchParams(location.search);
  const obraId = slug(qs.get('obra') || qs.get('painel') || '');
  if (ferramenta && !obraId) {
    // ferramenta aberta sem dizer a obra: volta para a escolha de obra
    location.replace('index.html?ferramenta=' + encodeURIComponent(ferramenta));
    return;
  }
  // chave dos dados no banco e pasta dos arquivos desta ferramenta nesta obra
  const painel = ferramenta ? ferramenta + ':' + obraId : '';
  const pasta = ferramenta ? ferramenta + '/' + obraId : '';
  let usuario = null, papel = null, admin = false, cargo = null, disciplinas = [], offline = false, iniciou = false;
  // perfil: admin | engenharia | seguranca | campo | consulta; obrasLib: null = todas as obras
  let perfil = null, obrasLib = null, titulo = '';   // titulo: Mestre, Estagiário… só aparece, não muda o que a pessoa pode

  /* ---------------- erros no formato que o painel entende ---------------- */
  function erro(e) {
    const msg = (e && (e.message || e.error_description || e.error)) || 'erro';
    const s = String((e && (e.code || e.statusCode || e.status)) || '');
    const x = new Error(msg);
    if (s === '42501' || s === '401' || s === '403' || /row-level security|permission|not authorized|unauthorized|jwt/i.test(msg)) x.code = 'permission_denied';
    else if (s === '413' || /exceeded|too large|payload|quota/i.test(msg)) x.code = 'quota_exceeded';
    else x.code = 'erro';
    return x;
  }
  // Outra pessoa salvou o mesmo item depois que você o abriu.
  // "atual" traz a versão que está no banco (null se foi apagado).
  function conflito(atual, por, em) {
    const x = new Error('conflito');
    x.code = 'conflito'; x.atual = atual; x.por = por || null; x.em = em || null;
    return x;
  }
  const email = () => (usuario && usuario.email) || null;

  /* ---------------- banco: mesma interface que o painel já usa ---------------- */
  const dividir = p => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  async function lerColecao(col) {
    const out = []; const passo = 1000;
    for (let de = 0; ; de += passo) {
      const { data, error } = await sb.from(T).select('id,dados')
        .eq('painel', painel).eq('colecao', col).order('id').range(de, de + passo - 1);
      if (error) throw erro(error);
      for (const r of data) out.push({ id: r.id, dados: r.dados });
      if (data.length < passo) break;
    }
    return out;
  }
  const comoSnap = linhas => ({ docs: linhas.map(r => ({ id: r.id, exists: true, data: () => r.dados })) });

  // os três mapas guardam a última leitura no aparelho (junto das cópias de arquivos, que saem ao sair): sem sinal o mapa
  // abre com ela. Vem marcada com "copia": a página mostra, mas não deixa gravar por cima
  const temCopia = () => /^(risco|concretagem|fachada):/.test(painel || ''), chaveDados = nome => new Request(location.origin + '/__dados/' + encodeURIComponent(/^obra:/.test(nome) ? nome : painel + '/' + nome));
  async function comCopia(nome, ler) {
    if (!temCopia()) return { v: await ler() };
    try {
      if (!navigator.onLine) throw new Error('conexão');   // sem esperar as novas tentativas da biblioteca, que somariam meio minuto
      const v = await ler();
      if (!comoQuem) copias().then(c => c && c.put(chaveDados(nome), new Response(JSON.stringify({ v, em: new Date().toISOString() })))).catch(() => {});
      return { v };
    } catch (e) {
      const c = semRede(e) && await copias(), r = c && await c.match(chaveDados(nome)).catch(() => null); if (!r) throw e;
      const g = await r.json(); if (!window.Nuvem.copiaEm || g.em < window.Nuvem.copiaEm) window.Nuvem.copiaEm = g.em;
      return { v: g.v, copia: true };
    }
  }

  const ouvintes = [];
  async function atualizar(o) {
    try {
      const { v: linhas, copia } = await comCopia(o.col, () => lerColecao(o.col));
      if (copia) { if (o.sig == null && !o.copia) { o.copia = true; o.cb(Object.assign(comoSnap(linhas), { copia })); } return; }
      const sig = JSON.stringify(linhas);
      if (sig !== o.sig) { o.sig = sig; o.cb(comoSnap(linhas)); }
      o.falhou = false;
    } catch (e) {
      console.warn('Falha ao atualizar', o.col, e);
      if (o.sig == null && o.err && !o.falhou) { o.falhou = true; o.err(e); }
    }
  }
  const tempos = {};
  function agendar(col) {
    for (const o of ouvintes) {
      if (col && o.col !== col) continue;
      clearTimeout(tempos[o.col]);
      tempos[o.col] = setTimeout(() => atualizar(o), 250);
    }
  }

  const db = {
    // pn: outro painel (ex.: 'risco:start'); omitido = o painel desta página
    doc(path, pn) {
      const [col, id] = dividir(path);
      const painel_ = pn || painel;
      return {
        async get() {
          const ler = async () => { const { data, error } = await sb.from(T).select('dados,atualizado_por,atualizado_em')
            .eq('painel', painel_).eq('colecao', col).eq('id', id).maybeSingle();
            if (error) throw erro(error); return data; };
          const { v: data, copia } = pn ? { v: await ler() } : await comCopia(path, ler);
          return { id, copia, exists: !!data, data: () => (data ? data.dados : undefined),
            por: data && data.atualizado_por, em: data && data.atualizado_em };
        },
        // opt.base: o campo "atualizado" da versão que a pessoa abriu.
        //   string -> só grava se o banco ainda estiver nessa versão;
        //   null   -> item novo, só grava se ainda não existir;
        //   omitido ou opt.forcar -> grava sem conferir.
        async set(o, opt) {
          opt = opt || {};
          const linha = { painel: painel_, colecao: col, id, dados: o,
            atualizado_em: new Date().toISOString(), atualizado_por: email() };
          if (opt.forcar || opt.base === undefined) {
            const { error } = await sb.from(T).upsert(linha);
            if (error) throw erro(error);
            return;
          }
          if (opt.base) {
            const { data, error } = await sb.from(T).update(linha)
              .eq('painel', painel_).eq('colecao', col).eq('id', id)
              .eq('dados->>atualizado', opt.base).select('id');
            if (error) throw erro(error);
            if (data && data.length) return;
          } else {
            const { error } = await sb.from(T).insert(linha);
            if (!error) return;
            if (String(error.code) !== '23505') throw erro(error);
          }
          const atual = await this.get(); if (atual.copia) throw new Error('conexão');   // o sinal caiu no meio: a cópia do aparelho não diz se há conflito
          // mesma versão no banco e nada gravado: falta de permissão, não conflito
          if (atual.exists && opt.base && (atual.data() || {}).atualizado === opt.base) {
            const x = new Error('sem permissão'); x.code = 'permission_denied'; throw x;
          }
          throw conflito(atual.exists ? atual.data() : null, atual.por, atual.em);
        },
        async delete() {
          const { error } = await sb.from(T).delete()
            .eq('painel', painel_).eq('colecao', col).eq('id', id);
          if (error) throw erro(error);
        }
      };
    },
    collection(col) {
      return {
        async get() { const { v, copia } = await comCopia(col, () => lerColecao(col)); return Object.assign(comoSnap(v), { copia }); },
        onSnapshot(cb, err) {
          const o = { col, cb, err, sig: null };
          ouvintes.push(o); atualizar(o);
          return () => { const i = ouvintes.indexOf(o); if (i >= 0) ouvintes.splice(i, 1); };
        }
      };
    }
  };

  /* ---------------- arquivos (IFC, imagens de fundo, logo) ---------------- */
  const urls = new Map();
  const novoNome = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  async function enviar(caminho, blob) {
    const { error } = await sb.storage.from(BUCKET).upload(caminho, blob, {
      contentType: blob.type || 'application/octet-stream', upsert: false
    });
    if (error) throw erro(error);
    return { id: caminho };
  }
  async function listarPasta(p) {
    const { data, error } = await sb.storage.from(BUCKET).list(p, { limit: 1000 });
    if (error) throw erro(error);
    return (data || []).filter(f => f.name && f.id !== null).map(f => p + '/' + f.name);
  }
  // arquivos desta ferramenta nesta obra (imagens de fundo, logo)
  const assets = {
    upload(blob) { return enviar(pasta + '/' + novoNome(), blob); },
    async delete(id) {
      const { error } = await sb.storage.from(BUCKET).remove([id]); esquecerCopia(id);
      if (error) throw erro(error);
      urls.delete(id);
    },
    async list() { return { assets: (await listarPasta(pasta)).map(id => ({ id })) }; }
  };

  /* ---------------- cadastro de obras ---------------- */
  const OBRA_COLS = 'id,nome,modelo,modelos,foto,criado_em,criado_por,atualizado_em,atualizado_por';
  const obras = {
    async listar() {
      const { data, error } = await sb.from('obras').select(OBRA_COLS).order('nome');
      if (error) throw erro(error);
      return data || [];
    },
    async obter(id) {
      return (await comCopia('obra:' + id, async () => {
        const { data, error } = await sb.from('obras').select(OBRA_COLS).eq('id', id).maybeSingle();
        if (error) throw erro(error);
        return data || null;
      })).v;
    },
    // cria a obra com um endereço (id) tirado do nome; se já existir, acrescenta -2, -3...
    // extra.id fixa o endereço (se já existir, devolve a obra que está lá);
    // os outros campos de extra (modelo, foto) entram junto.
    async criar(nome, extra) {
      extra = Object.assign({}, extra);
      const fixo = extra.id; delete extra.id;
      if (fixo) {
        const { data, error } = await sb.from('obras')
          .insert(Object.assign({ id: fixo, nome, criado_por: email(), atualizado_por: email() }, extra)).select(OBRA_COLS).single();
        if (!error) return data;
        if (String(error.code) !== '23505') throw erro(error);
        return obras.obter(fixo);
      }
      const base = slug(nome) || 'obra';
      for (let n = 1; n < 50; n++) {
        const id = n === 1 ? base : (base.slice(0, 55) + '-' + n);
        const { data, error } = await sb.from('obras')
          .insert({ id, nome, criado_por: email(), atualizado_por: email() }).select(OBRA_COLS).single();
        if (!error) return data;
        if (String(error.code) !== '23505') throw erro(error);
      }
      throw erro({ message: 'Não foi possível criar um endereço para esta obra.' });
    },
    // base: atualizado_em da versão que a pessoa abriu (omitido = grava sem conferir)
    async alterar(id, campos, base) {
      const linha = Object.assign({}, campos, { atualizado_em: new Date().toISOString(), atualizado_por: email() });
      let q = sb.from('obras').update(linha).eq('id', id);
      if (base) q = q.eq('atualizado_em', base);
      const { data, error } = await q.select(OBRA_COLS);
      if (error) throw erro(error);
      if (data && data.length) return data[0];
      const atual = await obras.obter(id);
      if (atual && base && atual.atualizado_em === base) {
        const x = new Error('sem permissão'); x.code = 'permission_denied'; throw x;
      }
      throw conflito(atual, atual && atual.atualizado_por, atual && atual.atualizado_em);
    },
    enviarModelo(id, blob) { return enviar('obras/' + id + '/' + novoNome(), blob); },
    async apagarArquivo(caminho) {
      if (!caminho) return;
      const { error } = await sb.storage.from(BUCKET).remove([caminho]); esquecerCopia(caminho);
      if (error) throw erro(error);
      urls.delete(caminho);
    },
    // manda a obra para a lixeira (30 dias; o administrador pode restaurar)
    async apagar(id, ferramentas) {
      const r = await sb.rpc('obra_excluir', { p_id: id });
      if (!r.error) return;
      // banco ainda sem lixeira (banco.sql não rodado): apaga de vez, como antes
      if (!/obra_excluir|function|schema cache/i.test(r.error.message || '')) throw erro(r.error);
      return obras.apagarDeVez(id, ferramentas);
    },
    // trocar o modelo guardando o anterior no histórico (até 5 versões)
    async trocarModelo(id, modelo, base) {
      const o = await obras.obter(id);
      const ant = o && o.modelo && o.modelo.asset ? [Object.assign({}, o.modelo, { substituido_em: new Date().toISOString(), substituido_por: email() })] : [];
      const hist = ant.concat((o && o.modelos) || []).filter(m => m && m.asset && m.asset !== modelo.asset);
      const sobra = hist.slice(5);
      const r = await obras.alterar(id, { modelo, modelos: hist.slice(0, 5) }, base);
      for (const m of sobra) obras.apagarArquivo(m.asset).catch(() => {});
      return r;
    },
    async apagarDeVez(id, ferramentas) {
      const { error: e1 } = await sb.from(T).delete().like('painel', '%:' + id);
      if (e1) throw erro(e1);
      const pastas = ['obras/' + id].concat((ferramentas || []).map(f => f + '/' + id));
      for (const p of pastas) {
        try { const l = await listarPasta(p); if (l.length) await sb.storage.from(BUCKET).remove(l); }
        catch (e) { console.warn('Arquivos de', p, e); }
      }
      const { error: e2 } = await sb.from('obras').delete().eq('id', id);
      if (e2) throw erro(e2);
    },
    // chama cb() quando alguém cria, altera ou apaga uma obra
    aoMudar(cb) {
      let t;
      const avisar = () => { clearTimeout(t); t = setTimeout(cb, 300); };
      try {
        sb.channel('obras').on('postgres_changes', { event: '*', schema: 'public', table: 'obras' }, avisar).subscribe();
      } catch (e) { console.warn('Tempo real indisponível', e); }
      // ao voltar para a aba: recarrega no máximo uma vez por minuto (trocar de app e voltar refazia todas as consultas)
      let ultima = Date.now();
      document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultima > 60000) { ultima = Date.now(); avisar(); } });
    }
  };
  /* ---------------- nomes das pessoas ---------------- */
  // tabela perfis (email -> nome). Se ainda não existir no banco, tudo continua
  // funcionando e as telas mostram a parte do e-mail antes do @.
  const nomes = new Map();
  let temPerfis = false;
  const pessoas = {
    async carregar() {
      const { data, error } = await sb.from('perfis').select('email,nome');
      if (error) { temPerfis = false; return; }
      temPerfis = true; nomes.clear();
      for (const p of data || []) if (p.nome) nomes.set(String(p.email).toLowerCase(), p.nome);
      try { localStorage.setItem('mr_nomes', JSON.stringify([...nomes])); } catch (e) {}
    },
    // nomes guardados da última vez (para a página abrir sem esperar o servidor)
    usarGuardados() {
      try { const l = JSON.parse(localStorage.getItem('mr_nomes') || 'null'); if (Array.isArray(l)) { nomes.clear(); for (const [e, n] of l) nomes.set(e, n); temPerfis = true; } } catch (e) {}
    },
    disponivel() { return temPerfis; },
    // nome para mostrar: o cadastrado, ou o começo do e-mail
    nome(e) {
      if (!e) return 'alguém';
      return nomes.get(String(e).toLowerCase()) || String(e).split('@')[0];
    },
    temNome(e) { return !!(e && nomes.has(String(e).toLowerCase())); },
    async salvarNome(e, nome) {
      nome = String(nome || '').trim().slice(0, 80);
      const { error } = await sb.from('perfis').upsert({ email: String(e).toLowerCase(), nome, atualizado_em: new Date().toISOString() });
      if (error) throw erro(error);
      if (nome) nomes.set(String(e).toLowerCase(), nome); else nomes.delete(String(e).toLowerCase());
    },
  };

  /* ---------------- administração (só administradores) ---------------- */
  const administracao = {
    // todas as contas criadas e os e-mails liberados, com papel e nome
    async listar() {
      const { data, error } = await sb.rpc('admin_usuarios');
      if (error) throw erro(error);
      return data || [];
    },
    // perfil: 'admin' | 'engenharia' | 'seguranca' | 'campo' | 'consulta' | 'nenhum' (bloqueia);
    // ofícios e obras: null = mantém como está
    async definirPerfil(email, perfil, oficios, obras, titulo) {
      const { error } = await sb.rpc('admin_definir_perfil', { alvo: email, novo_perfil: perfil,
        novos_oficios: oficios == null ? null : oficios, novas_obras: obras == null ? null : obras, ...(titulo === undefined ? {} : { novo_titulo: titulo }) });
      if (error) throw erro(error);
    },
    // versão do banco (null = banco sem o banco.sql)
    async versaoBanco() {
      const { data, error } = await sb.rpc('banco_versao');
      return error ? null : data;
    }
  };

  // cópia dos arquivos neste aparelho: cada arquivo tem nome único e nunca é regravado (upload sem upsert), então a
  // cópia vale para sempre e evita baixar de novo fotos, imagens e plantas a cada visita. Sai ao apagar o arquivo e ao sair.
  const COPIAS = 'obra-arquivos', chaveCopia = id => new Request(location.origin + '/__arquivo/' + encodeURIComponent(id));
  const copias = () => ('caches' in self ? caches.open(COPIAS).catch(() => null) : Promise.resolve(null));
  async function blobUrl(id) {
    if (urls.has(id)) return urls.get(id);
    const c = await copias(), achou = c && await c.match(chaveCopia(id)).catch(() => null);
    let data = achou ? await achou.blob() : null;
    if (!data) { const r = await sb.storage.from(BUCKET).download(id); if (r.error) throw erro(r.error); data = r.data;
      if (c) c.put(chaveCopia(id), new Response(data, { headers: { 'content-type': data.type || 'application/octet-stream' } })).catch(() => {}); }
    const u = URL.createObjectURL(data); urls.set(id, u); return u;
  }
  const esquecerCopia = id => copias().then(c => c && c.delete(chaveCopia(id))).catch(() => {});

  /* ---------------- atualização ao vivo ---------------- */
  function ligarAoVivo() {
    if (!painel) return;
    try {
      sb.channel('registros-' + painel)
        .on('postgres_changes', { event: '*', schema: 'public', table: T, filter: 'painel=eq.' + painel }, p => {
          const c = (p.new && p.new.colecao) || (p.old && p.old.colecao);
          agendar(c || null);
        })
        .subscribe();
    } catch (e) { console.warn('Tempo real indisponível', e); }
    // reforço (caso o tempo real perca algo): ao voltar para a aba e a cada 30 s, uma consulta
    // pequena (quantos registros e o último horário) diz se mudou algo; só então baixa de novo
    let ultimaMarca = null;
    async function conferir() {
      try {
        const { data, count, error } = await sb.from(T).select('atualizado_em', { count: 'exact' })
          .eq('painel', painel).order('atualizado_em', { ascending: false }).limit(1);
        if (error) { agendar(null); return; }
        const m = count + '|' + (data && data[0] ? data[0].atualizado_em : '');
        if (ultimaMarca !== null && m !== ultimaMarca) agendar(null);
        ultimaMarca = m;
      } catch (e) { /* sem rede: tenta na próxima */ }
    }
    conferir();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) conferir(); });
    setInterval(() => { if (!document.hidden) conferir(); }, 30000);
  }

  /* =====================================================================
     Tela de login
     ===================================================================== */
  const css = `
  #authTela{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:20px;
    background:var(--navy,#22425c);color:#fff;font-family:var(--f-body,system-ui,sans-serif);overflow:auto}
  #authTela::before{content:"";position:absolute;inset:0 0 0 auto;width:min(46%,620px);background:var(--petrol,#074669);
    clip-path:polygon(90px 0,100% 0,100% 100%,0 100%);pointer-events:none}
  #authTela .ac{position:relative;width:min(400px,100%);background:var(--panel,#fff);color:var(--ink,#14222e);
    border-radius:12px;padding:26px 24px 22px;box-shadow:0 24px 60px rgba(0,0,0,.35);display:grid;gap:14px}
  #authTela .ak{font:600 .7rem var(--f-disp,sans-serif);letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#5a6b78);
    display:flex;align-items:center;gap:8px}
  #authTela .ak img{width:30px;height:30px;flex:none}
  #authTela h1{margin:-6px 0 0;font:700 1.7rem/1.1 var(--f-disp,sans-serif)}
  #authTela p{margin:0;color:var(--muted,#5a6b78);font-size:.92rem;line-height:1.45}
  #authTela form{display:grid;gap:12px}
  #authTela label{display:grid;gap:4px;font:600 .82rem var(--f-body,sans-serif);color:var(--muted,#5a6b78)}
  #authTela input{background:var(--bg,#eef2f5);border:1px solid var(--line,#d3dce3);border-radius:7px;padding:10px 11px;
    font:500 1rem var(--f-body,sans-serif);color:var(--ink,#14222e)}
  #authTela input:focus{outline:2px solid var(--accent,#074669);outline-offset:1px}
  #authTela .ab{background:var(--accent,#074669);color:var(--accent-ink,#fff);border:0;border-radius:7px;padding:11px 14px;
    font:700 .95rem var(--f-body,sans-serif);cursor:pointer}
  #authTela .ab:disabled{opacity:.6;cursor:default}
  #authTela .al{background:none;border:0;padding:0;color:var(--accent,#074669);font:600 .86rem var(--f-body,sans-serif);
    cursor:pointer;justify-self:start;text-decoration:underline;text-underline-offset:3px}
  #authTela .am{font-size:.86rem;padding:8px 10px;border-radius:7px;background:var(--bad-soft,#f8e0dc);color:var(--bad,#c23b2f)}
  #authTela .am.ok{background:var(--ok-soft,#dcf0e3);color:var(--ok,#23804a)}
  #authTela .ar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between}
  #authTela .ap{font:500 .72rem var(--f-mono,monospace);color:var(--muted,#5a6b78)}
  .hctl .quem{font:600 .8rem var(--f-body,sans-serif);color:#d4e4ee;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
    background:none;border:0;padding:0;cursor:pointer}
  .hctl .quem:hover{color:#fff;text-decoration:underline}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const tela = document.createElement('div'); tela.id = 'authTela'; tela.setAttribute('role', 'dialog');
  tela.setAttribute('aria-modal', 'true'); tela.setAttribute('aria-label', 'Entrar');
  document.body.appendChild(tela);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // título, subtítulo e ícone da tela de login/carregamento, conforme a página aberta
  const MARCAS = {
    risco: { kick: 'Segurança do trabalho · NR-5', titulo: 'Mapa de Risco',
      icone: `<img src=\"${RAIZ}icones/risco.svg\" alt=\"\">` },
    concretagem: { kick: 'Rastreabilidade do concreto', titulo: 'Mapa de Concretagem',
      icone: `<img src=\"${RAIZ}icones/concretagem.svg\" alt=\"\">` },
    fachada: { kick: 'Revestimento e pintura', titulo: 'Mapa de Fachadas',
      icone: `<img src=\"${RAIZ}icones/fachadas.svg\" alt=\"\">` },
    pendencias: { kick: 'Acabamentos · retrabalhos', titulo: 'Pendências de obra',
      icone: `<img src=\"${RAIZ}icones/pendencias.svg\" alt=\"\">` },
    '': { kick: 'Engenharia e segurança', titulo: C.titulo || 'Ferramentas da Obra',
      icone: `<img src=\"${RAIZ}icones/principal.svg\" alt=\"\">` }
  };
  const MARCA = MARCAS[ferramenta] || MARCAS[''];
  const topo = (titulo) => `<div class="ak">${MARCA.icone}<span>${esc(MARCA.kick)}</span></div><h1>${titulo}</h1>`;
  const nomeSistema = MARCA.titulo;
  const rodapePainel = obraId ? `<span class="ap">obra: ${esc(obraId)}</span>` : '';

  function tLogin(msg, ok) {
    tela.hidden = false;
    tela.innerHTML = `<div class="ac">${topo(esc(nomeSistema))}
      <p>Entre com o e-mail e a senha cadastrados para acessar o painel.</p>
      ${msg ? `<div class="am${ok ? ' ok' : ''}" role="alert">${esc(msg)}</div>` : ''}
      <form id="fLogin" novalidate>
        <label>E-mail<input id="lEmail" type="email" autocomplete="username" required></label>
        <label>Senha<input id="lSenha" type="password" autocomplete="current-password" required></label>
        <button class="ab" id="lOk">Entrar</button>
      </form>
      <div class="ar"><button class="al" id="lEsq" type="button">Esqueci minha senha</button>
      ${C.permitirCadastro ? '<button class="al" id="lCad" type="button">Criar conta</button>' : ''}${rodapePainel}</div></div>`;
    const em = tela.querySelector('#lEmail'); em.value = localStorage.getItem('mr_ultimo_email') || '';
    (em.value ? tela.querySelector('#lSenha') : em).focus();
    tela.querySelector('#fLogin').onsubmit = async ev => {
      ev.preventDefault();
      const email = em.value.trim(), senha = tela.querySelector('#lSenha').value;
      if (!email || !senha) { tLogin('Preencha o e-mail e a senha.'); return; }
      const b = tela.querySelector('#lOk'); b.disabled = true; b.textContent = 'Entrando…';
      const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) {
        const m = /invalid login|invalid credentials/i.test(error.message) ? 'E-mail ou senha incorretos.'
          : /not confirmed/i.test(error.message) ? 'Confirme o seu e-mail antes de entrar (veja a caixa de entrada).'
          : 'Não foi possível entrar: ' + error.message;
        tLogin(m); tela.querySelector('#lEmail').value = email; return;
      }
      try { localStorage.setItem('mr_ultimo_email', email); } catch (e) {}
      await entrou(data.session);
    };
    tela.querySelector('#lEsq').onclick = () => tEsqueci(em.value.trim());
    if (C.permitirCadastro) tela.querySelector('#lCad').onclick = () => tCadastro(em.value.trim());
  }

  function tEsqueci(email, msg, ok) {
    tela.innerHTML = `<div class="ac">${topo('Recuperar senha')}
      <p>Informe o seu e-mail. Você vai receber um link para criar uma nova senha.</p>
      ${msg ? `<div class="am${ok ? ' ok' : ''}" role="alert">${esc(msg)}</div>` : ''}
      <form id="fEsq" novalidate><label>E-mail<input id="rEmail" type="email" autocomplete="username" value="${esc(email || '')}"></label>
      <button class="ab" id="rOk">Enviar link</button></form>
      <div class="ar"><button class="al" id="rVolta" type="button">Voltar para o login</button></div></div>`;
    tela.querySelector('#rEmail').focus();
    tela.querySelector('#rVolta').onclick = () => tLogin();
    tela.querySelector('#fEsq').onsubmit = async ev => {
      ev.preventDefault(); const e = tela.querySelector('#rEmail').value.trim(); if (!e) return;
      const b = tela.querySelector('#rOk'); b.disabled = true; b.textContent = 'Enviando…';
      const { error } = await sb.auth.resetPasswordForEmail(e, { redirectTo: AQUI });
      if (error) tEsqueci(e, 'Não foi possível enviar: ' + error.message);
      else tEsqueci(e, 'Se este e-mail estiver cadastrado, o link chega em alguns minutos. Confira também o spam.', true);
    };
  }

  function tCadastro(email, msg, ok) {
    tela.innerHTML = `<div class="ac">${topo('Criar conta')}
      <p>Depois de criar a conta, o administrador do painel precisa liberar o seu acesso.</p>
      ${msg ? `<div class="am${ok ? ' ok' : ''}" role="alert">${esc(msg)}</div>` : ''}
      <form id="fCad" novalidate><label>E-mail<input id="cEmail" type="email" autocomplete="username" value="${esc(email || '')}"></label>
      <label>Senha (mínimo 8 caracteres)<input id="cSenha" type="password" autocomplete="new-password"></label>
      <button class="ab" id="cOk">Criar conta</button></form>
      <div class="ar"><button class="al" id="cVolta" type="button">Voltar para o login</button></div></div>`;
    tela.querySelector('#cVolta').onclick = () => tLogin();
    tela.querySelector('#fCad').onsubmit = async ev => {
      ev.preventDefault(); const e = tela.querySelector('#cEmail').value.trim(), s = tela.querySelector('#cSenha').value;
      if (!e || s.length < 8) { tCadastro(e, 'Informe o e-mail e uma senha com pelo menos 8 caracteres.'); return; }
      const { data, error } = await sb.auth.signUp({ email: e, password: s, options: { emailRedirectTo: AQUI } });
      if (error) { tCadastro(e, 'Não foi possível criar a conta: ' + error.message); return; }
      if (data.session) await entrou(data.session);
      else tLogin('Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre aqui.', true);
    };
  }

  function tNovaSenha(msg) {
    tela.hidden = false;
    tela.innerHTML = `<div class="ac">${topo('Definir senha')}
      <p>Crie a senha que você vai usar para entrar no painel${usuario ? ' com <b>' + esc(usuario.email) + '</b>' : ''}.</p>
      ${msg ? `<div class="am" role="alert">${esc(msg)}</div>` : ''}
      <form id="fNs" novalidate><label>Nova senha (mínimo 8 caracteres)<input id="nS1" type="password" autocomplete="new-password"></label>
      <label>Repita a senha<input id="nS2" type="password" autocomplete="new-password"></label>
      <button class="ab" id="nOk">Salvar senha e entrar</button></form></div>`;
    tela.querySelector('#nS1').focus();
    tela.querySelector('#fNs').onsubmit = async ev => {
      ev.preventDefault(); const a = tela.querySelector('#nS1').value, b2 = tela.querySelector('#nS2').value;
      if (a.length < 8) { tNovaSenha('A senha precisa ter pelo menos 8 caracteres.'); return; }
      if (a !== b2) { tNovaSenha('As duas senhas não são iguais.'); return; }
      const b = tela.querySelector('#nOk'); b.disabled = true; b.textContent = 'Salvando…';
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) { tNovaSenha('Não foi possível salvar: ' + error.message); return; }
      precisaSenha = false; history.replaceState(null, '', location.pathname + location.search);
      const { data } = await sb.auth.getSession(); await entrou(data.session);
    };
  }

  function tSemAcesso() {
    tela.hidden = false;
    tela.innerHTML = `<div class="ac">${topo('Acesso pendente')}
      <p>Você entrou como <b>${esc(usuario && usuario.email)}</b>, mas este e-mail ainda não foi liberado no painel.</p>
      <p>Peça ao administrador para incluir o seu e-mail na lista de membros. Depois é só recarregar a página.</p>
      <div class="ar"><button class="ab" id="sRec" type="button">Recarregar</button><button class="al" id="sSair" type="button">Entrar com outro e-mail</button></div></div>`;
    tela.querySelector('#sRec').onclick = () => location.reload();
    tela.querySelector('#sSair').onclick = sair;
  }

  function tSemFerramenta() {
    tela.hidden = false;
    const ve = FERR_NOMES.filter(f => podeVer(f[0])).map(f => '<b>' + f[1] + '</b>');
    const lista = ve.length > 1 ? ve.slice(0, -1).join(', ') + ' e ' + ve[ve.length - 1] : ve.join('');
    tela.innerHTML = `<div class="ac">${topo('Sem acesso a esta ferramenta')}
      <p>O seu perfil (${esc(PERFIS[perfil] || perfil)}) dá acesso a ${lista || 'nenhuma ferramenta'}.</p>
      <div class="ar"><a class="ab" href="index.html${obraId ? '?obra=' + encodeURIComponent(obraId) : ''}" style="text-decoration:none">Voltar</a><button class="al" id="sSair" type="button">Sair</button></div></div>`;
    tela.querySelector('#sSair').onclick = sair;
  }
  function tSemObra() {
    tela.hidden = false;
    tela.innerHTML = `<div class="ac">${topo('Sem acesso a esta obra')}
      <p>Você não faz parte desta obra. Peça a um administrador para incluir você nela.</p>
      <div class="ar"><a class="ab" href="index.html" style="text-decoration:none">Ver as minhas obras</a><button class="al" id="sSair" type="button">Sair</button></div></div>`;
    tela.querySelector('#sSair').onclick = sair;
  }
  const semRede = e => !navigator.onLine || /fetch|network|Failed|conex/i.test(String((e && e.message) || e));

  function tCarregando(t) {
    tela.hidden = false;
    tela.innerHTML = `<div class="ac">${topo(esc(nomeSistema))}<p>${esc(t || 'Verificando acesso…')}</p></div>`;
  }

  const ate = (ms, pr) => Promise.race([pr, new Promise(ok => setTimeout(ok, ms))]).catch(e => { console.warn('sair', e); });
  // Pendências e serviços do dia marcados por esta pessoa que ainda estão só neste aparelho (as filas ficam no navegador)
  const marcasNaoEnviadas = () => { try { return Object.values(JSON.parse(localStorage.getItem('plan-fila')) || {}).filter(o => o.por === String((usuario && usuario.email) || '').toLowerCase()).length; } catch (e) { return 0; } };
  const naoEnviadas = async () => marcasNaoEnviadas() + await pendNaoEnviadas();
  const pendNaoEnviadas = () => new Promise(ok => {
    const eu = String((usuario && usuario.email) || '').toLowerCase(), q = indexedDB.open('pendencias_obra');
    q.onupgradeneeded = () => q.transaction.abort(); q.onerror = () => ok(0);   // nunca usou Pendências aqui
    q.onsuccess = () => { const d = q.result, t = d.transaction(['fila', 'cache']), g = t.objectStore('fila').getAll(), h = t.objectStore('cache').getAll(IDBKeyRange.bound('ficha:', 'ficha:\uffff')); t.onerror = t.onabort = () => ok(0);
      t.oncomplete = () => { d.close(); ok(new Set(g.result.filter(o => !o.por || o.por === eu).concat(h.result.filter(f => f.por === eu && !f.enviada)).map(o => o.id)).size); }; }; });
  // pendências e conferências registradas sem sinal saem de qualquer página, não só de Pendências (que já traz a fila)
  const enviarPendencias = async () => {
    if (comoQuem || !await pendNaoEnviadas()) return;
    const ir = () => { if (window.PendFila) return; const s = document.createElement('script'); s.src = RAIZ + 'pendencias-fila.js'; s.onload = () => window.PendFila.ligar(window.Nuvem, true); document.head.append(s); };
    if (document.readyState === 'complete') ir(); else addEventListener('load', ir);
  };
  // os avisos são do aparelho: sem desligar aqui, quem saiu (ou quem usar depois) continua recebendo os desta pessoa
  const desligarAvisos = async () => {
    const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(), sub = reg && reg.pushManager && await reg.pushManager.getSubscription(); if (!sub) return;
    await ate(3000, sb.rpc('push_remover', { p_endpoint: sub.endpoint }).then(r => r)); await sub.unsubscribe(); };
  async function sair() {
    if (comoQuem) return pararDeVerComo();
    const n = await ate(2000, naoEnviadas());
    if (n && !confirm((n === 1 ? 'Um registro seu ainda não foi enviado.' : n + ' registros seus ainda não foram enviados.') + ' Fica guardado neste aparelho e só é enviado quando você entrar aqui de novo.\n\nSair mesmo assim?')) return;
    await ate(5000, desligarAvisos()); await ate(5000, sb.auth.signOut());
    try { localStorage.removeItem(sb.auth.storageKey); } catch (e) {}   // sem sinal o signOut não apaga a sessão
    try { await caches.delete(COPIAS); } catch (e) {} location.reload();
  }

  // pergunta o nome da pessoa (primeiro acesso ou clique no nome no cabeçalho)
  function tNome(primeira, msg) {
    tela.hidden = false;
    const atual = pessoas.temNome(usuario.email) ? pessoas.nome(usuario.email) : '';
    tela.innerHTML = `<div class="ac">${topo(primeira ? 'Bem-vindo' : 'Seu nome')}
      <p>${primeira ? 'Como você quer ser chamado? ' : ''}Este nome aparece para a equipe no lugar do e-mail (<b>${esc(usuario.email)}</b>), por exemplo em “editada por”.</p>
      ${msg ? `<div class="am" role="alert">${esc(msg)}</div>` : ''}
      <form id="fNome" novalidate><label>Nome<input id="pNome" maxlength="80" autocomplete="name" value="${esc(atual)}" placeholder="Ex.: Lucas Lima"></label>
      <button class="ab" id="pOk">Salvar</button></form>
      <div class="ar"><button class="al" id="pPula" type="button">${primeira ? 'Agora não' : 'Cancelar'}</button></div></div>`;
    tela.querySelector('#pNome').focus();
    const seguir = () => { if (iniciou) { tela.hidden = true; tela.innerHTML = ''; atualizarQuem(); } else liberar(); };
    tela.querySelector('#pPula').onclick = () => { try { sessionStorage.setItem('mr_pulou_nome', '1'); } catch (e) {} seguir(); };
    tela.querySelector('#fNome').onsubmit = async ev => {
      ev.preventDefault(); const n = tela.querySelector('#pNome').value.trim();
      if (!n) { tNome(primeira, 'Escreva o seu nome.'); return; }
      const b = tela.querySelector('#pOk'); b.disabled = true; b.textContent = 'Salvando…';
      try { await pessoas.salvarNome(usuario.email, n); seguir(); }
      catch (e) { tNome(primeira, 'Não foi possível salvar: ' + e.message); }
    };
  }
  const rotQuem = () => pessoas.nome(usuario.email) + (perfil ? ', ' + (titulo || PERFIS[perfil] || perfil) : '');
  function atualizarQuem() {
    const q = document.getElementById('bQuem'); if (!q) return;
    q.textContent = rotQuem();
  }

  function mostrarQuem() {
    const h = document.querySelector('.hctl'); if (!h || document.getElementById('bSair')) return;
    const q = document.createElement('button'); q.type = 'button'; q.id = 'bQuem'; q.className = 'quem';
    q.textContent = rotQuem();
    q.title = 'Conectado como ' + usuario.email + ' · perfil ' + (PERFIS[perfil] || perfil) + (ferramenta && ferramenta !== 'pendencias' && !podeEditar(ferramenta) ? ' (só visualizar)' : '') + (pessoas.disponivel() ? '. Clique para mudar o seu nome.' : '');
    if (pessoas.disponivel()) q.onclick = () => tNome(false);
    const b = document.createElement('button'); b.className = 'hbtn'; b.id = 'bSair'; b.textContent = 'Sair'; b.onclick = sair;
    h.appendChild(q);
    // "Sair" vai para o menu da engrenagem quando ele existe (app.js)
    if (window.AppObra && window.AppObra.paraMenu) window.AppObra.paraMenu(b); else h.appendChild(b);
    // resetar um mapa: só administradores (o conteúdo vai para a lixeira)
    if (!admin) { const r = document.getElementById('bReset'); if (r) r.hidden = true; }
  }

  async function entrou(sessao) {
    if (!sessao) { tLogin(); return; }
    usuario = sessao.user;
    if (precisaSenha) { tNovaSenha(); return; }
    if (iniciou) { tela.hidden = true; return; }
    if (comoQuem) {   // só segue se o banco confirmar que está respondendo como a pessoa
      const { data, error } = await sb.rpc('quem_sou'); if (error || data !== comoQuem) return pararDeVerComo(error && semRede(error) ? 'Sem sinal: não dá para ver como outra pessoa.' : 'Não deu para ver como esta pessoa. ' + ((error && error.message) || 'O banco ainda não tem essa função.'));
      usuario = { ...usuario, email: comoQuem };
    }
    const chave = 'mr_acesso_' + String(usuario.email).toLowerCase();
    // já entrou neste aparelho: abre a página direto com o acesso guardado
    // e confere no servidor por trás (se mudou, a página recarrega sozinha)
    let guardado = null; try { guardado = JSON.parse(localStorage.getItem(chave) || 'null'); } catch (e) {}
    if (guardado && guardado.perfil) {
      aplicarPerfil(guardado.perfil, guardado.oficios, guardado.obras, guardado.titulo);
      pessoas.usarGuardados();
      liberar();
      conferirPorTras(chave, guardado);
      return;
    }
    tCarregando('Verificando acesso…');
    // meu_acesso(): perfil, ofícios e obras liberadas (null = sem acesso)
    let { data, error } = await sb.rpc('meu_acesso');
    let antigo = false;
    if (error && !semRede(error) && /meu_acesso|function|schema cache/i.test(error.message || '')) {
      // banco ainda sem perfis (banco.sql não rodado): usa o acesso antigo
      antigo = true; ({ data, error } = await sb.rpc('papel_atual'));
    }
    if (error) {
      // sem sinal: usa o último acesso confirmado neste aparelho (para registrar pendências na obra)
      let ult = null; try { ult = JSON.parse(localStorage.getItem(chave) || 'null'); } catch (e) {}
      if (semRede(error) && ult && ult.perfil) {
        aplicarPerfil(ult.perfil, ult.oficios, ult.obras, ult.titulo); offline = true;
        liberar(); return;
      }
      tLogin('Não foi possível verificar o acesso: ' + error.message); return;
    }
    if (antigo) {
      const p = typeof data === 'string' ? data : null;
      if (!p) { try { localStorage.removeItem(chave); } catch (e) {} tSemAcesso(); return; }
      let adm = false, cg = null, ds = [];
      try { const r = await sb.rpc('eh_admin'); adm = !r.error && r.data === true; } catch (e) {}
      try { const r = await sb.rpc('meu_cargo'); if (!r.error && r.data) { cg = r.data.cargo || null; ds = r.data.disciplinas || []; } } catch (e) {}
      aplicarPerfil(adm ? 'admin' : cg === 'encarregado' ? 'campo' : cg || (p === 'editor' ? 'engenharia' : 'consulta'), ds, null);
    } else {
      if (!data || !data.perfil) { try { localStorage.removeItem(chave); } catch (e) {} tSemAcesso(); return; }
      aplicarPerfil(data.perfil, data.oficios, data.obras, data.titulo);
    }
    try { localStorage.setItem(chave, JSON.stringify({ perfil, titulo, oficios: disciplinas, obras: obrasLib })); } catch (e) {}
    try { await pessoas.carregar(); } catch (e) {}
    let pulou = false; try { pulou = !!sessionStorage.getItem('mr_pulou_nome'); } catch (e) {}
    if (pessoas.disponivel() && !pessoas.temNome(usuario.email) && !pulou && !comoQuem) { tNome(true); return; }
    liberar();
  }
  // confere o acesso guardado; se mudou (perfil, ofícios, obras) ou foi tirado, recarrega
  async function conferirPorTras(chave, guardado) {
    let { data, error } = await sb.rpc('meu_acesso');
    if (error && !semRede(error) && /meu_acesso|function|schema cache/i.test(error.message || '')) {
      // banco sem perfis: só confere se ainda tem acesso
      const r = await sb.rpc('papel_atual'); if (!r.error && !r.data) { try { localStorage.removeItem(chave); } catch (e) {} location.reload(); }
      return;
    }
    if (error) { if (semRede(error)) { offline = true; if (window.Nuvem) window.Nuvem.offline = true; } return; }
    if (!data || !data.perfil) { try { localStorage.removeItem(chave); } catch (e) {} location.reload(); return; }
    const novo = { perfil: data.perfil, titulo: data.titulo || '', oficios: Array.isArray(data.oficios) ? data.oficios : [], obras: data.perfil === 'admin' || !Array.isArray(data.obras) ? null : data.obras };
    const igual = JSON.stringify([novo.perfil, novo.titulo, [...novo.oficios].sort(), novo.obras && [...novo.obras].sort()])
      === JSON.stringify([guardado.perfil, guardado.titulo || '', [...(guardado.oficios || [])].sort(), guardado.obras && [...guardado.obras].sort()]);
    try { localStorage.setItem(chave, JSON.stringify(novo)); } catch (e) {}
    if (!igual) { location.reload(); return; }
    try { await pessoas.carregar(); atualizarQuem(); } catch (e) {}
  }
  function liberar() {
    if (iniciou) return;
    // cada perfil vê só as suas ferramentas, e cada pessoa só as suas obras
    if (ferramenta && !podeVer(ferramenta)) { tSemFerramenta(); return; }
    if (obraId && !temObra(obraId)) { tSemObra(); return; }
    iniciou = true; tela.hidden = true; tela.innerHTML = '';
    window.Nuvem = { db, assets, obras, pessoas, blobUrl, ferramenta, obraId, painel, offline,
      // perfil e o que ele permite
      perfil, perfilNome: titulo || PERFIS[perfil] || perfil, titulo, PERFIS, oficios: disciplinas, obrasLiberadas: obrasLib,
      podeVer, podeEditar, temObra,
      // nomes antigos (as telas ainda usam): papel = edita a ferramenta desta página
      papel: ferramenta && ferramenta !== 'pendencias' ? (podeEditar(ferramenta) ? 'editor' : 'leitor') : papel,
      admin, cargo, disciplinas,
      administracao, usuario, sair, todas, naoEnviadas, verComo, vendoComo: comoQuem, mudarNome: () => tNome(false), cliente: sb, modificados, modsAgora, naoSei, horaDe };
    mostrarQuem(); ligarAoVivo(); if (comoQuem) faixaVerComo();
    pronto(window.Nuvem); enviarPendencias(); guardarMods();
  }

  sb.auth.onAuthStateChange((ev, sessao) => {
    if (ev === 'PASSWORD_RECOVERY') { precisaSenha = true; usuario = sessao && sessao.user; tNovaSenha(); }
    else if (ev === 'SIGNED_OUT' && iniciou) location.reload();
  });

  // sem sinal, o Supabase tenta renovar a sessão por uns 25 s e devolve "sem sessão": a página pedia a senha no meio da obra.
  // Quem já entrou neste aparelho (acesso guardado) abre com a sessão guardada, na hora sem rede e em 3 s com sinal ruim; ela se
  // renova sozinha quando a internet volta. Sessão encerrada ou negada pelo servidor já saiu do aparelho: aí pede a senha.
  const guardada = () => { try { const s = JSON.parse(localStorage.getItem(sb.auth.storageKey));
    return s && s.user && !precisaSenha && localStorage.getItem('mr_acesso_' + String(s.user.email).toLowerCase()) ? s : null; } catch (e) { return null; } };
  let abriu = false; const abrir = s => { if (!abriu) { abriu = true; entrou(s); } };
  if (guardada()) setTimeout(() => abrir(guardada()), navigator.onLine ? 3000 : 0);
  sb.auth.getSession().then(({ data }) => abrir(data.session || guardada()), () => abrir(guardada()));

  // leitura em páginas de 1000 (o Supabase corta a resposta aí); q() monta a consulta de novo a cada página, com uma ordem fixa
  async function todas(q) { const out = []; for (let de = 0; ; de += 1000) { const { data, error } = await q().range(de, de + 999); if (error) return { error }; if (!Array.isArray(data)) return { error: { message: 'Failed to fetch: resposta incompleta' } }; out.push(...data); if (data.length < 1000) return { data: out }; } }

  /* ---------------- apartamentos modificados, nas duas versões ----------------
     Map apartamento → { situacao, versao, pavimento, placa, servicos }, com certo (o banco respondeu agora) e em (de quando é a
     cópia deste aparelho; null: não há). Quem mostra NUNCA conclui "projeto original" quando certo é falso: diz que não sabe. */
  const mods = {}, indo = {}, chaveMods = obra => 'casca_mod_' + obra;
  const montarMods = (l, em, certo) => Object.assign(new Map((l || []).map(p => [String(p.unidade), { situacao: p.situacao, versao: p.versao, pavimento: p.pavimento, placa: p.placa || null, servicos: p.servicos || [] }])), { em: em || null, certo: !!certo });
  const copiaMods = obra => { let c = null; try { c = JSON.parse(localStorage.getItem(chaveMods(obra))); } catch (e) {} return Array.isArray(c) ? montarMods(c) : montarMods(c && c.l, c && c.em); };   // a cópia antiga era só a lista, sem a hora
  // banco ainda sem o passo 41: monta com a tabela, no mesmo formato. Só quem vê todas: para os outros a tabela responde pela metade
  async function modsAntigo(obra) {
    if (!['admin', 'engenharia'].includes(perfil)) throw new Error('falta atualizar o banco');
    const SIT = { solicitada: 'a_aprovar', aprovada: 'valendo', executada: 'pronta', conferida: 'pronta' }, m = new Map();
    const { data, error } = await todas(() => sb.from('personalizacoes').select('id,numero,pavimento,unidade,titulo,status,itens,versao,pers_ciencias(servico,por)').eq('obra', obra).in('status', Object.keys(SIT)).order('id')); if (error) throw error;
    for (const p of data) { if (!p.unidade) continue; const s = SIT[p.status], x = m.get(p.unidade) || { unidade: p.unidade, pavimento: p.pavimento, situacao: s, versao: 1, servicos: [] }; m.set(p.unidade, x);
      if (s === 'valendo' || (s === 'a_aprovar' && x.situacao === 'pronta')) x.situacao = s; x.versao = Math.max(x.versao, p.versao || 1);
      for (const i of p.itens && p.itens.length ? p.itens : [{}]) x.servicos.push({ id: p.id, numero: p.numero, titulo: p.titulo, servico: i.servico, oficio: i.oficio, texto: i.instrucao || p.titulo, situacao: s, ciente: (p.pers_ciencias || []).some(c => c.servico === i.servico) }); }
    return [...m.values()];
  }
  const modificados = obra => indo[obra] = indo[obra] || (async () => {
    modsAgora(obra).indo = true;
    if (navigator.onLine) try {
      const r = await todas(() => sb.rpc('modificados', { p_obra: obra }).order('unidade')); if (r.error && r.error.code !== 'PGRST202') throw r.error;
      const l = r.error ? await modsAntigo(obra) : r.data, em = new Date().toISOString(); if (!Array.isArray(l) || l.some(p => !p || p.unidade == null || !p.situacao)) throw new Error('resposta incompleta');
      try { localStorage.setItem(chaveMods(obra), JSON.stringify({ em, l })); } catch (e) { console.warn('modificados', e); } return mods[obra] = montarMods(l, em, true);
    } catch (e) { console.warn('modificados', e); }
    const antes = mods[obra]; return mods[obra] = antes && antes.size ? Object.assign(antes, { certo: false, indo: false }) : copiaMods(obra);
  })().finally(() => { delete indo[obra]; document.dispatchEvent(new CustomEvent('obra-mods', { detail: obra })); });
  // o que se sabe agora, sem esperar
  const modsAgora = obra => mods[obra] || (mods[obra] = copiaMods(obra));
  const horaDe = em => new Date(em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
  // '' quando o banco confirmou; senão, o que dizer de um apartamento que não aparece na lista
  const naoSei = m => m.certo ? '' : (m.indo ? 'Conferindo se há modificação. Não comece ainda.' : `Não sei, ${navigator.onLine ? 'o banco não respondeu' : 'sem sinal'}. Não comece: pergunte à Engenharia.`) + (m.em ? ` Na cópia deste aparelho, de ${horaDe(m.em)}, não havia modificação aqui.` : ' Este aparelho ainda não tem a lista dos modificados.');
  // guarda já ao entrar, em qualquer página: a obra aberta ou, na escolha de obra, todas as da pessoa
  async function guardarMods() { const l = obraId ? [obraId] : ((await obras.listar().catch(() => [])) || []).map(o => o.id); for (const o of l) await modificados(o);
    setInterval(() => { if (obraId && navigator.onLine && !document.hidden && !modsAgora(obraId).certo) modificados(obraId); }, 30000); addEventListener('online', () => { if (obraId) modificados(obraId); }); }

  function mostrarFalha(t) {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:#22425c;color:#fff;padding:24px;font:16px system-ui;text-align:center';
    d.textContent = t; document.body.appendChild(d);
  }
})();

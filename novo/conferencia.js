/* Conferências na versão nova: só o desenho das telas. As perguntas, a voz, as fotos e a gravação são do conferencia-motor.js,
   que liga os botões pelos mesmos ids da clássica. O que é só daqui: avisar que o apartamento é modificado. */
window.CONF_NOVA = function (M) {
  'use strict';
  const $ = id => document.getElementById(id), esc = M.esc, ic = Casca.icone, SIT = { ok: 'Conforme', nc: 'Não conforme', na: 'Não se aplica', vz: 'Sem resposta' }, COR = { ok: 'var(--certo)', nc: 'var(--pare)', na: 'var(--tinta2)', vz: 'var(--atencao)' };
  let mods = new Map();
  const q = OBRA => '?obra=' + encodeURIComponent(OBRA), obra = new URLSearchParams(location.search).get('obra') || '';
  const onde = c => [c.pavimento, c.comodo].filter(Boolean).join(', '), quando = s => s ? new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).replace(',', ' às') : '';
  const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  const conta = r => [pl(r.ok || 0, 'conforme', 'conformes'), pl(r.nc || 0, 'não conforme', 'não conformes'), r.na ? r.na + ' não se aplica' : '', r.vz ? r.vz + ' sem resposta' : '', r.foto ? r.foto + ' sem foto' : '', r.dif ? r.dif + ' com resposta diferente em dois aparelhos' : ''].filter(Boolean).join(', ');

  /* ---------- apartamento modificado ---------- */
  const mod = u => { const m = u && mods.get(String(u)); return m && m.situacao !== 'original' ? m : null; };
  function avisoModificado(pav, un) {
    if (!un) { const l = [...mods].filter(([, m]) => m.pavimento === pav && m.situacao !== 'original').map(([u]) => u); if (!pav) return ''; const nao = Casca.naoSei(mods); if (!l.length) return nao ? `<div class="aviso">${ic('alerta')}<div class="corpo"><b>${esc(nao)}</b></div></div>` : '';
      return `<div class="aviso">${ic('alerta')}<div class="corpo"><b>Neste pavimento há ${pl(l.length, 'apartamento modificado', 'apartamentos modificados')}</b><p>${l.sort().map(u => `<span class="modif">${esc(u)}</span>`).join(' ')}</p></div></div>`; }
    const m = mod(un); if (!m) { const nao = Casca.naoSei(mods); return nao ? `<div class="aviso">${ic('alerta')}<div class="corpo"><b>${esc(nao)}</b></div></div>` : ''; } const s = [...new Map(m.servicos.map(x => [x.servico + x.texto, x])).values()];
    return `<div class="aviso">${ic('alerta')}<div class="corpo"><b>${m.situacao === 'a_aprovar' ? `O ${esc(un)} tem modificação esperando aprovação` : `O ${esc(un)} é modificado: não confira pela planta padrão`}</b>
      ${s.length ? `<ul>${s.map(x => `<li>${x.servico ? `<b>${esc(x.servico)}:</b> ` : ''}${esc(x.texto)}</li>`).join('')}</ul>` : ''}<p><a href="${Casca.link('apartamento.html' + q(obra) + '&ap=' + encodeURIComponent(un))}" target="_blank" rel="noopener">Ver o que muda no ${esc(un)}</a></p></div></div>`;
  }
  const linhaItem = (nome, st, detalhe) => `<li><span class="sit" style="color:${COR[st]}">${SIT[st]}</span><b>${nome}</b>${detalhe ? `<p>${detalhe}</p>` : ''}</li>`;

  return {
    async pronta() { await Casca.pronta; Casca.guardar(async () => { await M.salvar(); }); mods = await Casca.modificados(obra); document.addEventListener('obra-mods', () => { mods = window.Nuvem.modsAgora(obra); if ($('cMod')) $('cMod').innerHTML = avisoModificado(M.SEL.pav, M.SEL.un); }); },
    recado: t => Casca.aviso(t, { erro: /^Não /.test(t) }),
    escolheu() { $('cMod').innerHTML = avisoModificado(M.SEL.pav, M.SEL.un); },
    // dito em voz alta junto com a abertura, e escrito na conversa
    falaModificado() { const m = mod(M.C.unidade); return !m ? (mods.certo ? '' : ' Atenção: não sei se este apartamento é modificado. Pergunte à Engenharia.') : m.situacao === 'a_aprovar' ? ' Atenção: este apartamento tem modificação esperando aprovação.' : ' Atenção: este apartamento é modificado. Confira pela modificação, não pela planta padrão.'; },

    inicio(pav, uns) {
      Casca.topo({ titulo: 'Conferências' });
      const S = M.SEL, P = M.PREF, H = M.HIST, op = (l, v) => l.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
      const cont = M.porTerminar().slice(0, 5);
      return `${cont.length ? `<section class="secao feitas" style="margin-bottom:24px"><header><h2>Conferências por terminar</h2></header>${cont.map(h => `<button type="button" data-cont="${esc(h.id)}">${h.unidade ? Casca.selo(h.unidade) : ''}<span class="corpo"><b>Continuar: ${esc(h.modelo_nome)}</b>${esc(onde(h))}<br><span class="fraco">${[(h.resumo || {}).vz ? h.resumo.vz + ' sem resposta' : '', (h.resumo || {}).foto ? h.resumo.foto + ' sem foto' : '', (h.resumo || {}).dif ? h.resumo.dif + ' com resposta diferente em dois aparelhos' : '', quando(h.inicio), h.aqui ? 'guardada neste aparelho' : ''].filter(Boolean).join(', ')}</span></span>${ic('avancar')}</button>`).join('')}</section>` : ''}<div class="dupla">${M.edita() ? `<section class="secao"><header><h2>Nova conferência</h2></header>
        <div class="fichas" role="group" aria-label="Ficha">${M.MODELOS.map(m => `<button type="button" data-m="${esc(m.id)}" aria-pressed="${S.modelo === m.id}"><b>${esc(m.nome)}</b><small>${m.itens.length} itens, ${esc(m.oficio)}</small></button>`).join('')}</div>
        <div class="onde3"><label class="campo"><span>Pavimento</span><select class="entra" id="cPav"><option value="">Escolha</option>${op(M.CFG.pavimentos.map(p => p.nome), S.pav)}</select></label>
          <label class="campo"><span>Apartamento</span><select class="entra" id="cUn"><option value="">Andar todo</option>${op(uns, S.un)}</select></label>
          <label class="campo"><span>Cômodo</span><select class="entra" id="cCo"><option value="">Todos</option>${op(M.comodos(), S.comodo)}</select></label></div>
        <div id="cMod" role="status" style="margin-top:14px">${avisoModificado(S.pav, S.un)}</div>
        <div class="comeca pe-fixo"><button class="bt principal" type="button" id="cVoz">${ic('microfone')}Começar por voz</button><button class="bt" type="button" id="cTela">Conferir na tela</button></div>
        ${M.SR ? '' : '<p class="fraco" style="margin-top:12px">Este navegador não reconhece voz. A conferência funciona tocando nos botões. Para falar, use o Chrome no Android ou o Safari no iPhone.</p>'}
        <details id="cVozCfg"><summary>Voz do assistente</summary><div class="voz">
          <label class="campo"><span>Voz</span><select class="entra" id="vVoz"></select></label>
          <label class="campo"><span>Velocidade: <span id="vVelT">${String(P.vel).replace('.', ',')}×</span></span><input type="range" id="vVel" min="0.9" max="1.7" step="0.05" value="${P.vel}"></label>
          <label class="marca"><input type="checkbox" id="vBip" ${P.bip ? 'checked' : ''}>Confirmar com um bip, sem falar “Beleza, próximo”</label>
          <button class="bt" type="button" id="vTeste">Ouvir esta voz</button>
          <p class="fraco">As vozes são as instaladas no celular. No Android dá para baixar outras em Configurações, Idiomas, Saída de texto para fala (Google).</p></div></details>
        <details class="ajuda"><summary>Como falar com o assistente</summary><ul><li>Responda do seu jeito: “tá ok”, “tá torto”, “deu 3 milímetros”.</li><li>Dá para responder vários itens de uma vez: “esperas ok e o alçapão também”.</li><li>Comandos: pula, volta, repete, não se aplica, quanto falta, pausa, o resto tá tudo ok, encerrar.</li><li>No não conforme, diga o que está errado e “tira” para fotografar.</li><li>No barulho, fone com microfone funciona melhor.</li></ul></details>
      </section>` : ''}
      <section class="secao feitas"><header><h2>Conferências feitas</h2></header>${H === null ? '<p class="aviso" style="margin-top:14px">Falta preparar o banco para guardar as conferências: rode o banco.sql no Supabase. Dá para testar mesmo assim: as pendências são criadas normalmente.</p>'
        : H.length ? H.map(h => `<button type="button" data-h="${esc(h.id)}">${h.unidade ? Casca.selo(h.unidade) : ''}<span class="corpo"><b>${esc(h.modelo_nome)}</b>${esc(onde(h))}<br><span class="fraco">${conta(h.resumo || {})}</span><br><span class="fraco">${quando(h.inicio)}, ${esc(M.nomeDe(h.por))}${h.status === 'andamento' ? ', em andamento' : ''}</span></span>${ic('avancar')}</button>`).join('')
        : '<p class="vazio">Nenhuma ainda.</p>'}</section></div>`;
    },

    conversa() {
      const C = M.C, V = M.VOZ;
      Casca.topo({ titulo: C.modelo.nome, selo: C.unidade, cel: C.modelo.nome, sub: [C.unidade ? 'Apartamento ' + C.unidade : '', onde(C)].filter(Boolean).join(', '), voltar: { texto: 'Encerrar', onclick: () => $('tFim') ? $('tFim').click() : M.recarregarInicio() } });
      return `<div class="conv"><div class="estado">${C.unidade ? avisoModificado(C.pavimento, C.unidade).replace('class="aviso"', 'class="aviso" style="width:100%"') : ''}<div id="prog">${M.barraProg()}</div>
        <span class="ctl"><button class="bt" type="button" id="tFalar" aria-pressed="${V.falar}">Voz</button>${M.SR ? `<button class="bt" type="button" id="tOuvir" aria-pressed="${V.ouvir}">${ic('microfone', 'p')}Microfone</button>` : ''}<button class="bt" type="button" id="tFim">Encerrar</button></span>
        <span class="mic" id="mic"><span class="d"></span><span id="micT">${V.ouvir ? 'Microfone pronto' : 'Microfone desligado: responda pelos botões'}</span></span></div>
        <div class="chat" id="chat" aria-live="polite" tabindex="0" aria-label="Conversa"></div><div class="atual" id="atual"></div></div>`;
    },

    atual(it, c) {
      const C = M.C, NC = M.NC, modo = M.MODO, SEC = { inicio: 'Condições de início', execucao: 'Execução do serviço', pos: 'Pós-execução' };
      const b = (cls, txt, fala, i) => `<button type="button" class="bt ${cls}" data-f="${esc(fala)}">${i ? ic(i, 'p') : ''}${txt}</button>`;
      const cab = it ? `<div><span class="meta">${it.secao ? esc(SEC[it.secao] || it.secao) + ', ' : ''}item ${esc(it.id.includes('.') ? it.id : M.itens().indexOf(it) + 1)}. ${c.ok + c.nc + c.na} de ${M.itens().length} respondidos</span><span class="q">${esc(it.txt)}</span>${C.unidade && /modificad/i.test(it.txt) ? `<span class="meta">No sistema, o ${esc(C.unidade)} ${mod(C.unidade) ? 'é modificado' : 'é padrão'}.</span>` : ''}</div>` : '';
      let h = '';
      if (modo === 'foto') h = `<span class="q">Não conforme: ${esc(NC ? NC.desc : '')}</span><div class="cam"><video playsinline muted autoplay></video></div><div class="fts">${(NC ? NC.fotos : []).map(f => `<img src="${f.url}" alt="Foto">`).join('')}</div>${NC && NC.semLocal ? '<p class="sem-local" role="status">Foto sem o local: libere a localização.</p>' : ''}
        <div class="bts">${b('principal', 'Tirar foto', 'tira', 'camera')}${b('', 'Galeria', 'galeria')}${NC && NC.fotos.length ? b('', 'Pronto', 'pronto') : b('', 'Colocar depois', 'sem foto')}</div>`;
      else if (modo === 'descricao') h = `${cab}<div class="junto"><input class="entra" id="dDesc" placeholder="O que está errado?" aria-label="O que está errado?" autocomplete="off"><button class="bt principal" type="button" id="dOk">OK</button></div><div class="bts">${b('', 'Pular', 'pula')}</div>`;
      else if (modo === 'confirmaPend') h = `<div><span class="q">Abrir pendência: ${esc(NC ? NC.desc : '')}</span><span class="meta">${esc([C.unidade ? 'Apartamento ' + C.unidade : C.pavimento, NC && M.comodoDe(NC.desc) || C.comodo, C.modelo.oficio].filter(Boolean).join(', '))}, ${NC && NC.fotos.length ? pl(NC.fotos.length, 'foto', 'fotos') : 'sem foto'}</span></div><div class="bts">${b('principal', 'Abrir pendência', 'sim')}${b('', 'Só anotar', 'só anota')}${b('', 'Mudar descrição', 'muda a descrição')}</div>`;
      else if (['confirmaResto', 'confirmaEncerrar', 'foraTol'].includes(modo)) h = `<span class="q">${{ confirmaResto: 'Marcar os que faltam como conforme?', confirmaEncerrar: 'Encerrar agora?', foraTol: 'Fora do limite. Marcar como não conforme?' }[modo]}</span><div class="bts">${b('principal', 'Sim', 'sim')}${b('', 'Não', 'não')}</div>`;
      else if (modo === 'pausa') h = `<span class="q">Pausado</span><div class="bts">${b('principal', 'Continuar', 'continuar')}</div>`;
      else if (it) h = `${cab}${it.tipo === 'medida' ? `<label class="campo"><span>Medida em ${esc(it.unidade)}, ${esc(M.limitesTxt(it))}</span><span class="junto"><input class="entra" id="nVal" type="number" inputmode="decimal" step="any"><button class="bt principal" type="button" id="nOk">OK</button></span></label>` : ''}
        <div class="bts">${it.tipo === 'medida' && !it.aceitaSim ? '' : b('sim', 'Conforme', 'sim', 'ok')}${b('nc', 'Não conforme', 'não conforme', 'fechar')}${b('', 'Não se aplica', 'não se aplica')}${b('', 'Pular', 'pula')}</div>`;
      return h + `<div class="junto"><input class="entra" id="dTxt" placeholder="Ou digite como falaria" autocomplete="off" aria-label="Digitar resposta"><button class="bt" type="button" id="dEnv">Enviar</button></div>`;
    },

    resumo(c) {
      const C = M.C, I = M.itens();
      Casca.topo({ titulo: C.modelo.nome, selo: C.unidade, sub: [onde(C), quando(C.inicio)].filter(Boolean).join(', '), voltar: { texto: 'Conferências', onclick: M.recarregarInicio } });
      return `<div class="placar">${[['ok', 'conforme', 'conformes'], ['nc', 'não conforme', 'não conformes'], ['na', 'não se aplica', 'não se aplica'], ['vz', 'sem resposta', 'sem resposta']].filter(x => c[x[0]] || x[0] < 'nd' && x[0] !== 'na').map(x => `<span style="color:${COR[x[0]]}"><b>${c[x[0]]}</b>${c[x[0]] === 1 ? x[1] : x[2]}</span>`).join('')}</div>${M.barraProg()}
        ${I.some(it => (M.resp(it) || {}).naFila) ? `<div class="aviso pare-f" style="margin-top:16px">${ic('alerta')}<span class="corpo">Há pendência guardada neste celular. Ela vai sozinha quando o sinal voltar, na próxima vez que o site for aberto.</span><button class="bt" type="button" id="rePend">Enviar agora</button></div>` : ''}
        <ul class="lista itens" style="margin-top:14px">${I.map(it => { const x = M.resp(it) || {}, st = x.st || 'vz';
          return linhaItem((it.id.includes('.') ? esc(it.id) + ' ' : '') + esc(it.txt), st, st === 'ok' ? [x.valor != null ? M.num(x.valor) + ' ' + esc(it.unidade) : '', x.lote ? 'marcado no “resto tudo ok”' : x.semMedida ? 'dentro da tolerância' : ''].filter(Boolean).join(', ')
            : st === 'nc' ? esc(x.desc || '') + (x.semFoto ? '. <b style="color:var(--pare)">Falta a foto.</b><br><button class="bt" type="button" data-foto="' + esc(it.id) + '">' + ic('camera') + 'Colocar foto</button>' : x.pnum ? `. <a href="${Casca.link('pendencias.html' + q(obra))}">Pendência ${x.pnum}</a>` : x.naFila ? '. <b style="color:var(--pare)">Pendência ainda não enviada' + (x.pendErro ? ': ' + esc(x.pendErro) : '') + '</b>' : x.pend ? '. Pendência aberta' : '. Só anotado' + M.fotosHtml(x)) + M.difHtml(x) : ''); }).join('')}</ul>
        <div class="comeca" style="max-width:560px"><button class="bt principal" type="button" id="nova">Nova conferência</button>${I.some(it => !M.respondido(it)) && M.edita() ? '<button class="bt" type="button" id="cont">Responder os que faltam</button>' : ''}</div>`;
    },

    guardada(h) {
      Casca.folha({ titulo: h.modelo_nome, larga: true, html: `<p>${h.unidade ? Casca.selo(h.unidade) + ' ' : ''}${esc(onde(h))}<br><span class="fraco">${quando(h.inicio)}, ${esc(M.nomeDe(h.por))}, ${h.modo === 'voz' ? 'por voz' : 'na tela'}</span></p>
        <ul class="lista itens">${(h.itens || []).map(x => { const st = x.st || 'vz'; return linhaItem(esc(x.txt), st, st === 'ok' ? [x.valor != null ? M.num(x.valor) + ' ' + esc(x.unidade || '') : '', x.lote ? 'marcado no “resto tudo ok”' : ''].filter(Boolean).join(', ') : st === 'nc' ? esc(x.desc || '') + (x.semFoto ? '. Falta a foto' : x.pnum ? '. Pendência ' + x.pnum : x.pend ? '. Pendência aberta' : '. Só anotado' + M.fotosHtml(x)) + M.difHtml(x) : ''); }).join('')}</ul>` }); M.verFotos(document);
    }
  };
};
window.TUTORIAL = [
  { alvo: '.fichas', titulo: 'Escolha a ficha', texto: 'Cada serviço tem a sua ficha, com os itens que serão perguntados.' },
  { alvo: '.onde3', titulo: 'Diga onde', texto: 'Escolha o pavimento e o apartamento. Se ele for modificado, a tela avisa antes de começar.' },
  { alvo: '.comeca', titulo: 'Por voz ou na tela', texto: 'Por voz, o celular pergunta e você responde falando. Na tela, você toca nos botões.' },
  { alvo: '.feitas', titulo: 'O que já foi conferido', texto: 'Toque em uma conferência para ver as respostas de cada item.' }
];

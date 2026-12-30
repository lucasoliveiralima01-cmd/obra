/* =====================================================================
   Conferência por voz (FVQ): o "entendedor" da conversa, sem IA.
   Recebe o que a pessoa falou (texto vindo do reconhecimento de voz do
   celular) e devolve o que ela quis dizer: conforme, não conforme, medida,
   comandos (pula, volta, repete, não se aplica, quanto falta, foto…) e
   outros itens citados na mesma frase ("sim, e o alçapão também").
   Também guarda as variações de fala do assistente, para a conversa não
   ficar sempre igual.
   Funciona no navegador (window.FVQVoz) e no Node (testes).
   ===================================================================== */
(function (root) {
  'use strict';
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[“”"'!?;:]/g, ' ').replace(/\s+/g, ' ').trim();

  /* ---------- números falados: "noventa e dois", "2,5", "três e meio", "90 e poucos" ---------- */
  const UN = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
    quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
    sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
    seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000 };
  // lê o primeiro número da frase; devolve {valor, unidade, vago} ou null
  function numero(txt) {
    let t = norm(txt).replace(/(\d)\s*,\s*(\d)/g, '$1.$2').replace(/\s*,\s*/g, ' ');
    const vago = /\b(e poucos?|e pouquinho|e pouco|e alguma coisa|mais ou menos|uns|umas|quase|cerca de|por volta)\b/.test(t);
    let valor = null, fim = -1;
    const md = t.match(/(-?\d+(?:\.\d+)?)/);
    if (md) { valor = parseFloat(md[1]); fim = md.index + md[0].length;
      const rest = t.slice(fim); if (/^\s*e meio\b/.test(rest)) { valor += 0.5; fim += rest.match(/^\s*e meio/)[0].length; } }
    else {
      // por extenso: soma as palavras numéricas seguidas, ligadas por "e"
      const ws = t.split(' '); let i = 0, achou = false, total = 0, ini = -1;
      for (; i < ws.length; i++) {
        const w = ws[i];
        if (UN[w] != null) { if (!achou) ini = i; achou = true; total += UN[w] === 1000 ? (total ? total * 999 : 999) : UN[w]; continue; }
        if (achou && w === 'e' && i + 1 < ws.length && (UN[ws[i + 1]] != null || ws[i + 1] === 'meio')) continue;
        if (achou && w === 'meio') { total += 0.5; continue; }
        if (achou && (w === 'virgula' || w === 'ponto') && UN[ws[i + 1]] != null) { const d = UN[ws[i + 1]]; total += d / (d >= 10 ? 100 : 10); i++; continue; }
        if (achou) break;
      }
      if (achou) { valor = total; fim = ws.slice(0, i).join(' ').length; }
      // "um" / "uma" sozinho costuma ser artigo ("uma folga"): só vale com unidade logo depois
      if (achou && (total === 1) && !/^\s*(mm|cm|m|milimetros?|centimetros?|metros?|grau|graus)\b/.test(t.slice(fim))) valor = null;
    }
    if (valor == null) return null;
    const depois = t.slice(fim);
    const u = depois.match(/^\s*(mm|milimetros?|cm|centimetros?|m\b|metros?|graus?|%|por cento)/);
    const unidade = !u ? null : /^m(m|ili)/.test(u[1].trim()) ? 'mm' : /^c/.test(u[1].trim()) ? 'cm' : /^(m|metro)/.test(u[1].trim()) ? 'm' : /grau/.test(u[1]) ? 'graus' : '%';
    return { valor, unidade, vago: vago || /\be poucos?\b/.test(depois.slice(0, 12)) };
  }
  // converte para a unidade do item
  function converte(v, de, para) {
    if (!de || !para || de === para) return v;
    const f = { mm: 1, cm: 10, m: 1000 };
    return f[de] && f[para] ? v * f[de] / f[para] : v;
  }

  /* ---------- intenções ---------- */
  /* Só vira "sim" com sinal claro de que está certo e nenhuma palavra de defeito. Na dúvida fica sem resposta e o motor pergunta de novo:
     conforme errado esconde defeito, repetir a pergunta não custa nada. Cada palavra é de um tipo:
     n nega, r defeito, b certo, d dúvida, m "mas", l ligação ("e", "ou"), v tá/ficou/tem, i intensidade ("bem"), f não diz nada, u desconhecida */
  const EXPRESSOES = [
    [/\b(nao (tem|ha|vi|achei|deu|teve) )?((sem|nenhum) (problemas?|novidades?|erros?|defeitos?)( nenhum)?|(problema|defeito|erro) nenhum)\b|\b(nao (ta|esta|ficou) )?falt(a|ou|ando) nada\b|\bnao (falt(a|ou)|tem) (mais )?nada (nao|de errado|errado|a (reclamar|declarar)|pra (reclamar|fazer))\b|\bnao falt(a|ou) (mais )?nada\b|\bnao da pra reclamar\b/g, ' _b '],
    [/\b(pode|podem) (passar|liberar|fechar)\b|\b(cem|100) ?(%|por cento)|\bde boa\b|\bshow de bola\b|\bno capricho\b|\bnos conformes\b|\bzero bala\b|\bna regua\b|\b(no|em) (lugar|prumo|esquadro|nivel|padrao)( certo)?\b|\bcom certeza\b/g, ' _b '],
    [/\bmeia boca\b|\b(feito )?nas coxas\b|\bfora d[oae]s?\b|\bpor fazer\b|\ba desejar\b|\bsom (de )?(oco|cavo)\b/g, ' _r '],
    [/\bmais ou menos\b|\bsei la\b|\bnao (sei|lembro|olhei|conferi|verifiquei|medi|testei|consigo|consegui|entendi)\b|\bnao (da|deu) (pra|para) (ver|saber|conferir|medir|testar)\b|\bmais pra\b|\b(de|em) parte\b|\bsera que\b|\bnao tem nada$/g, ' _d ']
  ];
  const DEFEITO = new RegExp('^(' + ['trinc\\w*', 'fissur\\w*', 'rach\\w*', 'defeit\\w*', 'problem\\w*', 'manch\\w*', 'vaz(a|am|ou|ando|amentos?)', 'infiltr\\w*', 'buracos?', 'esburacad[oa]s?', 'furos?', 'furad[oa]s?', 'furou', 'risc(os?|ad[oa]s?|ou|aram)', 'arranh\\w*',
    'amass(ad[oa]s?|ou|aram|ando)', 'lasc\\w*', 'quebr\\w*', 'solt\\w*', '(des)col(ad[oa]s?|ou|ando|aram|a|am)', 'desc[eo]lan\\w*', '\\w*raspa\\w*', 'pega(ndo|m)?', 'arrast\\w*', 'agarr\\w*', 'enrosc\\w*', 'emperr\\w*', 'trav(ad[oa]s?|a|ando|ou)', 'folgas?', 'folgad[oa]s?', 'frestas?', '\\w*torti?n?h?[oa]s?', 'entort\\w*', 'tosto',
    'desniv\\w*', 'desalin\\w*', 'desaprum\\w*', 'desencaix\\w*', 'despre\\w*', 'desplac\\w*', 'destac(ad[oa]s?|ando|ou)', 'desgast\\w*', 'empen\\w*', 'erros?', 'errad[oa]s?', 'erradinh[oa]s?', 'ruim', 'ruins', 'ruinzinh[oa]', 'pessim[oa]s?', 'horrivel', 'horriveis', 'fei[oa]s?', 'porcaria', 'droga', 'lixo', 'zoad[oa]s?', 'bichad[oa]s?', 'podres?', 'gambiarras?',
    'frouxos?', 'frouxas?', 'bamb[oa]s?', 'bambeando', 'balanc\\w*', 'mexendo', 'mole', 'moles', 'suj\\w*', 'danific\\w*', 'danos?', 'estrag\\w*', 'irregular\\w*', 'inacabad[oa]s?', 'incomplet[oa]s?', 'pendentes?', 'pendencias?', 'falt(a|am|ou|aram|ando|as)', 'falh\\w*', 'refaz(er)?', 'refeit[oa]', 'corrigir', 'arrumar', 'consertar', 'trocar', 'ajustar', 'ajustes?', 'retoques?', 'retocar', 'reparos?',
    'umid[oa]s?', 'molhad[oa]s?', 'mofo', 'mofad[oa]s?', 'bolhas?', 'ondulad[oa]s?', 'ondulac\\w*', 'ondas?', 'estuf\\w*', 'oc[oa]s?', 'ced(eu|endo)', 'ca(iu|indo|ido|ida)', 'ferrug\\w*', 'enferruj\\w*', 'reprov\\w*', 'negativo', 'mal', 'barrig\\w*', 'torcid[oa]s?', 'escorr\\w*', 'ping\\w*', 'gotej\\w*', 'rang\\w*', 'ressaltos?', 'degraus?', 'dentes?', 'rebarbas?', 'imperfei\\w*', 'afund\\w*', 'inclinad[oa]s?', 'tombad[oa]s?', 'abert[oa]s?', 'abr(iu|iram)', 'fora', 'sobr(a|ando|ou)', 'inconforme', 'desconforme', 'diferentes?', 'batid[oa]s?', 'curt[oa]s?', 'apodrec\\w*', 'desnivel'].join('|') + ')$');
  const CERTO = new RegExp('^(' + ['sim', 'ok', 'okay', 'oquei', 'okei', 'cert[oa]s?', 'certinh[oa]s?', 'corret[oa]s?', 'corretamente', 'conformes?', 'confere', 'beleza', 'belezinha', 'blz', 'positivo', 'afirmativo', 'aham', 'uhum', 'isso', 'perfeit[oa]s?', 'show', 'joia', 'top', 'bom', 'bons', 'boas?', 'otim[oa]s?', 'excelentes?', 'legal', 'bacana', 'file', 'tranquil[oa]s?', 'exato', 'exatamente', 'claro', 'direito', 'direitinho', 'normal', 'normais', 'impecavel', 'caprichad[oa]s?', 'bonit[oa]s?', 'lind[oa]s?', 'redondinh[oa]s?', 'zerad[oa]s?', 'fechou', 'aprovad[oa]s?', 'liberad[oa]s?',
    'feit[oa]s?', 'pront[oa]s?', 'prontinh[oa]s?', 'conclui\\w*', 'finalizad[oa]s?', 'terminad[oa]s?', 'executad[oa]s?', 'instalad[oa]s?', 'fixad[oa]s?', 'parafusad[oa]s?', 'colocad[oa]s?', 'posicionad[oa]s?', 'encaixad[oa]s?', 'colad[oa]s?', 'alinhad[oa]s?', 'nivelad[oa]s?', 'aprumad[oa]s?', 'preenchid[oa]s?', 'calafetad[oa]s?', 'vedad[oa]s?', 'tratad[oa]s?', 'corrigid[oa]s?', 'acabad[oa]s?', 'conferid[oa]s?', 'checad[oa]s?', 'limp[oa]s?', 'limpinh[oa]s?', 'firmes?', 'estave(l|is)', 'inteir[oa]s?', 'intact[oa]s?', 'funcionando', 'abrindo', 'fechando', 'segur[oa]s?', 'ret[oa]s?', 'retinh[oa]s?', 'lis[oa]s?', 'lisinh[oa]s?', 'disponive(l|is)', 'dentro'].join('|') + ')$');
  const TIPO = [['n', /^(nao|sem|nem|nunca|jamais|nada|nenhum|nenhuma|num)$/], ['r', DEFEITO], ['b', CERTO], ['d', /^(acho|talvez|quase|parece|parecendo|depende|razoave(l|is)|passavel|aparentemente|teoricamente|parcial\w*|metade|maioria|alguns|algumas|deve|devem|sei|tipo|duvida|regular)$/],
    ['m', /^(mas|porem|so|exceto|menos|tirando|embora)$/], ['l', /^(e|ou|,|de|da|do|um|uma|com)$/], ['v', /^(ta|tao|esta|estao|to|ficou|ficaram|fico|tem|tinha)$/], ['i', /^(bem|muit[oa]s?|mais|meio|pouco|pouquinho|tudo|tod[oa]s?|totalmente|completamente|super|bastante|100|ainda)$/],
    ['f', /^(\d[\d.,]*|mm|cm|m|milimetros?|centimetros?|metros?|graus?|a|o|as|os|no|na|nos|nas|em|que|se|ja|aqui|ali|la|ai|ne|eh|entao|olha|rapaz|cara|senhor|senhora|foi|foram|era|deu|deram|passou|ser|estar|vi|achei|encontrei|percebi|notei|peguei|apareceu|existe|ha|precisa|precisou|precisam|pra|para|por|pelo|pela|isso|esse|essa|este|esta|ele|ela|eles|elas|tambem|agora|mesmo|algum|alguma|visivel|aparente|lado|canto|parte|igual|conforme|projeto)$/]];
  // folga, fresta, furo e desnível: quando a ficha pede ("folga de 1 cm"), a palavra sozinha não é defeito nem a falta dela é acerto
  const PEDIDO = [/^folgas?$/, /^frestas?$/, /^furos?$/, /^desnivel$/];
  const pedidos = it => { const t = norm(it && it.txt); return PEDIDO.filter(re => t.split(/[^a-z]+/).some((w, i, l) => re.test(w) && l[i - 1] !== 'sem')); };
  /* Lista fechada do "sim": sinal claro, defeito negado, estas palavras neutras e as do item. Sobrou qualquer outra ("sim, com esforço", "ontem tava ok",
     "se lixar fica ok"), pergunta de novo. Palavra nova só entra aqui se nunca muda o "tá certo" para "tá certo em parte", "vai ficar" ou "era" */
  const NEUTRA = /^(a|o|as|os|no|na|nos|nas|em|e|de|da|do|com|ja|aqui|ai|ne|eh|entao|olha|rapaz|cara|senhor|senhora|foi|foram|deu|deram|passou|isso|ess[ea]s?|est[ea]|el[ea]s?|tambem|agora|mesmo|igual|conforme|projeto|padrao|pra|para|por|pelo|pela|mas|porem|bem|muit[oa]s?|super|bastante|tudo|tod[oa]s?|totalmente|completamente|100|ta|tao|estao|to|ficou|ficaram|tem|ok)$/;
  const COM_NAO = /^(vi|achei|encontrei|percebi|notei|peguei|apareceu|existe|ha|precis(a|am|ou))$/;   // só fazem parte do "sim" logo depois do "não"
  const EM_PARTE = /^(canto|cima|baixo|embaixo|antes|quant[oa]s?|qual|teve|tipo)$/;   // estão nas fichas, mas numa resposta dizem "só uma parte"
  const palavras = l => new Set(l.flatMap(x => norm([x.txt].concat(x.perguntas || [], x.chaves || []).join(' ')).split(/[^a-z]+/)));
  // ctx: { it: item perguntado, itens: todos } (as palavras da ficha contam como conhecidas)
  function sentido(t, ctx) {
    const pede = pedidos(ctx && ctx.it), daFicha = palavras((ctx && ctx.itens) || []);
    const falados = [ctx && ctx.it].filter(Boolean).concat(itensCitados(t, (ctx && ctx.itens) || [])), delas = palavras(falados), mede = falados.some(x => x.tipo === 'medida') && !!numero(t), ehNum = w => /^\d/.test(w) || UN[w] != null;
    if (/^\W*(s)\W*$/.test(t)) return { pol: 'sim', livre: 'sim' };
    for (const [re, por] of EXPRESSOES) t = t.replace(re, por);
    const ws = t.replace(/,/g, ' , ').replace(/[^\w%,.]+/g, ' ').replace(/\.(?!\d)/g, ' , ').trim().split(/\s+/);
    const tipo = w => /^_\w$/.test(w) ? w[1] : w === ',' ? 'l' : pede.some(re => re.test(w)) ? 'p' : (TIPO.find(x => x[1].test(w)) || [daFicha.has(w) ? 'f' : 'u'])[0];
    let bom = 0, ruim = 0, duvida = 0, nega = '', carrega = false, engole = false, mas = false, incerto = false, negados = 0, antes = '';
    for (let k = 0; k < ws.length; k++) {
      const w = ws[k]; let x = tipo(w);
      if (x === 'i') { const y = ws.slice(k + 1).map(tipo).find(z => z !== 'i' && z !== 'f'); x = w === 'bem' && (!y || y === 'l' || y === 'm' || y === 'n') ? 'b' : nega && /^muit/.test(w) && y === 'r' ? 'd' : 'f'; if (x === 'f') continue; }
      if (w === ',') { if (nega && /^(nao|nada)$/.test(antes)) { if (ws.slice(k + 1).some(z => /[rbd]/.test(tipo(z)))) nega = ''; } else if (nega) { ruim++; nega = ''; } engole = false; antes = w; continue; }
      if (x === 'n') {
        if (nega) { if (w === 'sem' && nega !== 'sem') duvida++; }           // "não está sem trinca": o contrário do contrário
        else if (carrega === 'n' || k === ws.length - 1 && (bom || ruim || negados)) { if (!carrega && k === ws.length - 1) incerto = true; else if (k < ws.length - 1) nega = w; }   // "tá solto não" sozinho é dúvida; "não tá solto não" já foi negado
        else nega = w;
      } else if (x === 'r') { if (carrega === 'n' && !nega) incerto = true; else if (nega || carrega) { const falta = /^fur|^risc/.test(w); if (falta && /^risc/.test(w)) duvida++; else if (falta) ruim++; else negados++; carrega = 'n'; nega = ''; } else { ruim++; carrega = false; engole = w === 'mal'; } }
      else if (x === 'b') { const neg = nega; if (nega) { ruim++; nega = ''; engole = true; } else if (!engole) { bom++; mas = false; } carrega = neg ? 'n' : false; }
      else if (x === 'd') { duvida++; carrega = false; }
      else if (x === 'm') { mas = true; carrega = false; engole = false; if (nega) { ruim++; nega = ''; } }
      else if (x === 'l') { if (carrega && w === 'ou') carrega = 'ou'; }
      else if (x === 'v') { if (w === 'tao' && /^(ta|esta|estao|ficou|ficaram)$/.test(antes)) duvida++;   // "não tá tão ruim"
        carrega = false; engole = false; const y = tipo(ws[k + 1] || ','); if (y === 'u' && !nega) duvida++; }   // "tá" seguido de algo que não conheço
      else if (x === 'p') { if (nega) { duvida++; nega = ''; } }
      else if (x === 'u') { if (nega) { ruim++; nega = ''; engole = true; } carrega = false; }
      else if (/^\d/.test(w)) mas = false;   // "sim, mas o nível deu 8"
      antes = w;
    }
    if (nega) ruim++;
    if (mas && !ruim) duvida++;   // "bom, mas…", "certo, menos o canto"
    if (bom && ruim) return { pol: null, livre: null, conflito: true };
    const livre = incerto ? null : ruim ? 'nao' : bom + negados && !duvida ? 'sim' : null;
    const sobra = ws.some((w, k) => { if (w === 'de' && ehNum(ws[k - 1]) && ehNum(ws[k + 1])) return true; if (w === ',' || w === '_b' || NEUTRA.test(w)) return false; if (w === 'ou') return !negados; if (COM_NAO.test(w)) return !/^(nao|nem)$/.test(ws[k - 1]);
      if (ehNum(w) || /^(meio|virgula|ponto|mm|cm|m|(mili|centi)?metros?|graus?)$/.test(w)) return !mede;
      return !/^[nrbp]$/.test(tipo(w)) && (EM_PARTE.test(w) || !delas.has(w)); });
    // "pronto" sozinho é o fim da foto anterior dito tarde
    return { pol: livre === 'sim' && (sobra || t.trim() === 'pronto') ? null : livre, livre, sobra };
  }
  const COMANDOS = [
    ['repetir', /\b(repete|repita|repetir|como (e|que e)|o que|oi|hein|nao entendi|fala de novo|de novo|nao ouvi|pode repetir)\b/],
    ['voltar', /\b(volta|voltar|anterior|o de antes|corrige o ultimo|corrigir o ultimo|errei|me enganei|desfaz|desfazer)\b/],
    ['pular', /\b(pula|pular|pule|deixa (pra|para) depois|depois eu vejo|volto depois|passa (esse|essa|pro proximo)|proximo item|pode pular|ainda nao (deu|vi))\b/],
    ['na', /\b(nao se aplica|nao aplica|nao existe( (isso|esse|essa|aqui|nesse|neste).*)?$|nao tem (isso|esse|essa) (aqui|nesse|neste)|n a$|nao precisa( disso)?$|nao tem aqui|nesse (apto|apartamento) nao tem)\b/],
    ['status', /\b(quanto falta|quantos faltam|quantos itens|onde (a gente )?(esta|ta)|em que item|qual item|resumo|como (ta|esta) indo)\b/],
    ['pausa', /\b(pausa|pausar|espera|espera ai|aguarda|um minuto|um momento|so um pouco|segura ai)\b/],
    ['continuar', /\b(continua|continuar|pode continuar|vamos la|bora|segue|seguir|voltei)\b/],
    ['encerrar', /\b(encerra|encerrar|terminar|termina|finaliza|finalizar|acabou|chega por hoje|parar a conferencia|cancela a conferencia)\b/],
    ['foto', /\b(tira|tirar|bate|bater|fotografa|foto|clica|captura)\b/],
    ['semfoto', /\b(sem foto|nao precisa de foto|nao quero foto|pula a foto|dispensa a foto|foto .*depois|depois .*foto)\b/],
    ['camera', /\b(abre a camera|abrir a camera|abre camera|liga a camera|camera)\b/],
    ['restotudo', /\b(o resto (ta |esta )?(tudo )?(ok|certo|conforme|bom)|resto (ta |esta )?tudo (ok|certo|conforme)|todo o resto|tudo o resto|todos os outros (estao |tao |ta )?(ok|certos|conformes)|o restante (ta |esta )?(ok|certo|conforme))\b/],
    ['anotar', /^(anota|anote|observacao|obs|anotar)\b/]
  ];
  // o que a frase quer dizer: {pol: 'sim'|'nao'|null, livre: o pol sem a lista fechada, para o que não marca conforme, sobra: tem palavra fora da lista, conflito: disse que está bom e citou defeito, cmds: [...], num, texto}
  function entender(txt, ctx) {
    const t = norm(txt); const cmds = [];
    for (const [k, re] of COMANDOS) if (re.test(t)) cmds.push(k);
    // "não se aplica" não é "não"; "sem foto" não é "foto"
    if (cmds.includes('na')) { const i = cmds.indexOf('voltar'); if (i >= 0 && !/\bvolta/.test(t)) cmds.splice(i, 1); }
    if (cmds.includes('semfoto')) { for (const c of ['foto', 'pular']) { const i = cmds.indexOf(c); if (i >= 0) cmds.splice(i, 1); } }
    if (cmds.includes('camera') && cmds.includes('foto') && !/\b(tira|bate|clica)\b/.test(t)) cmds.splice(cmds.indexOf('foto'), 1);
    const s = sentido(t.replace(/\bnao se aplica\b|\bnao aplica\b/g, ' ').replace(COMANDOS.find(c => c[0] === 'semfoto')[1], ' '), ctx); let pol = s.pol, livre = s.livre;
    // "quanto falta" não é "falta"; "espera aí" não é resposta
    if (['status', 'pausa', 'encerrar', 'repetir', 'continuar'].some(c => cmds.includes(c))) pol = livre = null;
    const num = numero(t); return { pol, livre, sobra: !!s.sobra, conflito: !!s.conflito || (s.pol === 'nao' && !!num && !/\bnao\b/.test(t)), cmds, num, texto: String(txt || '').trim(), t };
  }
  // itens citados na frase (por palavras-chave), na ordem em que aparecem
  function itensCitados(txt, itens) {
    const t = ' ' + norm(txt) + ' '; const r = [];
    for (const it of itens) for (const k of it.chaves || []) { const i = t.indexOf(' ' + norm(k)); if (i >= 0) { r.push({ it, i }); break; } }
    return r.sort((a, b) => a.i - b.i).map(x => x.it);
  }
  // divide a frase em pedaços ("sim, e o alçapão também tá ok, mas o nível deu 8")
  const pedacos = txt => norm(txt).split(/\s*(?:,|;|\bmas\b|\be tambem\b|\bja o\b|\bja a\b|\bagora o\b|\bagora a\b|\balem disso\b|\be o\b|\be a\b|\be os\b|\be as\b)\s*/).filter(Boolean);

  /* ---------- variações de fala ---------- */
  const FALAS = {
    ok: ['Beleza.', 'Anotado.', 'Certo.', 'Ok.', 'Marquei.', 'Perfeito.', 'Show.', 'Fechado.', 'Combinado.', 'Tranquilo.'],
    okMedida: ['Anotei {v}.', '{v}, anotado.', 'Ok, {v}.', 'Beleza, {v}.'],
    transicao: ['', '', 'Agora: ', 'Próximo: ', 'E ', 'Seguindo: ', 'Vamos lá: '],
    nc: ['Entendi, não conforme.', 'Ok, vou marcar como não conforme.', 'Anotado como não conforme.'],
    oQueErrado: ['O que está errado?', 'Me diz o que encontrou.', 'Qual é o problema?', 'O que você viu de errado?'],
    na: ['Ok, não se aplica.', 'Certo, fica como não se aplica.', 'Beleza, não se aplica aqui.'],
    pulei: ['Ok, deixo esse pra depois.', 'Beleza, volto nele no final.', 'Pulei, a gente volta nele.'],
    naoEntendi: ['Não entendi. É conforme ou não conforme?', 'Pode repetir? Diga sim ou não.', 'Desculpa, não peguei. Está conforme?'],
    pedeNumero: ['Quanto deu exatamente?', 'Me fala o número certinho.', 'Qual foi a medida exata?'],
    ultimo: ['Último item: ', 'Pra fechar: ', 'Por último: '],
    metade: ['Metade feita. ', 'Já passamos da metade. ', ''],
    jaDisse: ['{i} você já me disse que está ok.', '{i} já ficou marcado.'],
    pausa: ['Ok, fico esperando. Diga "continuar" quando quiser.', 'Pausado. É só falar "continuar".'],
    voltei: ['Voltando.', 'Ok, de volta.', 'Bora continuar.']
  };
  function sorteio() { const ult = {}; return (k, vars) => { const L = FALAS[k] || [k]; let i = Math.floor(Math.random() * L.length); if (L.length > 1 && i === ult[k]) i = (i + 1) % L.length; ult[k] = i;
    return L[i].replace(/\{(\w+)\}/g, (_, n) => vars && vars[n] != null ? vars[n] : ''); }; }

  const API = { norm, numero, converte, entender, itensCitados, pedacos, FALAS, sorteio };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.FVQVoz = API;
})(typeof window !== 'undefined' ? window : globalThis);

-- Regras do passo 40, cada pessoa com o próprio login (dados inventados). Quem roda é o banco.sh. Só aparece o que falhou.
create temp table falhas (n serial, nome text, detalhe text);
grant all on falhas, falhas_n_seq to public;
create temp table ids (k text primary key, id uuid default gen_random_uuid());
insert into ids (k) select unnest('{p1,p2,p3,p4,p5,p6,m1,m2,m3,m4,m5,mat,e1,s1,d1,prod,pal,pal2,c1,c2,c3,c4,c5,est,r1,r2}'::text[]);
grant select on ids to public;
create function pg_temp.i(p text) returns uuid language sql as $$ select id from ids where k = p $$;
-- vira a pessoa; '' volta a ser o servidor
create function pg_temp.eu(p text) returns void language plpgsql as $$ begin
  reset role; perform set_config('request.jwt.claims', case when p = '' then '' else jsonb_build_object('email', p || '@t.com')::text end, false);
  if p <> '' then set role authenticated; end if; end $$;
-- t: tem que dar verdadeiro. da: tem que funcionar. nao: tem que ser recusado com este texto
create function pg_temp.t(nome text, q text) returns void language plpgsql as $$ declare r boolean; begin
  execute 'select ' || q into r; if r is not true then insert into falhas (nome, detalhe) values (nome, 'deu ' || coalesce(r::text, 'nulo')); end if;
exception when others then insert into falhas (nome, detalhe) values (nome, sqlerrm); end $$;
create function pg_temp.da(nome text, q text) returns void language plpgsql as $$ declare n int; begin
  execute q; get diagnostics n = row_count; if n = 0 then insert into falhas (nome, detalhe) values (nome, 'não mexeu em nada'); end if;
exception when others then insert into falhas (nome, detalhe) values (nome, sqlerrm); end $$;
create function pg_temp.nao(nome text, q text, texto text) returns void language plpgsql as $$ declare n int; begin
  begin execute q; get diagnostics n = row_count; if n > 0 then raise exception 'FOI ACEITO'; end if;   -- desfaz, para não atrapalhar o resto
    if texto <> '' then raise exception 'não mexeu em nada, sem dizer por quê'; end if;
  exception when others then if sqlerrm = 'FOI ACEITO' or sqlerrm !~ texto then insert into falhas (nome, detalhe) values (nome, sqlerrm); end if; end; end $$;
create function pg_temp.avisos(tipo text) returns int language sql security definer as $$ select count(*)::int from net.enviados where tipo in (body ->> 'tipo', body -> 'evento' ->> 'acao') $$;

insert into public.obras (id, nome) values ('mod', 'Modelo'), ('ob2', 'Outra');
insert into auth.users (email) select p || '@t.com' from unnest('{adm,en,sg,pedr,pedr2,ele,cons,alm}'::text[]) p;
insert into public.membros (email, perfil, disciplinas, obras) values ('adm@t.com', 'admin', '{}', '{}'), ('en@t.com', 'engenharia', '{}', '{mod}'), ('sg@t.com', 'seguranca', '{}', '{mod}'), ('pedr@t.com', 'campo', '{Pedreiro}', '{mod}'),
  ('pedr2@t.com', 'campo', '{Pedreiro}', '{mod}'), ('ele@t.com', 'campo', '{Eletricista}', '{mod}'), ('cons@t.com', 'consulta', '{}', '{mod}'), ('alm@t.com', 'almoxarifado', '{}', '{mod}');
insert into public.pend_config (obra, pavimentos) values ('mod', '[{"nome": "3º pavimento", "unidades": ["301", "302"]}, {"nome": "4º pavimento", "unidades": ["401"]}]') on conflict (obra) do update set pavimentos = excluded.pavimentos;
update public.push_config set funcao_url = 'http://x/', segredo = 's' where id = 1;
update public.avisos_config set dias = '{1,2,3,4,5,6,7}'; delete from public.feriados;
create or replace function public.feriado(p_dia date) returns text language sql as 'select null::text';

-- ---- pendência de segurança ----
create function pg_temp.nova(quem text, k text, seg boolean, st text) returns void language plpgsql as $$ begin
  perform pg_temp.eu(quem); insert into public.pendencias (id, obra, pavimento, local_tipo, unidade, tipo, prioridade, disciplina, seguranca, status) values (pg_temp.i(k), 'mod', '3º pavimento', 'Apartamento', '301', 'Fissura', 'media', 'Pedreiro', seg, st); end $$;
create function pg_temp.st(k text) returns text language sql security definer as $$ select status || ' ' || seguranca from public.pendencias where id = (select id from ids where ids.k = $1) $$;
select pg_temp.nova('en', 'p1', true, 'aberta'); select pg_temp.t('Engenharia cria de segurança: vai para avaliação', $$pg_temp.st('p1') = 'avaliacao true'$$);
select pg_temp.nova('sg', 'p2', true, 'aberta'); select pg_temp.t('Segurança cria a dela: já nasce aberta', $$pg_temp.st('p2') = 'aberta true'$$);
select pg_temp.nova('en', 'p3', false, 'aberta'); select pg_temp.t('Engenharia cria comum: nasce aberta', $$pg_temp.st('p3') = 'aberta false'$$);
select pg_temp.nova('en', 'p4', false, 'aberta'); select pg_temp.nova('en', 'p5', false, 'aberta');
select pg_temp.nao('Engenharia não desmarca', $$update public.pendencias set seguranca = false where id = pg_temp.i('p2')$$, 'Só a Segurança');
select pg_temp.nao('Engenharia não exclui a de segurança', $$select public.pendencia_excluir(pg_temp.i('p2'))$$, 'Só a Segurança');
select pg_temp.nao('nem escrevendo direto', $$update public.pendencias set excluida_em = now() where id = pg_temp.i('p2')$$, 'não pode excluir|row-level');
select pg_temp.nao('Engenharia não fecha a de segurança', $$select public.pendencia_fechar_sem_correcao(pg_temp.i('p2'), 'x')$$, 'Segurança');
select pg_temp.nao('Engenharia não tira a marca pela função', $$select public.pendencia_tirar_seguranca(pg_temp.i('p2'), 'x')$$, 'Só a Segurança');
select pg_temp.da('Engenharia edita a de segurança', $$update public.pendencias set observacoes = 'x' where id = pg_temp.i('p2')$$);
select pg_temp.da('Engenharia marca como de segurança', $$update public.pendencias set seguranca = true, observacoes = 'y' where id = pg_temp.i('p3')$$);
select pg_temp.t('virou de segurança: volta para avaliação', $$pg_temp.st('p3') = 'avaliacao true'$$);
select pg_temp.t('e fica no histórico', $$exists (select 1 from public.pendencia_eventos where pendencia = pg_temp.i('p3') and de = 'aberta' and para = 'avaliacao')$$);
select pg_temp.da('Engenharia exclui a comum', $$select public.pendencia_excluir(pg_temp.i('p4'))$$);
select pg_temp.t('da lixeira, o histórico não aparece', $$not exists (select 1 from public.pendencia_eventos where pendencia = pg_temp.i('p4'))$$);
select pg_temp.nao('ninguém apaga de vez', $$delete from public.pendencias where id = pg_temp.i('p5')$$, '');
select pg_temp.eu('sg'); select pg_temp.nao('tirar a marca pede motivo', $$select public.pendencia_tirar_seguranca(pg_temp.i('p2'), ' ')$$, 'motivo');
select pg_temp.da('Segurança tira a marca', $$select public.pendencia_tirar_seguranca(pg_temp.i('p2'), 'não é risco')$$); select pg_temp.t('sem mudar a situação', $$pg_temp.st('p2') = 'aberta false'$$);
select pg_temp.nova('sg', 'p6', true, 'aberta'); select pg_temp.da('Segurança exclui a dela', $$select public.pendencia_excluir(pg_temp.i('p6'))$$);
select pg_temp.eu('en'); select pg_temp.da('reinspeção', $$select public.pendencia_reinspecionar(pg_temp.i('p5'), 'continua', 'x', null, pg_temp.i('r1'))$$);
select pg_temp.da('reinspeção mandada de novo', $$select public.pendencia_reinspecionar(pg_temp.i('p5'), 'continua', 'x', null, pg_temp.i('r1'))$$);
select pg_temp.t('conta uma vez', $$(select count(*) = 1 from public.pendencia_eventos where pendencia = pg_temp.i('p5') and acao = 'reinspecao')$$);

select pg_temp.t('e avisa', $$pg_temp.avisos('reinspecao') = 1$$);
select pg_temp.da('comentário', $$select public.pendencia_comentar(pg_temp.i('p5'), 'oi', pg_temp.i('r2'))$$), pg_temp.da('comentário mandado de novo', $$select public.pendencia_comentar(pg_temp.i('p5'), 'oi', pg_temp.i('r2'))$$), pg_temp.da('comentário sem código', $$select public.pendencia_comentar(pg_temp.i('p5'), 'oi')$$);
select pg_temp.t('comentário repetido conta uma vez', $$(select count(*) = 2 from public.pendencia_eventos where pendencia = pg_temp.i('p5') and acao = 'comentario')$$);

-- ---- modificação alterada ----
insert into public.personalizacoes (id, obra, pavimento, unidade, titulo, itens, status, versao) values
  (pg_temp.i('m1'), 'mod', '3º pavimento', '301', 'Fechar porta', '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "parede A"}, {"servico": "Elétrica", "oficio": "Eletricista", "instrucao": "tomada"}]', 'aprovada', 7),
  (pg_temp.i('m2'), 'mod', '3º pavimento', '302', 'Pedido novo', '[{"servico": "Reboco", "oficio": "Pedreiro"}]', 'solicitada', 1);
create function pg_temp.ver() returns text language sql security definer as $$ select versao || ' ' || (select count(*) from public.pers_ciencias c where c.personalizacao = p.id) from public.personalizacoes p where id = (select id from ids where k = 'm1') $$;
create function pg_temp.muda(c text) returns text language sql as $$ select format('update public.personalizacoes set %s where id = pg_temp.i(''m1'')', c) $$;
create function pg_temp.ciente(quem text, sv text) returns void language plpgsql as $$ begin perform pg_temp.eu(quem); perform pg_temp.da('ciência de ' || quem, format('select public.pers_ciente(pg_temp.i(''m1''), %L)', sv)); end $$;
select pg_temp.ciente('pedr', 'Reboco'), pg_temp.ciente('pedr', 'Reboco'), pg_temp.ciente('pedr2', 'Reboco'), pg_temp.ciente('ele', 'Elétrica');
select pg_temp.eu('en'); select pg_temp.t('uma ciência por pessoa; a versão começa em 1', $$pg_temp.ver() = '1 3'$$);
select pg_temp.da('muda o que não é instrução', pg_temp.muda($$solicitante = 'Z', titulo = 'Fechar a porta', itens = '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": " parede  A "}, {"servico": "Elétrica", "oficio": "Eletricista", "instrucao": "tomada"}]'$$));
select pg_temp.t('não derruba ciência', $$pg_temp.ver() = '1 3' and pg_temp.avisos('personalizacao') = 1$$);
select pg_temp.da('muda a instrução do reboco', pg_temp.muda($$itens = '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "parede B"}, {"servico": "Elétrica", "oficio": "Eletricista", "instrucao": "tomada"}]'$$));
select pg_temp.t('cai só a ciência do reboco e a equipe é avisada', $$pg_temp.ver() = '2 1' and pg_temp.avisos('personalizacao') = 2$$);
select pg_temp.t('as ciências que caíram ficam guardadas', $$(select jsonb_array_length(historico -> -1 -> 'ciencias') = 2 and historico -> -1 -> 'servicos' -> 0 ->> 'antes' = 'parede  A' from public.personalizacoes where id = pg_temp.i('m1'))$$);
select pg_temp.da('muda de apartamento', pg_temp.muda($$unidade = '302'$$)); select pg_temp.t('caem todas', $$pg_temp.ver() = '3 0'$$);
select pg_temp.ciente('pedr', 'Reboco'), pg_temp.ciente('ele', 'Elétrica'); select pg_temp.eu('en');
select pg_temp.da('foto acrescentada', pg_temp.muda($$arquivos = '[{"caminho": "f1", "tipo": "image/jpeg"}]'$$)); select pg_temp.t('foto não derruba', $$pg_temp.ver() = '3 2'$$);
select pg_temp.da('projeto acrescentado', pg_temp.muda($$arquivos = '[{"caminho": "f1", "tipo": "image/jpeg"}, {"caminho": "a", "tipo": "application/pdf"}]'$$)); select pg_temp.t('projeto acrescentado derruba todas e avisa', $$pg_temp.ver() = '4 0' and pg_temp.avisos('personalizacao') = 4 and (select (historico -> -1 -> 'servicos' -> 1 ->> 'projeto')::boolean from public.personalizacoes where id = pg_temp.i('m1'))$$);
select pg_temp.ciente('pedr', 'Reboco'); select pg_temp.eu('en'); select pg_temp.da('projeto trocado', pg_temp.muda($$arquivos = '[{"caminho": "b", "tipo": "application/pdf"}]'$$)); select pg_temp.t('projeto trocado derruba', $$pg_temp.ver() = '5 0'$$);
select pg_temp.ciente('pedr', 'Reboco'); select pg_temp.eu('en'); select pg_temp.da('projeto tirado', pg_temp.muda($$arquivos = '[]'$$)); select pg_temp.t('projeto tirado derruba', $$pg_temp.ver() = '6 0'$$);
select pg_temp.ciente('pedr', 'Reboco'); select pg_temp.eu('en');
select pg_temp.da('cancela', pg_temp.muda($$status = 'cancelada'$$)); select pg_temp.t('avisa quem leu', $$pg_temp.avisos('pers_cancelada') = 1 and pg_temp.ver() = '6 0'$$);
select pg_temp.da('reativa', pg_temp.muda($$status = 'aprovada', versao = 1, historico = '[]'$$)); select pg_temp.t('sem ciência antiga, e o histórico não se apaga', $$pg_temp.ver() = '6 0' and (select jsonb_array_length(historico) = 7 from public.personalizacoes where id = pg_temp.i('m1'))$$);
-- unificar: o que os dois já leram continua valendo
insert into public.personalizacoes (id, obra, pavimento, unidade, titulo, itens, status) select pg_temp.i(k), 'mod', '4º pavimento', '401', k, '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "x"}]', 'aprovada' from unnest('{m3,m4}'::text[]) k;
select pg_temp.eu('pedr'); select public.pers_ciente(pg_temp.i('m3'), 'Reboco'), public.pers_ciente(pg_temp.i('m4'), 'Reboco'); select pg_temp.eu('en');
select pg_temp.da('unifica', $$select public.pers_unificar(pg_temp.i('m3'), array[pg_temp.i('m4')], '{"titulo": "m3 e m4", "itens": [{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "x\nx"}]}')$$);
select pg_temp.t('a ciência dos dois continua', $$(select count(*) = 1 from public.pers_ciencias where personalizacao = pg_temp.i('m3'))$$);
select pg_temp.eu('adm'); select pg_temp.da('renomear o serviço', $$select public.pend_renomear(null, 'servico', 'Reboco', 'Reboco interno')$$);
select pg_temp.t('não derruba a ciência', $$(select count(*) = 1 from public.pers_ciencias where personalizacao = pg_temp.i('m3') and servico = 'Reboco interno')$$); select public.pend_renomear(null, 'servico', 'Reboco interno', 'Reboco');

-- ---- liberar a frente ----
select pg_temp.eu('en'); select pg_temp.da('pendência que trava', $$update public.pendencias set bloqueios = '[{"servico": "Pintura", "local": "apto 301"}, {"servico": "Reboco", "local": ""}]' where id = pg_temp.i('p5')$$);
select pg_temp.t('impedimentos', $$(select string_agg(tipo || coalesce(unidade, ''), ',' order by tipo, unidade) = 'aprovacao302,ciencia302,pendencia301' from public.frente_impedimentos('mod', 'Reboco', '3º pavimento'))$$);
select pg_temp.nao('pendência exige justificativa', $$select public.frente_liberar('mod', 'Reboco', '3º pavimento')$$, 'Falta a justificativa.*#5');
select pg_temp.da('libera com justificativa', $$select public.frente_liberar('mod', 'Reboco', '3º pavimento', 'só um canto')$$);
select pg_temp.t('e deixa de fora só o 302', $$(select justificativa = 'só um canto' and jsonb_array_length(fora) = 2 and fora -> 0 ->> 'unidade' = '302' from public.frentes where servico = 'Reboco')$$);
select pg_temp.da('modificação não trava o resto do andar', $$select public.frente_liberar('mod', 'Elétrica', '3º pavimento')$$);
select pg_temp.t('outra obra não aparece', $$not exists (select 1 from public.frente_impedimentos('ob2'))$$);

-- ---- almoxarifado ----
select pg_temp.eu('alm'); insert into public.alm_materiais (id, obra, nome, unidade) values (pg_temp.i('mat'), 'mod', 'Cimento', 'un');
create function pg_temp.am(k text, tp text, q numeric) returns text language sql as $$ select format('insert into public.alm_movs (id, obra, material, tipo, qtd, pessoa_nome) values (%s, ''mod'', pg_temp.i(''mat''), %L, %s, ''Zé'')', case when k = '' then 'gen_random_uuid()' else 'pg_temp.i(''' || k || ''')' end, tp, q) $$;
select pg_temp.da('recebe 10', pg_temp.am('e1', 'entrada', 10)); select pg_temp.da('entrega 8', pg_temp.am('s1', 'saida', 8)); select pg_temp.nao('não entrega o que não tem', pg_temp.am('', 'saida', 3), 'Saldo insuficiente');
do $$ begin execute pg_temp.am('s1', 'saida', 8); exception when others then insert into falhas (nome, detalhe) values ('mandar de novo não dá erro', sqlerrm); end $$;
select pg_temp.t('nem sai duas vezes', $$(select count(*) = 1 from public.alm_movs where tipo = 'saida')$$); select pg_temp.nao('mesmo registro com outra quantidade', pg_temp.am('s1', 'saida', 1), 'outra quantidade');
select pg_temp.nao('não devolve mais do que saiu', pg_temp.am('', 'devolucao', 9), 'Só saíram 8 un'); select pg_temp.da('devolve 3', pg_temp.am('d1', 'devolucao', 3));
select pg_temp.da('contagem: tinha 4', $$insert into public.alm_movs (obra, material, tipo, contado) values ('mod', pg_temp.i('mat'), 'ajuste', 4)$$); select pg_temp.t('ajusta pela diferença', $$(select qtd = -1 from public.alm_movs where tipo = 'ajuste')$$);
select pg_temp.eu('en'); select pg_temp.nao('desfazer recebimento já usado', $$delete from public.alm_movs where id = pg_temp.i('e1')$$, 'já saiu material'); select pg_temp.nao('desfazer entrega já devolvida', $$delete from public.alm_movs where id = pg_temp.i('s1')$$, 'já foi devolvida');
select pg_temp.nao('diminuir recebimento já usado', $$update public.alm_movs set qtd = 1 where id = pg_temp.i('e1')$$, 'Saldo insuficiente'); select pg_temp.da('corrige a observação', $$update public.alm_movs set obs = 'x' where id = pg_temp.i('e1')$$);
select pg_temp.da('desfaz a devolução', $$delete from public.alm_movs where tipo = 'ajuste'$$); select pg_temp.da('desfaz a devolução', $$delete from public.alm_movs where id = pg_temp.i('d1')$$); select pg_temp.da('e a entrega', $$delete from public.alm_movs where id = pg_temp.i('s1')$$);
select pg_temp.da('apagar o material leva os movimentos', $$delete from public.alm_materiais where id = pg_temp.i('mat')$$);

-- ---- cerâmicas (caixa de 4 peças; previsto no banheiro do 301: 10 peças = 3 caixas) ----
select pg_temp.eu('en'); insert into public.cer_produtos (id, obra, nome, pecas_cx) values (pg_temp.i('prod'), 'mod', 'Piso', 4);
insert into public.cer_pallets (id, obra, produto, caixas, serie, lote) values (pg_temp.i('pal'), 'mod', pg_temp.i('prod'), 10, 'A', 'L1'), (pg_temp.i('pal2'), 'mod', pg_temp.i('prod'), 10, 'B', 'L2');
insert into public.cer_estimativas (id, obra, produto, local, final, ambiente, partes) values (pg_temp.i('est'), 'mod', pg_temp.i('prod'), 'apto', '01', 'Banheiro', '[{"tipo": "area", "pecas": 10}]');
create function pg_temp.cm(k text, tp text, q int, amb text default 'Banheiro', mais text default '', pl text default 'pal') returns text language sql as $$ select format('insert into public.cer_movs (id, obra, pallet, tipo, pecas, pavimento, unidade, ambiente, funcionario_nome%s) values (%s, ''mod'', pg_temp.i(%L), %L, %s, ''3º pavimento'', ''301'', %L, ''Zé''%s)',
  case when mais <> '' then ', motivo' else '' end, case when k = '' then 'gen_random_uuid()' else 'pg_temp.i(''' || k || ''')' end, pl, tp, q, amb, case when mais <> '' then ', ''' || mais || '''' else '' end) $$;
select pg_temp.eu('alm'); select pg_temp.da('entrega o previsto', pg_temp.cm('c1', 'entrega', 12)); select pg_temp.t('sem aviso', $$(select excesso is null and situacao is null from public.cer_movs where id = pg_temp.i('c1'))$$);
select pg_temp.nao('duas caixas a mais: só a Engenharia', pg_temp.cm('', 'entrega', 8, mais => 'quebrou'), 'até 1 caixa'); select pg_temp.da('uma caixa a mais sai, com aviso', pg_temp.cm('c2', 'entrega', 4, mais => 'quebrou'));
select pg_temp.t('fica marcada', $$(select excesso = 4 and situacao = 'aviso' and motivo = 'quebrou' from public.cer_movs where id = pg_temp.i('c2'))$$); select pg_temp.nao('outra partida no andar', pg_temp.cm('', 'entrega', 4, 'Sala', '', 'pal2'), 'outra partida');
select pg_temp.nao('não devolve de onde não saiu', pg_temp.cm('', 'devolucao', 4, 'Sala'), 'Só saíram 0 caixa'); select pg_temp.da('devolve uma caixa', pg_temp.cm('c3', 'devolucao', 4)); select pg_temp.nao('não devolve além do que saiu', pg_temp.cm('', 'devolucao', 16), 'Só saíram 3 caixa');
select pg_temp.nao('almoxarife não exclui pallet', $$delete from public.cer_pallets where id = pg_temp.i('pal2')$$, ''); select pg_temp.nao('caixas abaixo do que saiu', $$update public.cer_pallets set caixas = 2 where id = pg_temp.i('pal')$$, 'Já saíram 3 caixa'); select pg_temp.da('acerta as caixas', $$update public.cer_pallets set caixas = 5 where id = pg_temp.i('pal')$$);
select pg_temp.eu('en'); select pg_temp.da('Engenharia libera acima', pg_temp.cm('c4', 'entrega', 8, mais => 'troca')); select pg_temp.t('liberada', $$(select situacao = 'liberada' and excesso = 8 from public.cer_movs where id = pg_temp.i('c4'))$$);
select pg_temp.nao('desfazer devolução que já saiu de novo', $$delete from public.cer_movs where id = pg_temp.i('c3')$$, 'já saíram de novo'); select pg_temp.nao('pallet com movimento não some', $$delete from public.cer_pallets where id = pg_temp.i('pal')$$, 'já tem movimentos');
select pg_temp.nao('peças por caixa', $$update public.cer_produtos set pecas_cx = 2 where id = pg_temp.i('prod')$$, 'saldo negativo'); select pg_temp.da('Engenharia confere', $$update public.cer_movs set situacao = 'conferida' where id = pg_temp.i('c2')$$); select pg_temp.da('pallet sem movimento sai', $$delete from public.cer_pallets where id = pg_temp.i('pal2')$$);
select pg_temp.t('contas internas não respondem', $$not has_function_privilege('anon', 'public.cer_saldo(uuid)', 'execute') and not has_function_privilege('authenticated', 'public.alm_saldo(uuid)', 'execute')$$);

-- ---- quem sai ----
select pg_temp.eu(''); insert into public.push_inscricoes (endpoint, email, p256dh, auth) values ('z', 'pedr@t.com', 'x', 'x');
select pg_temp.eu('adm'); select public.admin_definir_perfil('pedr@t.com', 'nenhum');
select pg_temp.t('bloqueado aparece com obras e ofícios', $$(select perfil is null and bloqueado_em is not null and obras = '{mod}' and oficios = '{Pedreiro}' from public.admin_usuarios() where email = 'pedr@t.com')$$);
select pg_temp.eu(''); select pg_temp.t('sem avisos no aparelho', $$not exists (select 1 from public.push_inscricoes where email = 'pedr@t.com')$$);
select pg_temp.eu('adm'); select pg_temp.da('volta como era', $$select public.admin_definir_perfil('pedr@t.com', 'campo')$$); select pg_temp.t('com obras e ofícios', $$(select obras = '{mod}' and disciplinas = '{Pedreiro}' from public.membros where email = 'pedr@t.com')$$);
-- apaga e desfaz: o que ficou aqui serve para provar a restauração da cópia (banco.sh)
select pg_temp.eu('');
do $$ begin delete from public.obras where id = 'mod'; if exists (select 1 from public.cer_movs) then raise exception 'sobrou movimento'; end if; raise exception 'DESFAZ';
exception when others then if sqlerrm <> 'DESFAZ' then insert into falhas (nome, detalhe) values ('apagar a obra de vez leva tudo', sqlerrm); end if; end $$;
select nome || ': ' || detalhe from falhas order by n;

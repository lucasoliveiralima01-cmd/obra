-- Regras dos passos 40 e 41, cada pessoa com o próprio login (dados inventados). Quem roda é o banco.sh. Só aparece o que falhou.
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
select pg_temp.da('reativa', pg_temp.muda($$status = 'aprovada', versao = 1, historico = '[]'$$)); select pg_temp.t('sem ciência antiga, e o histórico não se apaga', $$pg_temp.ver() = '6 0' and (select jsonb_array_length(historico) = 8 and historico -> 0 ->> 'acao' = 'aprovada' from public.personalizacoes where id = pg_temp.i('m1'))$$);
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
-- =================================================================== passo 41
select pg_temp.eu(''); insert into ids (k) select unnest('{q1,q2,q3,q4,q5,f1,f2,n1,n2,n3,pal3,z1,z2,z3,z4,z5,z6,z7,ped1,ped2,ped3,dv,di1,di2,di3,d2,d3,li1,li2,prod2,eu2,est2}'::text[]); update public.push_config set funcao_url = 'http://x/', segredo = 's' where id = 1;
insert into auth.users (email) values ('mest@t.com'), ('sai@t.com'), ('fica@t.com');
-- ---- cargo Produção ----
select pg_temp.eu('adm'); select pg_temp.da('põe o mestre em Produção', $$select public.admin_definir_perfil('mest@t.com', 'producao', '{Pedreiro}', '{mod}', 'Mestre')$$);
select pg_temp.t('sem ofício, com título', $$(select perfil = 'producao' and titulo = 'Mestre' and oficios = '{}' and papel = 'leitor' from public.admin_usuarios() where email = 'mest@t.com')$$);
select pg_temp.da('muda só as obras', $$select public.admin_definir_perfil('mest@t.com', 'producao', null, '{mod}')$$); select pg_temp.t('o título fica', $$(select titulo = 'Mestre' from public.membros where email = 'mest@t.com')$$);
select pg_temp.nova('mest', 'q1', false, 'aberta'); select pg_temp.t('Produção registra comum: já nasce aberta', $$pg_temp.st('q1') = 'aberta false'$$);
select pg_temp.nova('mest', 'q2', true, 'aberta'); select pg_temp.t('de segurança: vai para avaliação', $$pg_temp.st('q2') = 'avaliacao true'$$);
select pg_temp.nova('pedr2', 'q3', false, 'avaliacao'); select pg_temp.nova('pedr2', 'q4', false, 'avaliacao'); select pg_temp.eu('mest');
select pg_temp.t('vê todas da obra', $$(select count(*) from public.pendencias where obra = 'mod' and id in (pg_temp.i('q2'), pg_temp.i('q3'), pg_temp.i('p5'))) = 3$$);
select pg_temp.da('aprova sugestão', $$select public.pendencia_mudar(pg_temp.i('q3'), 'aberta')$$); select pg_temp.da('não aprova outra', $$select public.pendencia_mudar(pg_temp.i('q4'), 'recusada', 'já registrada')$$);
select pg_temp.nao('não avalia a de segurança', $$select public.pendencia_mudar(pg_temp.i('q2'), 'aberta')$$, 'Segurança do Trabalho');
select pg_temp.da('edita comum', $$update public.pendencias set prazo = current_date where id = pg_temp.i('q3')$$);
select pg_temp.da('foto do depois', $$insert into public.pendencia_fotos (id, pendencia, tipo, caminho) values (pg_temp.i('f1'), pg_temp.i('q3'), 'depois', 'x')$$); select pg_temp.da('marca corrigida', $$select public.pendencia_mudar(pg_temp.i('q3'), 'corrigida')$$);
select pg_temp.nao('Produção não fecha', $$select public.pendencia_mudar(pg_temp.i('q3'), 'fechada')$$, 'Só a Engenharia fecha'); select pg_temp.nao('nem reprova', $$select public.pendencia_mudar(pg_temp.i('q3'), 'aberta', 'x')$$, 'não pode reprovar');
select pg_temp.nao('nem fecha sem correção', $$select public.pendencia_fechar_sem_correcao(pg_temp.i('q3'), 'x')$$, 'Engenharia'); select pg_temp.nao('nem pela reinspeção', $$select public.pendencia_reinspecionar(pg_temp.i('q3'), 'resolvida')$$, 'Engenharia');
select pg_temp.nao('nem escrevendo direto', $$update public.pendencias set status = 'fechada' where id = pg_temp.i('q3')$$, 'botões'); select pg_temp.nao('nem exclui', $$select public.pendencia_excluir(pg_temp.i('q1'))$$, 'Engenharia|excluir');
select pg_temp.da('marca como de segurança', $$update public.pendencias set seguranca = true where id = pg_temp.i('q1')$$); select pg_temp.t('e aí quem avalia é a Segurança', $$pg_temp.st('q1') = 'avaliacao true'$$); select pg_temp.nao('não edita mais', $$update public.pendencias set prazo = current_date where id = pg_temp.i('q1')$$, '');
select pg_temp.nao('Produção não mexe em estoque', $$insert into public.alm_materiais (obra, nome) values ('mod', 'x')$$, 'row-level'); select pg_temp.nao('nem em mapa', $$insert into public.registros (painel, colecao, id, dados) values ('risco:mod', 'c', 'q', '{}')$$, 'row-level');
select pg_temp.t('mas vê os mapas e o estoque', $$public.painel_ok('risco:mod', false) and public.painel_ok('fachada:mod', false) and public.alm_ve('mod') and public.cer_ve('mod') and not public.fvq_ve('mod') and not public.obra_ok('ob2')$$);
select pg_temp.eu(''); insert into public.pendencia_fotos (id, pendencia, tipo, caminho, criado_por) values (pg_temp.i('f2'), pg_temp.i('q3'), 'antes', 'y', 'pedr2@t.com'); select pg_temp.eu('mest');
select pg_temp.nao('não apaga foto dos outros', $$delete from public.pendencia_fotos where id = pg_temp.i('f2')$$, ''); select pg_temp.da('apaga a própria', $$delete from public.pendencia_fotos where id = pg_temp.i('f1')$$);
select pg_temp.nao('nem administra', $$select public.admin_definir_perfil('mest@t.com', 'admin')$$, 'administradores');

-- ---- modificações por apartamento ----
select pg_temp.eu(''); update public.pend_config set pavimentos = pavimentos || '[{"nome": "5º pavimento", "unidades": ["502", "503"]}]' where obra = 'mod';
select pg_temp.eu('en'); insert into public.personalizacoes (id, obra, pavimento, unidade, titulo, descricao, solicitante, itens, status) values
  (pg_temp.i('n1'), 'mod', '5º pavimento', '503', 'Porta', 'Fechar', 'Comprador Fulano', '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "Fechar com bloco", "frase": "Fechar a porta"}, {"servico": "Elétrica", "oficio": "Eletricista"}]', 'aprovada'),
  (pg_temp.i('n2'), 'mod', '5º pavimento', '503', 'TV', null, null, '[{"servico": "Pintura", "oficio": "Pintor", "instrucao": "Azul"}]', 'solicitada');
create function pg_temp.ap(c text) returns boolean language plpgsql as $$ declare r boolean; begin execute 'select ' || c || ' from public.modificados(''mod'') m where unidade = ''503''' into r; return r; end $$;
select pg_temp.t('uma linha por apartamento, com os três serviços', $$pg_temp.ap('situacao = ''valendo'' and versao = 1 and jsonb_array_length(servicos) = 3')$$);
select pg_temp.eu(''); select pg_temp.t('aprovar já registra o aviso de cada serviço', $$(select count(*) = 2 and bool_and(em <= now()) from public.pers_avisos where personalizacao = pg_temp.i('n1'))$$);
select pg_temp.eu('alm'); select pg_temp.t('qualquer pessoa da obra vê, sem o comprador', $$pg_temp.ap('servicos::text not like ''%Fulano%'' and servicos -> 0 ->> ''frase'' = ''Fechar a porta''')$$);
select pg_temp.eu('mest'); select pg_temp.da('mestre pendura a placa', $$select public.pers_placa('mod', '503', 1)$$); select pg_temp.nao('versão que não existe', $$select public.pers_placa('mod', '503', 9)$$, 'versão'); select pg_temp.eu('pedr2'); select pg_temp.nao('Campo não', $$select public.pers_placa('mod', '503', 1)$$, 'Engenharia');
select pg_temp.eu('en'); select pg_temp.da('salvar pela clássica, sem a frase', $$update public.personalizacoes set itens = '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "Fechar  com bloco"}, {"servico": "Elétrica", "oficio": "Eletricista"}]' where id = pg_temp.i('n1')$$);
select pg_temp.t('não perde a frase nem sobe a versão', $$pg_temp.ap('servicos -> 0 ->> ''frase'' = ''Fechar a porta'' and versao = 1')$$);
select pg_temp.da('mestre avisado', $$select public.pers_ciente(pg_temp.i('n1'), 'Reboco', 'Avisada pessoalmente')$$); select pg_temp.da('muda a instrução pela clássica', $$update public.personalizacoes set itens = '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "Deixar aberta"}, {"servico": "Elétrica", "oficio": "Eletricista"}]' where id = pg_temp.i('n1')$$);
select pg_temp.t('a frase velha cai, a versão sobe e o serviço pede novo aviso', $$pg_temp.ap('servicos -> 0 ->> ''frase'' is null and versao = 2 and (servicos -> 0 ->> ''mudou'')::boolean and (placa ->> ''versao'')::int = 1')$$);
select pg_temp.eu(''); delete from net.enviados; select pg_temp.eu('en'); select pg_temp.da('avisa só a elétrica', $$select public.pers_avisar(pg_temp.i('n1'), '{Elétrica}')$$); select pg_temp.eu('');
select pg_temp.t('um aviso, com um serviço', $$(select count(*) = 1 and bool_and(jsonb_array_length(body -> 'p' -> 'itens') = 1 and body -> 'p' ->> 'historico' is null) from net.enviados where body ->> 'tipo' = 'personalizacao')$$); delete from net.enviados;
select pg_temp.eu('mest'); select pg_temp.nao('mestre não confere', $$select public.pers_conferir(pg_temp.i('n1'), 'Reboco')$$, 'Só a Engenharia');
select pg_temp.eu('en'); select public.pers_conferir(pg_temp.i('n1'), 'Reboco'); select pg_temp.t('um serviço pronto não fecha o registro', $$(select status = 'aprovada' from public.personalizacoes where id = pg_temp.i('n1')) and pg_temp.ap('servicos -> 0 ->> ''situacao'' = ''pronta'' and servicos -> 1 ->> ''situacao'' = ''valendo''')$$);
select public.pers_conferir(pg_temp.i('n1'), 'Elétrica'); select pg_temp.t('com todos, vira conferida também na clássica', $$(select status = 'conferida' from public.personalizacoes where id = pg_temp.i('n1'))$$);
select public.pers_conferir(pg_temp.i('n1'), 'Elétrica', false); select pg_temp.t('desmarcar um devolve só ele', $$(select status = 'aprovada' from public.personalizacoes where id = pg_temp.i('n1')) and pg_temp.ap('servicos -> 0 ->> ''situacao'' = ''pronta'' and servicos -> 1 ->> ''situacao'' = ''valendo''')$$);
select pg_temp.eu(''); select pg_temp.t('sem avisar as equipes outra vez', $$pg_temp.avisos('personalizacao') = 0$$); select pg_temp.eu('en');
update public.personalizacoes set status = 'conferida' where id = pg_temp.i('n1'); update public.personalizacoes set status = 'aprovada' where id = pg_temp.i('n1');
select pg_temp.t('reaberta pela clássica: a conferência cai, sem apagar', $$pg_temp.ap('servicos -> 0 ->> ''situacao'' = ''valendo''') and (select count(*) = 2 and bool_and(caiu_em is not null) from public.pers_conferencias where personalizacao = pg_temp.i('n1'))$$);
select pg_temp.da('cancelada', $$update public.personalizacoes set status = 'cancelada' where id = pg_temp.i('n1')$$); update public.personalizacoes set status = 'cancelada' where id = pg_temp.i('n2'); select pg_temp.t('voltou ao original, mas a placa ainda está lá', $$pg_temp.ap('situacao = ''original'' and versao = 3 and placa is not null')$$);
select public.pers_placa('mod', '503', null); select pg_temp.t('retirada, some da lista', $$not exists (select 1 from public.modificados('mod') where unidade = '503')$$); update public.personalizacoes set status = 'aprovada' where id = pg_temp.i('n1');
-- registro antigo, aprovado sem dizer o serviço
select pg_temp.eu('en'); select pg_temp.da('modificação sem serviço', $$insert into public.personalizacoes (obra, pavimento, unidade, titulo, itens, status) values ('mod', '9º pavimento', '909', 'Abrir a cozinha', '[]', 'aprovada')$$);
select pg_temp.t('aparece como modificado', $$(select situacao = 'valendo' and versao = 1 and servicos -> 0 ->> 'servico' is null and servicos -> 0 ->> 'texto' = 'Abrir a cozinha' from public.modificados('mod') where unidade = '909')$$);
select pg_temp.eu('mest'); select pg_temp.da('e aceita a placa colada', $$select public.pers_placa('mod', '909', 1)$$); select pg_temp.eu('en');
select pg_temp.da('ganhou serviço', $$update public.personalizacoes set itens = '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "Fechar"}]' where obra = 'mod' and unidade = '909'$$);
select pg_temp.t('a placa colada venceu', $$(select versao = 2 and (placa ->> 'versao')::int = 1 from public.modificados('mod') where unidade = '909')$$);
select pg_temp.eu('ele'); select pg_temp.t('outra obra não aparece', $$not exists (select 1 from public.modificados('ob2'))$$);

-- ---- aviso ao empreiteiro ----
select pg_temp.eu('en'); select public.frente_liberar('mod', 'Reboco', '5º pavimento', 'segue'); select pg_temp.t('liberados e bloqueados', $$(select a -> 'liberados' = '["502"]' and jsonb_array_length(a -> 'bloqueados') = 1 and a -> 'bloqueados' -> 0 ->> 'unidade' = '503' and a -> 'bloqueados' -> 0 ->> 'texto' = 'Deixar aberta' and a ->> 'oficio' = 'Pedreiro' from public.frente_aviso('mod', 'Reboco', '5º pavimento') a)$$);
select pg_temp.da('avisa o empreiteiro', $$select public.frente_avisar('mod', 'Reboco', '5º pavimento')$$); select pg_temp.t('fica guardado', $$(select jsonb_array_length(avisos) = 1 from public.frentes where obra = 'mod' and servico = 'Reboco' and pavimento = '5º pavimento')$$);
select pg_temp.nao('sem liberar não avisa', $$select public.frente_avisar('mod', 'Reboco', '6º pavimento')$$, 'Libere'); select pg_temp.eu('pedr2'); select pg_temp.nao('Campo não avisa', $$select public.frente_avisar('mod', 'Reboco', '5º pavimento')$$, 'Só a Engenharia');

-- ---- cerâmica: pedido, medida por apartamento, estimativa que aprende (previsto 10 peças, caixa de 4) ----
select pg_temp.eu('en'); insert into public.cer_pallets (id, obra, produto, caixas, serie, lote) values (pg_temp.i('pal3'), 'mod', pg_temp.i('prod'), 500, 'C', 'L1');
create function pg_temp.ce(k text, tp text, q int, un text, mot text default null) returns text language sql as $$ select format('insert into public.cer_movs (id, obra, pallet, tipo, pecas, pavimento, unidade, ambiente, funcionario_nome, motivo) values (pg_temp.i(%L), ''mod'', pg_temp.i(''pal3''), %L, %s, ''9º pavimento'', %L, ''Banheiro'', ''Zé'', %L)', k, tp, q, un, mot) $$;
create function pg_temp.pedir(k text, q int, un text) returns text language sql as $$ select format('insert into public.cer_pedidos (id, obra, pallet, pavimento, unidade, ambiente, pecas, motivo, situacao) values (pg_temp.i(%L), ''mod'', pg_temp.i(''pal3''), ''9º pavimento'', %L, ''Banheiro'', %s, ''Muito recorte'', ''autorizado'')', k, un, q) $$;
select pg_temp.eu('alm'); select pg_temp.da('sai o previsto e mais 1', pg_temp.ce('z1', 'entrega', 16, '901', 'Muito recorte')); select pg_temp.nao('mais 2 caixas esperam', pg_temp.ce('z2', 'entrega', 8, '901', 'Muito recorte'), 'Engenharia precisa liberar');
select pg_temp.da('vira pedido', pg_temp.pedir('ped1', 8, '901')); select pg_temp.t('ninguém nasce autorizado', $$(select situacao = 'aberto' and por = 'alm@t.com' and produto = pg_temp.i('prod') from public.cer_pedidos where id = pg_temp.i('ped1'))$$); do $$ begin execute pg_temp.pedir('ped1', 8, '901'); exception when others then insert into falhas (nome, detalhe) values ('pedir de novo não dá erro', sqlerrm); end $$;
select pg_temp.nao('ainda não sai', pg_temp.ce('z2', 'entrega', 8, '901', 'Muito recorte'), 'Engenharia precisa liberar'); select pg_temp.nao('almoxarife não responde', $$update public.cer_pedidos set situacao = 'autorizado' where id = pg_temp.i('ped1')$$, '');
select pg_temp.eu('mest'); select pg_temp.nao('nem o mestre', $$update public.cer_pedidos set situacao = 'autorizado' where id = pg_temp.i('ped1')$$, '');
select pg_temp.eu('en'); select pg_temp.da('a Engenharia autoriza', $$update public.cer_pedidos set situacao = 'autorizado', resposta = 'ok', pecas = 999 where id = pg_temp.i('ped1')$$); select pg_temp.t('só a resposta muda', $$(select pecas = 8 and respondido_por = 'en@t.com' from public.cer_pedidos where id = pg_temp.i('ped1'))$$);
select pg_temp.eu('alm'); select pg_temp.nao('nem uma caixa além do autorizado', pg_temp.ce('z2', 'entrega', 12, '901'), 'Engenharia precisa liberar'); select pg_temp.da('sai o autorizado', pg_temp.ce('z2', 'entrega', 8, '901')); select pg_temp.t('e o pedido vira entregue', $$(select situacao = 'entregue' from public.cer_pedidos where id = pg_temp.i('ped1')) and (select pedido = pg_temp.i('ped1') and situacao = 'liberada' from public.cer_movs where id = pg_temp.i('z2'))$$);
select pg_temp.da('desfaz a saída', $$delete from public.cer_movs where id = pg_temp.i('z2')$$); select pg_temp.t('o pedido volta a valer', $$(select situacao = 'autorizado' from public.cer_pedidos where id = pg_temp.i('ped1'))$$);
select pg_temp.da('pede outro', pg_temp.pedir('ped2', 4, '901')); select pg_temp.da('e desiste', $$delete from public.cer_pedidos where id = pg_temp.i('ped2')$$); select pg_temp.eu('cons'); select pg_temp.nao('consulta não pede', pg_temp.pedir('ped3', 4, '901'), 'row-level');
select pg_temp.eu(''); select pg_temp.t('avisos: pedido, resposta e saída acima', $$pg_temp.avisos('cer_pedido') = 3 and pg_temp.avisos('cer_excesso') = 1$$);
select pg_temp.eu('en'); insert into public.cer_estimativas (id, obra, produto, local, final, ambiente, partes) values (pg_temp.i('est2'), 'mod', pg_temp.i('prod'), 'unidade', '1001', 'Banheiro', '[]');
select pg_temp.eu('alm'); select pg_temp.nao('nada a entregar neste apartamento', pg_temp.ce('z3', 'entrega', 8, '1001', 'x'), 'Podem sair até 1 caixa'); select pg_temp.eu('en'); update public.cer_estimativas set partes = '[{"tipo": "area", "pecas": 30}]' where id = pg_temp.i('est2'); select pg_temp.eu('alm'); select pg_temp.da('a medida do apartamento vale no lugar da do final', pg_temp.ce('z3', 'entrega', 32, '1001')); select pg_temp.t('dentro do previsto', $$(select excesso is null from public.cer_movs where id = pg_temp.i('z3'))$$);
select pg_temp.eu('en'); insert into public.cer_movs (obra, pallet, tipo, pecas, pavimento, unidade, ambiente, funcionario_nome, motivo) select 'mod', pg_temp.i('pal3'), 'entrega', q, '9º pavimento', u, 'Banheiro', 'Zé', m from (values ('1101', 11, null), ('1201', 11, null), ('1301', 40, 'Refazer serviço'), ('1501', 20, null), ('1401', 13, null)) v(u, q, m);
select pg_temp.eu('alm'); insert into public.cer_prontos (obra, unidade, ambiente) select 'mod', u, 'Banheiro' from unnest('{1101,1201,1301,1001}'::text[]) u; select pg_temp.t('dois prontos que valem: não mexe', $$(select perda = 0 from public.cer_estimativas where id = pg_temp.i('est'))$$);
insert into public.cer_prontos (obra, unidade, ambiente) values ('mod', '1401', 'Banheiro'); select pg_temp.t('o terceiro corrige: 10 viram 11, dentro de 15%', $$(select perda = 10 and aprendido ->> 'de' = '0' and aprendido ->> 'usado' = '11' from public.cer_estimativas where id = pg_temp.i('est'))$$);
insert into public.cer_prontos (obra, unidade, ambiente) values ('mod', '1501', 'Banheiro'); select pg_temp.t('não passa do limite', $$(select perda = 10 from public.cer_estimativas where id = pg_temp.i('est'))$$);
select pg_temp.eu('en'); select pg_temp.t('e pergunta à Engenharia', $$(select count(*) = 1 and bool_and(usado = 12 and previsto = 11 and perda_sugerida = 20) from public.cer_aprender('mod'))$$); select pg_temp.eu('alm'); select pg_temp.t('só a ela', $$not exists (select 1 from public.cer_aprender('mod'))$$);

-- ---- serviço do dia e lista da reunião ----
select pg_temp.eu('en'); create temp table hj as select (now() at time zone 'America/Sao_Paulo')::date d; grant select on hj to public;
select pg_temp.da('PCP da semana', $q$select public.plan_importar_pcp('mod', jsonb_build_object('referencia', (select d from hj)), jsonb_build_array(jsonb_build_object('ordem', 1, 'frente', 'Pedreiro 1', 'item', 1, 'texto', 'REBOCO 9º E 10º PAVIMENTO', 'dias', '[0,1,2,3,4,5,6]'::jsonb), jsonb_build_object('ordem', 2, 'frente', 'Pedreiro 2', 'item', 1, 'texto', 'REBOCO 9º E 10º PAVIMENTO', 'dias', '[0,1,2,3,4,5,6]'::jsonb), jsonb_build_object('ordem', 3, 'frente', 'Pedreiro 2', 'item', 2, 'texto', 'outro dia', 'dias', '[]'::jsonb)))$q$);
select pg_temp.t('faltam os 2 de hoje', $$(select hoje = 2 and faltam = 2 and pavimentos = '{10º pavimento,9º pavimento}' from public.plan_dia_faltam('mod'))$$);
create function pg_temp.dia(k text, eq text, est text, mot text default null, mais text default '') returns text language sql as $$ select format('insert into public.plan_dia (id, obra, semana, chave, equipe, texto, dia, estado, motivo) select pg_temp.i(%L), ''mod'', d, public.plan_chave(%L, ''Reboco  9º e 10º pavimento (+3 dias)''), %L, ''REBOCO 9º E 10º PAVIMENTO'', d, %L, %L from hj on conflict (obra, semana, chave, dia) do update set estado = excluded.estado, motivo = excluded.motivo%s', k, eq, eq, est, mot, mais) $$;
select pg_temp.eu('pedr2'); select pg_temp.nao('Campo não marca', pg_temp.dia('di1', 'Pedreiro 1', 'terminou'), 'row-level'); select pg_temp.eu('mest'); select pg_temp.da('mestre: parou', pg_temp.dia('di1', 'Pedreiro 1', 'parou', '2.2')); select pg_temp.da('mestre: terminou', pg_temp.dia('di2', 'Pedreiro 1', 'terminou', '2.2'));
select pg_temp.t('uma linha só, a marca de antes guardada, esperando a Engenharia', $$(select count(*) = 1 and bool_and(estado = 'terminou' and motivo is null and not confirmado and historico -> 0 ->> 'motivo' = '2.2' and semana = date_trunc('week', dia)::date) from public.plan_dia)$$);
do $$ begin update public.plan_dia set estado = 'andou', em = date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' + interval '1 second'; end $$; select pg_temp.t('marca sem sinal fica com a hora em que foi tocada', $$(select em <= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' + interval '1 second' from public.plan_dia)$$);
do $$ begin update public.plan_dia set estado = 'parou', em = now() + interval '9 days'; end $$; select pg_temp.t('nunca no futuro', $$(select em <= now() from public.plan_dia)$$); do $$ begin update public.plan_dia set estado = 'andou', em = now() - interval '9 days'; end $$; select pg_temp.t('nem antes do dia', $$(select em >= dia::timestamp at time zone 'America/Sao_Paulo' from public.plan_dia)$$);
do $$ begin update public.plan_dia set estado = 'terminou'; end $$;
reset role; select pg_temp.t('perda aprendida em número inteiro', $$(select public.cer_perda_para(140, 185) = 32)$$); select pg_temp.eu('mest');
do $$ begin update public.plan_dia set confirmado = true; end $$; select pg_temp.t('o mestre não confirma a si mesmo', $$(select not confirmado from public.plan_dia)$$); select pg_temp.t('falta 1', $$(select faltam = 1 from public.plan_dia_faltam('mod'))$$);
select pg_temp.eu('en'); select pg_temp.da('a Engenharia confirma', $$update public.plan_dia set confirmado = true$$); select pg_temp.t('com nome', $$(select confirmado and confirmado_por = 'en@t.com' and por = 'mest@t.com' from public.plan_dia)$$);
select pg_temp.eu('mest'); select pg_temp.nao('depois disso o mestre não troca', pg_temp.dia('di1', 'Pedreiro 1', 'andou'), 'já marcou'); do $$ begin execute pg_temp.dia('di1', 'Pedreiro 1', 'terminou'); exception when others then insert into falhas (nome, detalhe) values ('a mesma marca atrasada não dá erro', sqlerrm); end $$; select pg_temp.nao('nem desfaz', $$delete from public.plan_dia$$, '');
select pg_temp.eu('en'); select pg_temp.da('Engenharia marca terminou: já vale', pg_temp.dia('di3', 'Pedreiro 2', 'terminou')); select pg_temp.t('confirmado', $$(select bool_and(confirmado) from public.plan_dia)$$); select pg_temp.da('volta para andou', pg_temp.dia('di3', 'Pedreiro 2', 'andou')); select pg_temp.t('derruba a confirmação', $$(select not confirmado and confirmado_por is null from public.plan_dia where equipe = 'Pedreiro 2')$$);
select pg_temp.da('lista da reunião', $$insert into public.plan_lista (id, obra, semana, texto, ref, origem) select pg_temp.i('li1'), 'mod', d, 'x', 'r1', 'sobrou' from hj$$); select pg_temp.nao('a mesma referência não entra duas vezes', $$insert into public.plan_lista (id, obra, semana, texto, ref) select pg_temp.i('li2'), 'mod', d, 'x', 'r1' from hj$$, 'duplicate'); select pg_temp.eu('mest'); select pg_temp.nao('mestre não monta a lista', $$insert into public.plan_lista (id, obra, semana, texto) select pg_temp.i('li2'), 'mod', d, 'x' from hj$$, 'row-level');
select pg_temp.eu(''); delete from net.enviados; select public.push_servicos(); select pg_temp.t('aviso das 13h15', $$pg_temp.avisos('servicos_dia') = 1 and (select schedule = '15 16 * * 1-5' from cron.job where jobname = 'servicos-do-dia')$$);

insert into public.push_inscricoes (endpoint, email, p256dh, auth) values ('ap1', 'mest@t.com', 'x', 'x'), ('ap2', 'en@t.com', 'x', 'x'); set role anon;
select pg_temp.t('lembrar às 14h, sem login, só antes das 14h', $$public.push_lembrar('ap1', 'mod') = ((now() at time zone 'America/Sao_Paulo')::time < '14:00')$$); select pg_temp.t('aparelho que não existe', $$not public.push_lembrar('nada', 'mod')$$); select pg_temp.t('obra que não existe', $$not public.push_lembrar('ap1', 'nada')$$);
select pg_temp.eu(''); select pg_temp.t('guarda só no aparelho que pediu', $$(select count(*) from public.push_inscricoes where lembrar_dia is not null) = (((now() at time zone 'America/Sao_Paulo')::time < '14:00')::int)$$);
delete from net.enviados; select public.push_servicos(true); select pg_temp.t('aviso das 14h', $$pg_temp.avisos('servicos_lembrar') = 1 and (select schedule = '0 17 * * 1-5' from cron.job where jobname = 'servicos-lembrar')$$); delete from public.push_inscricoes where endpoint in ('ap1', 'ap2');

-- ---- Início ----
create function pg_temp.ini(quem text, c text) returns boolean language plpgsql as $$ declare r boolean; begin perform pg_temp.eu(quem); execute 'select ' || c || ' from (select public.inicio(''mod'') j) t' into r; return r; end $$;
select pg_temp.t('Engenharia', $$pg_temp.ini('en', '(j -> ''contagens'' ->> ''pendencias'')::int > 0 and j -> ''predio'' -> 0 ->> ''pavimento'' = ''5º pavimento'' and j ? ''confirmar'' and j ? ''reinspecionar'' and jsonb_array_length(j -> ''avisar'') > 0')$$);
select pg_temp.t('Produção não confirma nem fecha', $$pg_temp.ini('mest', 'not j ? ''confirmar'' and not j ? ''reinspecionar'' and j ? ''vencidas'' and j -> ''contagens'' ? ''servicos_faltam''')$$); select pg_temp.t('Campo vê o seu', $$pg_temp.ini('pedr2', 'j ? ''minhas'' and not j ? ''vencidas'' and not j -> ''contagens'' ? ''pedidos''')$$);
select pg_temp.t('Almoxarifado não vê pendência', $$pg_temp.ini('alm', 'j ? ''pedidos'' and not j -> ''contagens'' ? ''pendencias''')$$); select pg_temp.t('a Engenharia conta igual à tela', $$pg_temp.ini('en', '(j -> ''contagens'' ->> ''pendencias'')::int = (select count(*) from public.pendencias where obra = ''mod'' and status not in (''fechada'', ''avaliacao''))')$$);
select pg_temp.nao('outra obra não', $$select public.inicio('ob2')$$, 'não tem acesso'); select pg_temp.eu('en'); select pg_temp.t('obras: só as da pessoa', $$(select count(*) = 1 and bool_and(obra = 'mod') from public.inicio_obras())$$);

-- ---- concretagem encerrada ----
create function pg_temp.reg(p text, c text, i text, d text) returns text language sql as $$ select format('insert into public.registros (painel, colecao, id, dados) values (%L, %L, %L, %L) on conflict (painel, colecao, id) do update set dados = excluded.dados', p, c, i, d) $$;
select pg_temp.eu('en'); select pg_temp.da('aberta: grava', pg_temp.reg('concretagem:mod', 'concretagens', 'k1', '{"a": 1}')); select pg_temp.da('encerra', pg_temp.reg('concretagem:mod', 'config', 'encerramento', '{"em": "2026-01-02"}'));
select pg_temp.nao('encerrada: não muda', pg_temp.reg('concretagem:mod', 'concretagens', 'k1', '{"a": 2}'), 'encerrada'); select pg_temp.nao('nem cria', pg_temp.reg('concretagem:mod', 'fundos', 'k2', '{}'), 'encerrada');
select pg_temp.nao('nem apaga', $$delete from public.registros where painel = 'concretagem:mod' and id = 'k1'$$, 'encerrada'); select pg_temp.nao('nem leva para outro mapa', $$update public.registros set painel = 'risco:mod' where painel = 'concretagem:mod' and id = 'k1'$$, 'encerrada');
select pg_temp.nao('a Engenharia não reabre', pg_temp.reg('concretagem:mod', 'config', 'encerramento', '{"em": "2026-01-02", "reaberta": "x"}'), 'encerrada'); select pg_temp.nao('nem apagando', $$delete from public.registros where painel = 'concretagem:mod' and id = 'encerramento'$$, 'encerrada');
select pg_temp.da('a configuração continua livre', pg_temp.reg('concretagem:mod', 'config', 'obra', '{"a": 1}')); select pg_temp.da('os outros mapas também', pg_temp.reg('risco:mod', 'areas', 'k1', '{}'));
select pg_temp.eu('adm'); select pg_temp.nao('nem o administrador muda sem reabrir', pg_temp.reg('concretagem:mod', 'concretagens', 'k1', '{"a": 3}'), 'encerrada'); select pg_temp.da('outra obra, aberta', pg_temp.reg('concretagem:ob2', 'concretagens', 'k1', '{}'));
select pg_temp.t('resetar o mapa funciona', $$public.painel_resetar('concretagem:mod') = 3$$); select pg_temp.da('e restaurar também', $$select public.admin_restaurar('painel', id::text) from public.lixeira_paineis where painel = 'concretagem:mod'$$); select pg_temp.nao('volta encerrada', pg_temp.reg('concretagem:mod', 'concretagens', 'k1', '{}'), 'encerrada');
select pg_temp.da('o administrador reabre', pg_temp.reg('concretagem:mod', 'config', 'encerramento', '{"em": "2026-01-02", "reaberta": "x"}')); select pg_temp.eu('en'); select pg_temp.da('reaberta: grava', pg_temp.reg('concretagem:mod', 'concretagens', 'k1', '{"a": 4}')); select pg_temp.da('e encerra de novo', pg_temp.reg('concretagem:mod', 'config', 'encerramento', '{"em": "2026-01-03"}'));

-- ---- cadastro da obra e produto de cerâmica: cada cargo só no que é seu ----
select pg_temp.eu('sg'); select pg_temp.nao('Segurança não renomeia a obra', $$update public.obras set nome = 'Trocada' where id = 'mod'$$, 'Engenharia'); select pg_temp.nao('nem troca a foto', $$update public.obras set foto = '{}' where id = 'mod'$$, 'Engenharia');
select pg_temp.nao('nem manda para a lixeira', $$update public.obras set excluida_em = now() where id = 'mod'$$, ''); select pg_temp.da('mas troca o modelo, que o Mapa de Riscos usa', $$update public.obras set modelo = '{"asset": "x"}', modelos = '[]', atualizado_em = now(), atualizado_por = 'sg@t.com' where id = 'mod'$$);
select pg_temp.eu('en'); select pg_temp.da('Engenharia renomeia', $$update public.obras set nome = 'Modelo' where id = 'mod'$$); select pg_temp.nao('Engenharia não exclui por fora', $$update public.obras set excluida_em = now() where id = 'mod'$$, '');
select pg_temp.eu('adm'); select pg_temp.da('administrador exclui', $$select public.obra_excluir('ob2')$$); select pg_temp.t('e foi', $$(select count(*) = 1 from public.admin_lixeira() where id = 'ob2')$$); select pg_temp.da('e restaura', $$select public.admin_restaurar('obra', 'ob2')$$);
select pg_temp.eu('alm'); select pg_temp.da('almoxarife cria o produto ao receber', $$insert into public.cer_produtos (obra, nome, larg_cm, comp_cm, pecas_cx, cx_pallet) values ('mod', 'NOVO 60X60', 60, 60, 4, 40)$$);
select pg_temp.da('e recebe o pallet dele', $$insert into public.cer_pallets (obra, produto, caixas) select 'mod', id, 10 from public.cer_produtos where nome = 'NOVO 60X60'$$); select pg_temp.da('e corrige a posição do pallet', $$update public.cer_pallets set posicao = 'fila B' where produto = (select id from public.cer_produtos where nome = 'NOVO 60X60')$$);
select pg_temp.nao('mas não muda as peças por caixa', $$update public.cer_produtos set pecas_cx = 9 where nome = 'NOVO 60X60'$$, 'Engenharia'); select pg_temp.nao('nem o nome', $$update public.cer_produtos set nome = 'X' where nome = 'NOVO 60X60'$$, 'Engenharia'); select pg_temp.nao('nem apaga', $$delete from public.cer_produtos where nome = 'NOVO 60X60'$$, '');
select pg_temp.eu('en'); select pg_temp.da('Engenharia corrige o produto', $$update public.cer_produtos set pecas_cx = 5 where nome = 'NOVO 60X60'$$);
-- o Início do Campo conta só o que falta ele corrigir
select pg_temp.eu('en'); insert into public.pendencias (id, obra, pavimento, local_tipo, unidade, tipo, prioridade, disciplina, status) select gen_random_uuid(), 'mod', '3º pavimento', 'Apartamento', '302', 'Contagem', 'media', 'Pedreiro', 'aberta' from generate_series(1, 3);
create function pg_temp.minhas() returns int language sql as $$ select (public.inicio('mod') -> 'minhas' ->> 'abertas')::int $$;
select pg_temp.eu('pedr2'); create temp table antes_m as select pg_temp.minhas() n; select pg_temp.eu(''); select set_config('app.mudanca_status', '1', false);
update public.pendencias set status = 'corrigida' where id = (select id from public.pendencias where tipo = 'Contagem' limit 1); select set_config('app.mudanca_status', '', false); select pg_temp.eu('pedr2');
select pg_temp.t('já corrigida não conta em Corrigir', $$pg_temp.minhas() = (select n - 1 from antes_m)$$);

-- ---- Ver como ----
create function pg_temp.vc(quem text, alvo text, q text) returns text language plpgsql as $$ declare r text; begin   -- um pedido do site com o cabeçalho; desfeito no fim
  begin perform pg_temp.eu(quem); perform set_config('request.headers', json_build_object('x-client-info', 'obra-ver-como/' || alvo)::text, true); perform public.antes_do_pedido(); execute q into r; raise exception 'VOLTA %', coalesce(r, 'ok');
  exception when others then r := regexp_replace(sqlerrm, '^VOLTA ', ''); end; perform set_config('request.headers', '', false); return r; end $$;
select pg_temp.t('vê como a pessoa', $$pg_temp.vc('adm', 'pedr2@t.com', 'select public.quem_sou() || '' '' || public.perfil_atual() || '' '' || (select count(*) from public.membros)') = 'pedr2@t.com campo 1'$$);
select pg_temp.t('não grava', $$pg_temp.vc('adm', 'en@t.com', 'update public.pendencias set prazo = null returning id') like '%read-only%'$$); select pg_temp.t('nem por função', $$pg_temp.vc('adm', 'en@t.com', 'select public.pendencia_comentar(id, ''x'')::text from public.pendencias limit 1') like '%read-only%'$$);
select pg_temp.t('nem desligando a trava', $$pg_temp.vc('adm', 'en@t.com', 'select set_config(''transaction_read_only'', ''off'', true)') like '%read-write mode%'$$); select pg_temp.t('só o administrador', $$pg_temp.vc('en', 'adm@t.com', 'select 1') like 'Só o administrador%'$$); select pg_temp.t('só quem tem acesso', $$pg_temp.vc('adm', 'ninguem@t.com', 'select 1') like 'Esta pessoa não%'$$);
-- o pedido comum passa sempre: cabeçalho ausente, vazio, que não é JSON, enorme, ou com o texto em outro lugar
create function pg_temp.comum(h text) returns text language plpgsql as $$ declare r text; begin begin perform set_config('request.headers', h, true); perform public.antes_do_pedido(); r := current_setting('transaction_read_only') || ' ' || public.quem_sou(); exception when others then r := sqlerrm; end; perform set_config('request.headers', '', false); return r; end $$;
select pg_temp.eu('adm'); select pg_temp.t('pedido comum passa', format('pg_temp.comum(%L) = ''off adm@t.com''', h)) from unnest(array[null, '', '{}', 'isto não é json', '{"x-client-info": null}', '{"x-client-info": ""}', '{"x-client-info": "supabase-js-web/2"}', '{"x-client-info": "' || repeat('é"', 0) || repeat('a', 2000000) || '"}', '{"referer": "obra-ver-como/en@t.com"}', '{"x-client-info": "x obra-ver-como/en@t.com"}']) h;
select pg_temp.t('ver como inválido é recusado', format('pg_temp.comum(%L) !~ ''^o(n|ff) ''', h)) from unnest(array['{"x-client-info": "obra-ver-como"}', '{"x-client-info": "obra-ver-como/"}', '{"x-client-info": "obra-ver-como/ninguem@t.com"}', '{"x-client-info": "OBRA-VER-COMO/' || repeat('z', 100000) || '"}', '{"x-client-info": "obra-ver-como/en@t.com"', '{"x-client-info": "obra-ver-como/en@t.com'' or 1=1"}']) h;
select pg_temp.eu('adm'); select pg_temp.t('sem o cabeçalho, nada muda', $$public.quem_sou() = 'adm@t.com' and public.antes_do_pedido()::text = ''$$);

-- ---- foto de conferência que ficou só anotada ----
select pg_temp.eu(''); insert into storage.objects (bucket_id, name) select 'arquivos', 'obras/mod/conferencias/99999999-9999-4999-8999-999999999999/' || n || '.jpg' from unnest('{uso,solta}'::text[]) n;
insert into public.fvq_conferencias (id, obra, modelo, modelo_nome, pavimento, itens) values ('99999999-9999-4999-8999-999999999999', 'mod', 'm', 'M', '1º', '[{"id": "a", "st": "nc", "fotos": [{"caminho": "obras/mod/conferencias/99999999-9999-4999-8999-999999999999/uso.jpg"}]}]');
insert into storage.objects (bucket_id, name) values ('arquivos', 'obras/mod/modelo.ifc');
select pg_temp.eu('sg'); select pg_temp.t('foto de ficha: a Segurança não vê, o modelo da obra sim', $$(select string_agg(name, ',') = 'obras/mod/modelo.ifc' from storage.objects where name like 'obras/mod/%')$$);
select pg_temp.nao('nem envia', $$insert into storage.objects (bucket_id, name) values ('arquivos', 'obras/mod/conferencias/x/y.jpg')$$, 'row-level security');
select pg_temp.eu('en'); select pg_temp.t('foto de ficha: a Engenharia não vê, como a ficha', $$not exists (select 1 from storage.objects where name like 'obras/mod/conferencias/%')$$);
select pg_temp.eu('adm'); select pg_temp.t('foto de ficha: o administrador vê', $$(select count(*) = 2 from storage.objects where name like 'obras/mod/conferencias/%')$$); delete from storage.objects where name like 'obras/mod/conferencias/%';
select pg_temp.eu(''); select pg_temp.t('foto em uso na ficha não é apagada, a solta sim', $$(select string_agg(split_part(name, '/', 5), ',') from storage.objects where name like 'obras/mod/conferencias/%') = 'uso.jpg'$$);
delete from public.fvq_conferencias where obra = 'mod'; delete from storage.objects where name like 'obras/mod/%'; select pg_temp.eu('adm');

-- ---- saiu da empresa ----
select public.admin_definir_perfil('sai@t.com', 'campo', '{Pedreiro}', '{mod}'), public.admin_definir_perfil('fica@t.com', 'campo', '{Pedreiro}', '{mod}'); select pg_temp.nova('en', 'q5', false, 'aberta'); update public.pendencias set responsavel = (select id from public.pend_funcionarios where email = 'sai@t.com'), responsavel_nome = 'Sai' where id = pg_temp.i('q5');
select pg_temp.nao('só o administrador', $$select public.admin_saiu('sai@t.com')$$, 'administradores'); select pg_temp.eu('adm'); select pg_temp.t('o que ele deixa', $$(select count(*) = 1 from public.admin_pessoa_deixa('sai@t.com'))$$);
select pg_temp.nao('não passa para quem também saiu', $$select public.admin_saiu('sai@t.com', jsonb_build_array(jsonb_build_object('pendencias', jsonb_build_array(pg_temp.i('q5')), 'para', (select id from public.pend_funcionarios where email = 'sai@t.com'))))$$, 'outra pessoa'); select pg_temp.nao('nem tira a si mesmo', $$select public.admin_saiu('adm@t.com')$$, 'próprio');
select pg_temp.da('sai', $$select public.admin_saiu('sai@t.com', jsonb_build_array(jsonb_build_object('pendencias', jsonb_build_array(pg_temp.i('q5')), 'para', (select id from public.pend_funcionarios where email = 'fica@t.com'))))$$); select pg_temp.t('a pendência passou', $$(select responsavel_nome is distinct from 'Sai' and responsavel = (select id from public.pend_funcionarios where email = 'fica@t.com') from public.pendencias where id = pg_temp.i('q5'))$$);
select pg_temp.t('sem acesso, com a data', $$(select perfil is null and saiu_em is not null from public.admin_usuarios() where email = 'sai@t.com')$$); select pg_temp.eu(''); select pg_temp.t('quem assumiu recebe um aviso', $$pg_temp.avisos('assumiu') = 1$$);

-- apaga e desfaz: o que ficou aqui serve para provar a restauração da cópia (banco.sh)
select pg_temp.eu('');
do $$ begin delete from public.obras where id = 'mod'; if exists (select 1 from public.cer_movs) then raise exception 'sobrou movimento'; end if; raise exception 'DESFAZ';
exception when others then if sqlerrm <> 'DESFAZ' then insert into falhas (nome, detalhe) values ('apagar a obra de vez leva tudo', sqlerrm); end if; end $$;
select nome || ': ' || detalhe from falhas order by n;

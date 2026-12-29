-- obra e pessoas inventadas; senha de todos: teste
insert into public.obras (id, nome) values ('modelo', 'Obra Modelo'), ('outra', 'Outra Obra');
insert into auth.users (email, email_confirmed_at, last_sign_in_at) select e, now(), now() from unnest(array['admin@t.com','eng@t.com','seg@t.com','pedreiro@t.com','eletricista@t.com','consulta@t.com','almox@t.com','semacesso@t.com']) e;
insert into public.membros (email, papel, perfil, disciplinas, obras) values
 ('admin@t.com','editor','admin','{}',null), ('eng@t.com','editor','engenharia','{}','{modelo}'), ('seg@t.com','editor','seguranca','{}','{modelo}'),
 ('pedreiro@t.com','leitor','campo','{Pedreiro}','{modelo}'), ('eletricista@t.com','leitor','campo','{Eletricista}','{modelo}'),
 ('consulta@t.com','leitor','consulta','{}','{modelo}'), ('almox@t.com','leitor','almoxarifado','{}','{modelo}');
insert into public.pend_config (obra, pavimentos) select o, (select jsonb_agg(jsonb_build_object('nome', p || 'º pavimento', 'unidades', (select jsonb_agg((p * 100 + f)::text) from generate_series(1, 12) f)) order by p) from generate_series(2, 11) p) from unnest(array['modelo','outra']) o
on conflict (obra) do update set pavimentos = excluded.pavimentos;
insert into public.perfis (email, nome) values ('admin@t.com','Ana Admin'),('eng@t.com','Edu Engenheiro'),('seg@t.com','Sônia Segurança'),('pedreiro@t.com','Paulo Pedreiro'),('eletricista@t.com','Elias Eletricista'),('consulta@t.com','Clara Consulta'),('almox@t.com','Alex Almoxarife');
-- uma coisa de cada na Obra Modelo, para nenhuma tela abrir vazia (registrado pelo administrador)
set request.jwt.claims = '{"email": "admin@t.com"}';
insert into public.pend_listas (tipo, valor, ordem) values ('servico', 'Reboco', 1), ('servico', 'Elétrica', 2), ('problema', 'Fissura', 1), ('disciplina', 'Pedreiro', 1), ('disciplina', 'Eletricista', 2) on conflict do nothing;
insert into public.pendencias (id, obra, pavimento, local_tipo, unidade, comodo, tipo, prioridade, disciplina, seguranca, prazo) select gen_random_uuid(), 'modelo', '3º pavimento', 'Apartamento', '30' || n, 'Sala', 'Fissura', 'media', case when n % 2 = 0 then 'Eletricista' else 'Pedreiro' end, n = 5, current_date + n - 3 from generate_series(1, 6) n;
insert into public.personalizacoes (id, obra, pavimento, unidade, titulo, descricao, itens, status) values ('11111111-1111-4111-8111-111111111111', 'modelo', '4º pavimento', '402', 'Fechar porta', 'Texto original', '[{"servico": "Reboco", "oficio": "Pedreiro", "instrucao": "Fechar com bloco"}]', 'aprovada');
insert into public.frentes (obra, servico, pavimento, previsto) values ('modelo', 'Reboco', '4º pavimento', current_date + 2);
insert into public.cer_produtos (id, obra, codigo, nome, pecas_cx) values ('22222222-2222-4222-8222-222222222222', 'modelo', 'P60', 'Piso 60', 4);
insert into public.cer_pallets (id, obra, produto, serie, lote, caixas) values ('33333333-3333-4333-8333-333333333333', 'modelo', '22222222-2222-4222-8222-222222222222', 'S1', 'L1', 2000);
insert into public.cer_estimativas (obra, produto, local, final, ambiente, partes) values ('modelo', '22222222-2222-4222-8222-222222222222', 'apto', '01', 'Banheiro', '[{"tipo": "area", "medida": 4}]');
insert into public.cer_movs (obra, pallet, tipo, pecas, pavimento, unidade, ambiente, funcionario_nome) values ('modelo', '33333333-3333-4333-8333-333333333333', 'entrega', 4, '3º pavimento', '301', 'Banheiro', 'Zé');
insert into public.alm_materiais (id, obra, nome, unidade) values ('44444444-4444-4444-8444-444444444444', 'modelo', 'Cimento', 'sc');
insert into public.alm_movs (obra, material, tipo, qtd) values ('modelo', '44444444-4444-4444-8444-444444444444', 'entrada', 5000);

-- ==== passo 41
insert into auth.users (email, email_confirmed_at, last_sign_in_at) values ('mestre@t.com', now(), now());
insert into public.perfis (email, nome) values ('mestre@t.com', 'Marcos Mestre');
insert into public.membros (email, perfil, titulo, obras) values ('mestre@t.com', 'producao', 'Mestre', '{modelo}');

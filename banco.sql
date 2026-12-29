-- =====================================================================
-- Ferramentas da Obra · banco de dados (Supabase) · ATUALIZAÇÃO
--
-- Para atualizar: Supabase > SQL Editor > New query > cole o arquivo
-- inteiro > Run. Ele vê sozinho o que o seu banco já tem e aplica só o que
-- falta. Pode rodar quantas vezes quiser.
--
-- Banco NOVO (ou anterior ao passo 21): rode antes o banco-instalacao.sql
-- (a base, passos 1 a 21) e depois este.
--
-- Para uma mudança nova no banco: acrescente um passo no fim (antes da
-- "Conferência final"), no mesmo formato dos outros, com o número seguinte,
-- e atualize BANCO_ESPERADO no admin.html.
-- =====================================================================
do $confere$ begin
  if to_regclass('public.banco_versao') is null then
    raise exception 'Banco sem a base. Rode antes o arquivo banco-instalacao.sql e depois este.';
  end if;
  if coalesce((select versao from public.banco_versao), 0) < 21 then
    raise exception 'Banco na versão %: rode antes o arquivo banco-instalacao.sql e depois este.', (select versao from public.banco_versao);
  end if;
end $confere$;

-- =====================================================================
-- Passo 22: Almoxarifado (estoque geral de materiais com QR Code e código de barras)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 22 then return; end if;
  execute $p22$
-- ---------------------------------------------------------------------
-- 1. Quem vê / quem movimenta / quem corrige (mesmos perfis das Cerâmicas)
-- ---------------------------------------------------------------------
create or replace function public.alm_ve(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() in ('admin', 'engenharia', 'consulta', 'almoxarifado'), false)
$$;
create or replace function public.alm_estoque(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() in ('admin', 'engenharia', 'almoxarifado'), false)
$$;
create or replace function public.alm_edita(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() in ('admin', 'engenharia'), false)
$$;
grant execute on function public.alm_ve(text), public.alm_estoque(text), public.alm_edita(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------
-- material: cada um ganha um código do sistema (M0001...), que vai no QR Code da etiqueta
create table if not exists public.alm_materiais (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  codigo      text not null,                 -- M0001 (gerado pelo banco)
  nome        text not null,                 -- Caixa elétrica 4x2 amarela
  unidade     text not null default 'un',    -- un, cx, pç, m, m², kg, saco, rolo, L...
  categoria   text,                          -- Elétrica, Hidráulica, Ferragens, EPI...
  minimo      numeric check (minimo is null or minimo >= 0),   -- avisa quando o saldo fica abaixo
  posicao     text,                          -- prateleira / onde fica no almoxarifado
  obs         text,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  criado_por  text
);
create unique index if not exists alm_materiais_codigo on public.alm_materiais (obra, codigo);
create index if not exists alm_materiais_obra on public.alm_materiais (obra);

-- códigos de barras ligados a um material (um material pode ter vários: fornecedores diferentes,
-- unidade e caixa fechada). fator = quanto do material uma leitura representa (caixa com 50 = 50)
create table if not exists public.alm_codigos (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  material    uuid not null references public.alm_materiais(id) on delete cascade,
  codigo      text not null,
  fator       numeric not null default 1 check (fator > 0),
  criado_em   timestamptz not null default now()
);
create unique index if not exists alm_codigos_codigo on public.alm_codigos (obra, codigo);
create index if not exists alm_codigos_material on public.alm_codigos (material);

-- quem retira e não é funcionário cadastrado (terceirizados, empreiteiros, visitantes...)
create table if not exists public.alm_pessoas (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  nome        text not null,
  empresa     text,                          -- empreiteira / empresa terceirizada
  telefone    text,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  criado_por  text
);
create index if not exists alm_pessoas_obra on public.alm_pessoas (obra);

-- movimentos (entrada = recebimento; saida = entrega; devolucao; perda; ajuste = contagem, + ou -)
create table if not exists public.alm_movs (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  material    uuid not null references public.alm_materiais(id) on delete cascade,
  tipo        text not null check (tipo in ('entrada', 'saida', 'devolucao', 'perda', 'ajuste')),
  qtd         numeric not null,
  funcionario uuid references public.pend_funcionarios(id) on delete set null,
  pessoa      uuid references public.alm_pessoas(id) on delete set null,
  pessoa_nome text,                          -- o nome e a empresa ficam guardados mesmo se o cadastro mudar
  empresa     text,
  pavimento   text,                          -- destino (opcional)
  local       text,
  fornecedor  text,                          -- entrada
  nf          text,
  lote        text,
  validade    date,
  foto        text,                          -- foto da nota / do material
  obs         text,
  em          timestamptz not null default now(),
  por         text
);
create index if not exists alm_movs_obra on public.alm_movs (obra, em desc);
create index if not exists alm_movs_material on public.alm_movs (material);

alter table public.alm_materiais enable row level security;
alter table public.alm_codigos enable row level security;
alter table public.alm_pessoas enable row level security;
alter table public.alm_movs enable row level security;

drop policy if exists "ve alm_materiais" on public.alm_materiais;
drop policy if exists "cria alm_materiais" on public.alm_materiais;
drop policy if exists "edita alm_materiais" on public.alm_materiais;
drop policy if exists "apaga alm_materiais" on public.alm_materiais;
create policy "ve alm_materiais" on public.alm_materiais for select to authenticated using (public.alm_ve(obra));
create policy "cria alm_materiais" on public.alm_materiais for insert to authenticated with check (public.alm_estoque(obra));
create policy "edita alm_materiais" on public.alm_materiais for update to authenticated using (public.alm_estoque(obra)) with check (public.alm_estoque(obra));
create policy "apaga alm_materiais" on public.alm_materiais for delete to authenticated using (public.alm_edita(obra));

drop policy if exists "ve alm_codigos" on public.alm_codigos;
drop policy if exists "grava alm_codigos" on public.alm_codigos;
create policy "ve alm_codigos" on public.alm_codigos for select to authenticated using (public.alm_ve(obra));
create policy "grava alm_codigos" on public.alm_codigos for all to authenticated using (public.alm_estoque(obra)) with check (public.alm_estoque(obra));

drop policy if exists "ve alm_pessoas" on public.alm_pessoas;
drop policy if exists "grava alm_pessoas" on public.alm_pessoas;
create policy "ve alm_pessoas" on public.alm_pessoas for select to authenticated using (public.alm_ve(obra));
create policy "grava alm_pessoas" on public.alm_pessoas for all to authenticated using (public.alm_estoque(obra)) with check (public.alm_estoque(obra));

-- movimento: quem cuida do estoque registra; corrigir/apagar: a Engenharia, ou quem registrou (em 24 h)
drop policy if exists "ve alm_movs" on public.alm_movs;
drop policy if exists "cria alm_movs" on public.alm_movs;
drop policy if exists "edita alm_movs" on public.alm_movs;
drop policy if exists "apaga alm_movs" on public.alm_movs;
create policy "ve alm_movs" on public.alm_movs for select to authenticated using (public.alm_ve(obra));
create policy "cria alm_movs" on public.alm_movs for insert to authenticated with check (public.alm_estoque(obra));
create policy "edita alm_movs" on public.alm_movs for update to authenticated using (public.alm_edita(obra)) with check (public.alm_edita(obra));
create policy "apaga alm_movs" on public.alm_movs for delete to authenticated
  using (public.alm_edita(obra) or (public.alm_estoque(obra) and lower(por) = lower(auth.jwt() ->> 'email') and em > now() - interval '24 hours'));

-- ---------------------------------------------------------------------
-- 3. Saldo e regras
-- ---------------------------------------------------------------------
create or replace function public.alm_saldo(p_material uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when tipo in ('entrada', 'devolucao', 'ajuste') then qtd else -qtd end), 0)
  from public.alm_movs where material = p_material
$$;
grant execute on function public.alm_saldo(uuid) to authenticated;

-- material: código do sistema em sequência por obra (M0001, M0002...)
create or replace function public.alm_material_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.nome := trim(coalesce(new.nome, ''));
  if new.nome = '' then raise exception 'Informe o nome do material.'; end if;
  new.unidade := coalesce(nullif(trim(coalesce(new.unidade, '')), ''), 'un');
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('alm_codigo:' || new.obra));
    select coalesce(max(nullif(regexp_replace(codigo, '\D', '', 'g'), '')::int), 0) + 1 into n
      from public.alm_materiais where obra = new.obra and codigo ~ '^M\d+$';
    new.codigo := 'M' || lpad(n::text, 4, '0');
    new.criado_por := lower(coalesce(auth.jwt() ->> 'email', new.criado_por)); new.criado_em := now();
  else
    new.obra := old.obra; new.codigo := old.codigo; new.criado_por := old.criado_por; new.criado_em := old.criado_em;
  end if;
  return new;
end $$;
drop trigger if exists alm_material_ao_gravar on public.alm_materiais;
create trigger alm_material_ao_gravar before insert or update on public.alm_materiais for each row execute function public.alm_material_ao_gravar();

create or replace function public.alm_codigo_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare outro text;
begin
  new.codigo := trim(coalesce(new.codigo, ''));
  if new.codigo = '' then raise exception 'Código de barras vazio.'; end if;
  select obra into new.obra from public.alm_materiais where id = new.material;
  select m.nome into outro from public.alm_codigos c join public.alm_materiais m on m.id = c.material
   where c.obra = new.obra and c.codigo = new.codigo and c.id <> new.id;
  if outro is not null then raise exception 'O código % já está ligado a: %.', new.codigo, outro; end if;
  return new;
end $$;
drop trigger if exists alm_codigo_ao_gravar on public.alm_codigos;
create trigger alm_codigo_ao_gravar before insert or update on public.alm_codigos for each row execute function public.alm_codigo_ao_gravar();

create or replace function public.alm_pessoa_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.nome := trim(coalesce(new.nome, '')); new.empresa := nullif(trim(coalesce(new.empresa, '')), '');
  if new.nome = '' then raise exception 'Informe o nome da pessoa.'; end if;
  if tg_op = 'INSERT' then new.criado_por := lower(coalesce(auth.jwt() ->> 'email', new.criado_por));
  else new.obra := old.obra; new.criado_por := old.criado_por; end if;
  return new;
end $$;
drop trigger if exists alm_pessoa_ao_gravar on public.alm_pessoas;
create trigger alm_pessoa_ao_gravar before insert or update on public.alm_pessoas for each row execute function public.alm_pessoa_ao_gravar();

-- movimento: autoria, obra do material, nome/empresa de quem retirou e saldo nunca negativo
create or replace function public.alm_mov_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare s numeric; d numeric; un text; nm text; st text; f record; p record;
begin
  perform 1 from public.alm_materiais where id = new.material for update;
  select obra, unidade, nome into new.obra, un, nm from public.alm_materiais where id = new.material;
  if new.tipo = 'ajuste' then
    if new.qtd = 0 then raise exception 'O ajuste não muda nada (diferença zero).'; end if;
  elsif new.qtd is null or new.qtd <= 0 then raise exception 'Informe a quantidade.'; end if;
  if tg_op = 'INSERT' then
    new.por := lower(coalesce(auth.jwt() ->> 'email', new.por)); new.em := now();
    s := public.alm_saldo(new.material);
  else
    new.por := old.por; new.em := old.em;
    s := public.alm_saldo(new.material) - case when old.tipo in ('entrada', 'devolucao', 'ajuste') then old.qtd else -old.qtd end;
  end if;
  d := case when new.tipo in ('entrada', 'devolucao', 'ajuste') then new.qtd else -new.qtd end;
  if s + d < 0 then
    st := round(s, 3)::text;
    if position('.' in st) > 0 then st := rtrim(rtrim(st, '0'), '.'); end if;
    raise exception 'Saldo insuficiente: há só % % de %.', st, un, nm;
  end if;
  if new.tipo = 'saida' and new.funcionario is null and new.pessoa is null and coalesce(trim(new.pessoa_nome), '') = '' then
    raise exception 'Diga para quem é a entrega.';
  end if;
  if new.funcionario is not null then
    select nome, equipe into f from public.pend_funcionarios where id = new.funcionario;
    new.pessoa_nome := coalesce(nullif(trim(coalesce(new.pessoa_nome, '')), ''), f.nome);
  elsif new.pessoa is not null then
    select nome, empresa into p from public.alm_pessoas where id = new.pessoa;
    new.pessoa_nome := coalesce(nullif(trim(coalesce(new.pessoa_nome, '')), ''), p.nome);
    new.empresa := coalesce(nullif(trim(coalesce(new.empresa, '')), ''), p.empresa);
  end if;
  return new;
end $$;
drop trigger if exists alm_mov_ao_gravar on public.alm_movs;
create trigger alm_mov_ao_gravar before insert or update on public.alm_movs for each row execute function public.alm_mov_ao_gravar();

-- resumo por obra para a página inicial (as regras de acesso valem: security invoker)
create or replace function public.alm_resumo() returns table (obra text, materiais int, com_saldo int, abaixo int)
language sql stable set search_path = public as $$
  select m.obra, count(*)::int,
         count(*) filter (where coalesce(s.v, 0) > 0)::int,
         count(*) filter (where m.minimo is not null and coalesce(s.v, 0) < m.minimo)::int
  from public.alm_materiais m
  left join (select material, sum(case when tipo in ('entrada', 'devolucao', 'ajuste') then qtd else -qtd end) v from public.alm_movs group by material) s on s.material = m.id
  where m.ativo
  group by m.obra
$$;
grant execute on function public.alm_resumo() to authenticated;

-- tempo real
do $x$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'alm_movs') then
      alter publication supabase_realtime add table public.alm_movs; end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'alm_materiais') then
      alter publication supabase_realtime add table public.alm_materiais; end if;
  end if;
end $x$;

-- ---------------------------------------------------------------------
-- 4. Arquivos: almoxarifado/<obra>/… (foto da nota ou do material)
-- ---------------------------------------------------------------------
create or replace function public.arquivo_ok(p_nome text, p_editar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when split_part(p_nome, '/', 1) in ('risco', 'concretagem', 'fachada')
      then public.painel_ok(split_part(p_nome, '/', 1) || ':' || split_part(p_nome, '/', 2), p_editar)
    when split_part(p_nome, '/', 1) = 'obras'
      then public.obra_ok(split_part(p_nome, '/', 2))
           and coalesce(public.perfil_atual() in ('admin', 'engenharia', 'seguranca') or (not p_editar and public.perfil_atual() is not null), false)
    when p_nome like 'pendencias/%/plantas/%'
      then public.obra_ok(split_part(p_nome, '/', 2))
           and (not p_editar or public.ferramenta_ok('risco', true))
    when split_part(p_nome, '/', 1) = 'pendencias'
      then public.pend_visivel_id(split_part(p_nome, '/', 3))
           and (not p_editar or coalesce(public.perfil_atual() <> 'consulta', false))
    when split_part(p_nome, '/', 1) = 'personalizacoes'
      then case when p_editar then public.pers_edita(split_part(p_nome, '/', 2))
                else public.pers_edita(split_part(p_nome, '/', 2)) or public.pers_visivel_id(split_part(p_nome, '/', 3)) end
    when split_part(p_nome, '/', 1) = 'ceramicas'
      then case when p_editar then public.cer_estoque(split_part(p_nome, '/', 2)) else public.cer_ve(split_part(p_nome, '/', 2)) end
    when split_part(p_nome, '/', 1) = 'almoxarifado'
      then case when p_editar then public.alm_estoque(split_part(p_nome, '/', 2)) else public.alm_ve(split_part(p_nome, '/', 2)) end
    else false end
$$;

$p22$;
  update public.banco_versao set versao = 22, atualizado_em = now();
  raise notice 'Passo 22 aplicado: Almoxarifado (estoque geral com QR Code e código de barras)';
end $passo$;

-- =====================================================================
-- Passo 23: Planejamento (médio prazo e PCP lidos do PDF, histórico, ligação com as frentes)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 23 then return; end if;
  execute $p23$
-- ---------------------------------------------------------------------
-- 1. Quem vê (todos os perfis com acesso à obra) e quem importa (Administrador e Engenharia)
-- ---------------------------------------------------------------------
create or replace function public.plan_ve(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and public.perfil_atual() is not null
$$;
create or replace function public.plan_edita(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() in ('admin', 'engenharia'), false)
$$;
grant execute on function public.plan_ve(text), public.plan_edita(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------
-- cada PDF importado (médio prazo ou PCP) vira uma versão; o PDF fica guardado
create table if not exists public.plan_versoes (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  tipo        text not null check (tipo in ('mp', 'pcp')),
  referencia  date,            -- médio prazo: data da reunião; PCP: 1º dia da semana
  proxima     date,            -- médio prazo: próxima reunião; PCP: último dia da semana
  titulo      text,
  arquivo     text,            -- planejamento/<obra>/<id>.pdf
  n_linhas    int not null default 0,
  resumo      jsonb not null default '{}',   -- o que mudou em relação à versão anterior
  avisos      jsonb not null default '[]',   -- erros e pontos de atenção encontrados no planejamento
  notas       jsonb not null default '[]',   -- avisos amarelos de cada disciplina [{grupo, texto}]
  gerais      jsonb not null default '[]',   -- avisos gerais (texto)
  criado_em   timestamptz not null default now(),
  criado_por  text
);
create index if not exists plan_versoes_obra on public.plan_versoes (obra, tipo, criado_em desc);

-- atividade do médio prazo. A "chave" (disciplina + atividade + local) liga a mesma atividade entre versões.
create table if not exists public.plan_atividades (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  chave       text not null,
  grupo       text,
  atividade   text not null,
  local       text,
  equipe      text,
  servico     text,                          -- serviço das Listas (liga às frentes e às modificações)
  pavimentos  text[] not null default '{}',  -- pavimentos da obra que o "local" representa
  inicio      date,
  termino     date,
  concluida   boolean not null default false,
  ativa       boolean not null default true, -- false: saiu do planejamento
  ajuste      text,                          -- correção feita à mão na importação
  versao      uuid references public.plan_versoes(id) on delete set null,
  n_mudancas  int not null default 0,        -- quantas vezes as datas mudaram (reprogramações)
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists plan_atividades_chave on public.plan_atividades (obra, chave);

-- histórico: como cada atividade estava em cada versão
create table if not exists public.plan_hist (
  id          bigserial primary key,
  obra        text not null references public.obras(id) on delete cascade,
  atividade   uuid not null references public.plan_atividades(id) on delete cascade,
  versao      uuid not null references public.plan_versoes(id) on delete cascade,
  inicio      date,
  termino     date,
  concluida   boolean not null default false,
  ativa       boolean not null default true,
  ajuste      text
);
create index if not exists plan_hist_atividade on public.plan_hist (atividade);
create index if not exists plan_hist_obra on public.plan_hist (obra);

-- o que a Engenharia já ligou à mão: atividade → serviço, local → pavimentos (vale para as próximas versões)
create table if not exists public.plan_mapa (
  obra        text not null references public.obras(id) on delete cascade,
  tipo        text not null check (tipo in ('servico', 'local')),
  origem      text not null,
  destino     jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (obra, tipo, origem)
);

-- itens do PCP (plano semanal)
create table if not exists public.plan_pcp (
  id          uuid primary key default gen_random_uuid(),
  obra        text not null references public.obras(id) on delete cascade,
  versao      uuid not null references public.plan_versoes(id) on delete cascade,
  ordem       int not null default 0,
  frente      text,
  empresa     text,
  pessoas     text,
  item        int,
  texto       text not null,
  dias        smallint[] not null default '{}',   -- 0 = 2ª … 5 = sábado
  ok          text,
  motivo      text,
  atividade   uuid references public.plan_atividades(id) on delete set null,  -- ligação feita à mão
  ligado      text not null default 'auto' check (ligado in ('auto', 'manual', 'nenhum'))
);
create index if not exists plan_pcp_versao on public.plan_pcp (versao);

alter table public.plan_versoes enable row level security;
alter table public.plan_atividades enable row level security;
alter table public.plan_hist enable row level security;
alter table public.plan_mapa enable row level security;
alter table public.plan_pcp enable row level security;

drop policy if exists "ve plan_versoes" on public.plan_versoes;
drop policy if exists "ve plan_atividades" on public.plan_atividades;
drop policy if exists "ve plan_hist" on public.plan_hist;
drop policy if exists "ve plan_mapa" on public.plan_mapa;
drop policy if exists "grava plan_mapa" on public.plan_mapa;
drop policy if exists "ve plan_pcp" on public.plan_pcp;
drop policy if exists "liga plan_pcp" on public.plan_pcp;
create policy "ve plan_versoes" on public.plan_versoes for select to authenticated using (public.plan_ve(obra));
create policy "ve plan_atividades" on public.plan_atividades for select to authenticated using (public.plan_ve(obra));
create policy "ve plan_hist" on public.plan_hist for select to authenticated using (public.plan_ve(obra));
create policy "ve plan_mapa" on public.plan_mapa for select to authenticated using (public.plan_ve(obra));
create policy "grava plan_mapa" on public.plan_mapa for all to authenticated using (public.plan_edita(obra)) with check (public.plan_edita(obra));
create policy "ve plan_pcp" on public.plan_pcp for select to authenticated using (public.plan_ve(obra));
create policy "liga plan_pcp" on public.plan_pcp for update to authenticated using (public.plan_edita(obra)) with check (public.plan_edita(obra));
-- versões e atividades só mudam pela importação (funções abaixo)

-- ---------------------------------------------------------------------
-- 3. Importar o médio prazo (tudo ou nada)
--    p_versao: {titulo, referencia, proxima, arquivo, resumo, avisos, notas, gerais}
--    p_linhas: [{chave, grupo, atividade, local, equipe, servico, pavimentos[], inicio, termino, concluida, ajuste}]
--    Atividade que já existia: atualiza e conta reprogramação se a data mudou. A que sumiu: fica inativa.
--    As frentes (serviço × pavimento) recebem a data prevista do planejamento.
-- ---------------------------------------------------------------------
create or replace function public.plan_importar_mp(p_obra text, p_versao jsonb, p_linhas jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; l jsonb; atv public.plan_atividades; novo_ini date; novo_fim date; nid uuid; vistos uuid[] := '{}';
  quem text := lower(auth.jwt() ->> 'email');
begin
  if not public.plan_edita(p_obra) then raise exception 'Só a Engenharia importa o planejamento.' using errcode = '42501'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'O PDF não tem atividades.'; end if;
  insert into public.plan_versoes (obra, tipo, referencia, proxima, titulo, arquivo, n_linhas, resumo, avisos, notas, gerais, criado_por)
  values (p_obra, 'mp', nullif(p_versao ->> 'referencia', '')::date, nullif(p_versao ->> 'proxima', '')::date, p_versao ->> 'titulo', p_versao ->> 'arquivo',
          jsonb_array_length(p_linhas), coalesce(p_versao -> 'resumo', '{}'), coalesce(p_versao -> 'avisos', '[]'), coalesce(p_versao -> 'notas', '[]'), coalesce(p_versao -> 'gerais', '[]'), quem)
  returning id into v;
  for l in select * from jsonb_array_elements(p_linhas) loop
    novo_ini := nullif(l ->> 'inicio', '')::date; novo_fim := nullif(l ->> 'termino', '')::date;
    select * into atv from public.plan_atividades where obra = p_obra and chave = l ->> 'chave';
    if found then
      update public.plan_atividades set grupo = l ->> 'grupo', atividade = l ->> 'atividade', local = l ->> 'local', equipe = l ->> 'equipe',
        servico = nullif(l ->> 'servico', ''), pavimentos = coalesce(array(select jsonb_array_elements_text(l -> 'pavimentos')), '{}'),
        inicio = novo_ini, termino = novo_fim, concluida = coalesce((l ->> 'concluida')::boolean, false), ativa = true, ajuste = nullif(l ->> 'ajuste', ''), versao = v,
        n_mudancas = atv.n_mudancas + case when (atv.inicio is distinct from novo_ini or atv.termino is distinct from novo_fim) and atv.ativa then 1 else 0 end,
        atualizado_em = now()
      where id = atv.id;
      nid := atv.id;
    else
      insert into public.plan_atividades (obra, chave, grupo, atividade, local, equipe, servico, pavimentos, inicio, termino, concluida, ajuste, versao)
      values (p_obra, l ->> 'chave', l ->> 'grupo', l ->> 'atividade', l ->> 'local', l ->> 'equipe', nullif(l ->> 'servico', ''),
              coalesce(array(select jsonb_array_elements_text(l -> 'pavimentos')), '{}'), novo_ini, novo_fim, coalesce((l ->> 'concluida')::boolean, false), nullif(l ->> 'ajuste', ''), v)
      returning id into nid;
    end if;
    vistos := vistos || nid;
    insert into public.plan_hist (obra, atividade, versao, inicio, termino, concluida, ativa, ajuste)
    values (p_obra, nid, v, novo_ini, novo_fim, coalesce((l ->> 'concluida')::boolean, false), true, nullif(l ->> 'ajuste', ''));
  end loop;
  -- as que saíram do planejamento
  insert into public.plan_hist (obra, atividade, versao, inicio, termino, concluida, ativa)
    select obra, id, v, inicio, termino, concluida, false from public.plan_atividades where obra = p_obra and ativa and not (id = any(vistos));
  update public.plan_atividades set ativa = false, atualizado_em = now() where obra = p_obra and ativa and not (id = any(vistos));
  -- frentes: data prevista = 1º início planejado (ainda não concluído) de cada serviço × pavimento
  insert into public.frentes (obra, servico, pavimento, previsto, atualizado_em)
    select p_obra, a.servico, p.pav, min(coalesce(a.inicio, a.termino)), now()
    from public.plan_atividades a cross join lateral unnest(a.pavimentos) p(pav)
    where a.obra = p_obra and a.ativa and not a.concluida and a.servico is not null and coalesce(a.inicio, a.termino) is not null
    group by a.servico, p.pav
  on conflict (obra, servico, pavimento) do update set previsto = excluded.previsto, atualizado_em = now()
    where public.frentes.liberada_em is null and public.frentes.previsto is distinct from excluded.previsto;
  return v;
end $$;
revoke all on function public.plan_importar_mp(text, jsonb, jsonb) from public, anon;
grant execute on function public.plan_importar_mp(text, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Importar o PCP (uma versão por PDF; vale a mais nova de cada semana)
--    p_itens: [{ordem, frente, empresa, pessoas, item, texto, dias[], ok, motivo}]
-- ---------------------------------------------------------------------
create or replace function public.plan_importar_pcp(p_obra text, p_versao jsonb, p_itens jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; quem text := lower(auth.jwt() ->> 'email');
begin
  if not public.plan_edita(p_obra) then raise exception 'Só a Engenharia importa o planejamento.' using errcode = '42501'; end if;
  if nullif(p_versao ->> 'referencia', '') is null then raise exception 'Falta a semana do PCP.'; end if;
  insert into public.plan_versoes (obra, tipo, referencia, proxima, titulo, arquivo, n_linhas, resumo, criado_por)
  values (p_obra, 'pcp', (p_versao ->> 'referencia')::date, nullif(p_versao ->> 'proxima', '')::date, p_versao ->> 'titulo', p_versao ->> 'arquivo',
          jsonb_array_length(coalesce(p_itens, '[]')), coalesce(p_versao -> 'resumo', '{}'), quem)
  returning id into v;
  insert into public.plan_pcp (obra, versao, ordem, frente, empresa, pessoas, item, texto, dias, ok, motivo)
    select p_obra, v, coalesce((i ->> 'ordem')::int, 0), i ->> 'frente', i ->> 'empresa', i ->> 'pessoas', (i ->> 'item')::int, i ->> 'texto',
           coalesce(array(select jsonb_array_elements_text(i -> 'dias'))::smallint[], '{}'), nullif(i ->> 'ok', ''), nullif(i ->> 'motivo', '')
    from jsonb_array_elements(coalesce(p_itens, '[]')) i where coalesce(i ->> 'texto', '') <> '';
  return v;
end $$;
revoke all on function public.plan_importar_pcp(text, jsonb, jsonb) from public, anon;
grant execute on function public.plan_importar_pcp(text, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Resumo para a página inicial (por obra)
-- ---------------------------------------------------------------------
create or replace function public.plan_resumo() returns table (obra text, ativas int, atrasadas int, semana int, erros int)
language sql stable security invoker set search_path = public as $$
  select a.obra, count(*)::int,
    count(*) filter (where not a.concluida and a.termino < current_date)::int,
    count(*) filter (where not a.concluida and a.inicio between date_trunc('week', current_date)::date and date_trunc('week', current_date)::date + 5)::int,
    coalesce((select count(*)::int from jsonb_array_elements(v.avisos) x where x ->> 'nivel' = 'erro'), 0)
  from public.plan_atividades a
  left join lateral (select avisos from public.plan_versoes where obra = a.obra and tipo = 'mp' order by criado_em desc limit 1) v on true
  where a.ativa
  group by a.obra, v.avisos
$$;
grant execute on function public.plan_resumo() to authenticated;

-- ---------------------------------------------------------------------
-- 6. Arquivos: planejamento/<obra>/… (o PDF de cada versão)
-- ---------------------------------------------------------------------
create or replace function public.arquivo_ok(p_nome text, p_editar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when split_part(p_nome, '/', 1) in ('risco', 'concretagem', 'fachada')
      then public.painel_ok(split_part(p_nome, '/', 1) || ':' || split_part(p_nome, '/', 2), p_editar)
    when split_part(p_nome, '/', 1) = 'obras'
      then public.obra_ok(split_part(p_nome, '/', 2))
           and coalesce(public.perfil_atual() in ('admin', 'engenharia', 'seguranca') or (not p_editar and public.perfil_atual() is not null), false)
    when p_nome like 'pendencias/%/plantas/%'
      then public.obra_ok(split_part(p_nome, '/', 2))
           and (not p_editar or public.ferramenta_ok('risco', true))
    when split_part(p_nome, '/', 1) = 'pendencias'
      then public.pend_visivel_id(split_part(p_nome, '/', 3))
           and (not p_editar or coalesce(public.perfil_atual() <> 'consulta', false))
    when split_part(p_nome, '/', 1) = 'personalizacoes'
      then case when p_editar then public.pers_edita(split_part(p_nome, '/', 2))
                else public.pers_edita(split_part(p_nome, '/', 2)) or public.pers_visivel_id(split_part(p_nome, '/', 3)) end
    when split_part(p_nome, '/', 1) = 'ceramicas'
      then case when p_editar then public.cer_estoque(split_part(p_nome, '/', 2)) else public.cer_ve(split_part(p_nome, '/', 2)) end
    when split_part(p_nome, '/', 1) = 'almoxarifado'
      then case when p_editar then public.alm_estoque(split_part(p_nome, '/', 2)) else public.alm_ve(split_part(p_nome, '/', 2)) end
    when split_part(p_nome, '/', 1) = 'planejamento'
      then case when p_editar then public.plan_edita(split_part(p_nome, '/', 2)) else public.plan_ve(split_part(p_nome, '/', 2)) end
    else false end
$$;

$p23$;
  update public.banco_versao set versao = 23, atualizado_em = now();
  raise notice 'Passo 23 aplicado: Planejamento (médio prazo e PCP)';
end $passo$;

-- =====================================================================
-- Passo 24: Planejamento: concluir no app, corrigir datas, desfazer importação e zerar
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 24 then return; end if;
  execute $p24$
-- concluída no app (vale mesmo que o PDF seguinte ainda não traga como concluída)
alter table public.plan_atividades add column if not exists concluida_app boolean not null default false;
alter table public.plan_atividades add column if not exists concluida_em timestamptz;
alter table public.plan_atividades add column if not exists concluida_por text;
-- data corrigida no app: {pdf_inicio, pdf_termino, inicio, termino}. Volta a valer enquanto o PDF trouxer a mesma data errada
alter table public.plan_atividades add column if not exists correcao jsonb;
-- "está certo": aviso do planejamento que a Engenharia conferiu (origem = chave|texto do aviso)
alter table public.plan_mapa drop constraint if exists plan_mapa_tipo_check;
alter table public.plan_mapa add constraint plan_mapa_tipo_check check (tipo in ('servico', 'local', 'aviso'));

-- importar: igual ao passo 23, respeitando o que foi concluído e corrigido no app
create or replace function public.plan_importar_mp(p_obra text, p_versao jsonb, p_linhas jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; l jsonb; atv public.plan_atividades; novo_ini date; novo_fim date; nid uuid; vistos uuid[] := '{}'; conc boolean;
  quem text := lower(auth.jwt() ->> 'email');
begin
  if not public.plan_edita(p_obra) then raise exception 'Só a Engenharia importa o planejamento.' using errcode = '42501'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'O PDF não tem atividades.'; end if;
  insert into public.plan_versoes (obra, tipo, referencia, proxima, titulo, arquivo, n_linhas, resumo, avisos, notas, gerais, criado_por)
  values (p_obra, 'mp', nullif(p_versao ->> 'referencia', '')::date, nullif(p_versao ->> 'proxima', '')::date, p_versao ->> 'titulo', p_versao ->> 'arquivo',
          jsonb_array_length(p_linhas), coalesce(p_versao -> 'resumo', '{}'), coalesce(p_versao -> 'avisos', '[]'), coalesce(p_versao -> 'notas', '[]'), coalesce(p_versao -> 'gerais', '[]'), quem)
  returning id into v;
  for l in select * from jsonb_array_elements(p_linhas) loop
    novo_ini := nullif(l ->> 'inicio', '')::date; novo_fim := nullif(l ->> 'termino', '')::date;
    select * into atv from public.plan_atividades where obra = p_obra and chave = l ->> 'chave';
    if found then
      conc := coalesce((l ->> 'concluida')::boolean, false) or atv.concluida_app;
      update public.plan_atividades set grupo = l ->> 'grupo', atividade = l ->> 'atividade', local = l ->> 'local', equipe = l ->> 'equipe',
        servico = nullif(l ->> 'servico', ''), pavimentos = coalesce(array(select jsonb_array_elements_text(l -> 'pavimentos')), '{}'),
        inicio = novo_ini, termino = novo_fim, concluida = conc, ativa = true, ajuste = nullif(l ->> 'ajuste', ''), correcao = case when l ? 'correcao' then nullif(l -> 'correcao', 'null') else null end, versao = v,
        n_mudancas = atv.n_mudancas + case when (atv.inicio is distinct from novo_ini or atv.termino is distinct from novo_fim) and atv.ativa then 1 else 0 end,
        atualizado_em = now()
      where id = atv.id;
      nid := atv.id;
    else
      conc := coalesce((l ->> 'concluida')::boolean, false);
      insert into public.plan_atividades (obra, chave, grupo, atividade, local, equipe, servico, pavimentos, inicio, termino, concluida, ajuste, correcao, versao)
      values (p_obra, l ->> 'chave', l ->> 'grupo', l ->> 'atividade', l ->> 'local', l ->> 'equipe', nullif(l ->> 'servico', ''),
              coalesce(array(select jsonb_array_elements_text(l -> 'pavimentos')), '{}'), novo_ini, novo_fim, conc, nullif(l ->> 'ajuste', ''), case when l ? 'correcao' then nullif(l -> 'correcao', 'null') else null end, v)
      returning id into nid;
    end if;
    vistos := vistos || nid;
    insert into public.plan_hist (obra, atividade, versao, inicio, termino, concluida, ativa, ajuste)
    values (p_obra, nid, v, novo_ini, novo_fim, conc, true, nullif(l ->> 'ajuste', ''));
  end loop;
  insert into public.plan_hist (obra, atividade, versao, inicio, termino, concluida, ativa)
    select obra, id, v, inicio, termino, concluida, false from public.plan_atividades where obra = p_obra and ativa and not (id = any(vistos));
  update public.plan_atividades set ativa = false, atualizado_em = now() where obra = p_obra and ativa and not (id = any(vistos));
  perform public.plan_frentes(p_obra);
  return v;
end $$;

-- frentes: data prevista = 1º início planejado (ainda não concluído) de cada serviço × pavimento
create or replace function public.plan_frentes(p_obra text) returns void
language sql security definer set search_path = public as $$
  insert into public.frentes (obra, servico, pavimento, previsto, atualizado_em)
    select p_obra, a.servico, p.pav, min(coalesce(a.inicio, a.termino)), now()
    from public.plan_atividades a cross join lateral unnest(a.pavimentos) p(pav)
    where a.obra = p_obra and a.ativa and not a.concluida and a.servico is not null and coalesce(a.inicio, a.termino) is not null
    group by a.servico, p.pav
  on conflict (obra, servico, pavimento) do update set previsto = excluded.previsto, atualizado_em = now()
    where public.frentes.liberada_em is null and public.frentes.previsto is distinct from excluded.previsto
$$;
revoke all on function public.plan_frentes(text) from public, anon, authenticated;

-- marcar (ou desmarcar) uma atividade como concluída
create or replace function public.plan_concluir(p_id uuid, p_concluida boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a public.plan_atividades;
begin
  select * into a from public.plan_atividades where id = p_id;
  if not found then raise exception 'Atividade não encontrada.'; end if;
  if not public.plan_edita(a.obra) then raise exception 'Só a Engenharia altera o planejamento.' using errcode = '42501'; end if;
  update public.plan_atividades set concluida = p_concluida, concluida_app = p_concluida,
    concluida_em = case when p_concluida then now() end, concluida_por = case when p_concluida then lower(auth.jwt() ->> 'email') end, atualizado_em = now()
  where id = p_id;
  perform public.plan_frentes(a.obra);
end $$;

-- corrigir as datas de uma atividade (erro no PDF). p_inicio/p_termino null = sem data
create or replace function public.plan_corrigir(p_id uuid, p_inicio date, p_termino date) returns void
language plpgsql security definer set search_path = public as $$
declare a public.plan_atividades; orig jsonb;
begin
  select * into a from public.plan_atividades where id = p_id;
  if not found then raise exception 'Atividade não encontrada.'; end if;
  if not public.plan_edita(a.obra) then raise exception 'Só a Engenharia altera o planejamento.' using errcode = '42501'; end if;
  if p_inicio is not null and p_termino is not null and p_termino < p_inicio then raise exception 'O término não pode ser antes do início.'; end if;
  orig := coalesce(a.correcao, jsonb_build_object('pdf_inicio', a.inicio, 'pdf_termino', a.termino));
  update public.plan_atividades set inicio = p_inicio, termino = p_termino,
    correcao = jsonb_build_object('pdf_inicio', orig -> 'pdf_inicio', 'pdf_termino', orig -> 'pdf_termino', 'inicio', p_inicio, 'termino', p_termino),
    ajuste = 'Datas corrigidas no app (no PDF: ' || coalesce(to_char((orig ->> 'pdf_inicio')::date, 'DD/MM/YYYY'), '—') || ' → ' || coalesce(to_char((orig ->> 'pdf_termino')::date, 'DD/MM/YYYY'), '—') || ')',
    atualizado_em = now()
  where id = p_id;
  perform public.plan_frentes(a.obra);
end $$;

-- desfazer a última importação do médio prazo: as atividades voltam ao que eram na versão anterior
create or replace function public.plan_desfazer_mp(p_obra text) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid; ant uuid;
begin
  if not public.plan_edita(p_obra) then raise exception 'Só a Engenharia altera o planejamento.' using errcode = '42501'; end if;
  select id into v from public.plan_versoes where obra = p_obra and tipo = 'mp' order by criado_em desc limit 1;
  if v is null then raise exception 'Não há médio prazo importado.'; end if;
  select id into ant from public.plan_versoes where obra = p_obra and tipo = 'mp' and id <> v order by criado_em desc limit 1;
  -- criadas nesta versão: somem
  delete from public.plan_atividades a where a.obra = p_obra
    and not exists (select 1 from public.plan_hist h where h.atividade = a.id and h.versao <> v);
  -- as outras voltam ao estado da versão anterior
  if ant is not null then
    update public.plan_atividades a set inicio = h.inicio, termino = h.termino, ativa = h.ativa, versao = ant,
      concluida = h.concluida or a.concluida_app, ajuste = h.ajuste,
      n_mudancas = greatest(0, a.n_mudancas - case when (a.inicio is distinct from h.inicio or a.termino is distinct from h.termino) and h.ativa then 1 else 0 end),
      atualizado_em = now()
    from public.plan_hist h where h.atividade = a.id and h.versao = ant and a.obra = p_obra;
  end if;
  delete from public.plan_versoes where id = v;   -- o histórico desta versão vai junto
  perform public.plan_frentes(p_obra);
end $$;

-- excluir um PCP importado
create or replace function public.plan_excluir_pcp(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o text;
begin
  select obra into o from public.plan_versoes where id = p_id and tipo = 'pcp';
  if o is null then raise exception 'PCP não encontrado.'; end if;
  if not public.plan_edita(o) then raise exception 'Só a Engenharia altera o planejamento.' using errcode = '42501'; end if;
  delete from public.plan_versoes where id = p_id;
end $$;

-- zerar o planejamento da obra (as frentes e as modificações ficam; as datas previstas das frentes também)
create or replace function public.plan_zerar(p_obra text, p_ligacoes boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.plan_edita(p_obra) then raise exception 'Só a Engenharia altera o planejamento.' using errcode = '42501'; end if;
  delete from public.plan_versoes where obra = p_obra;
  delete from public.plan_atividades where obra = p_obra;
  if p_ligacoes then delete from public.plan_mapa where obra = p_obra; else delete from public.plan_mapa where obra = p_obra and tipo = 'aviso'; end if;
end $$;

-- trocar a ligação (serviço e/ou pavimentos) das atividades já importadas; null = não mexe
create or replace function public.plan_religar(p_obra text, p_ids uuid[], p_servico text, p_pavimentos text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.plan_edita(p_obra) then raise exception 'Só a Engenharia altera o planejamento.' using errcode = '42501'; end if;
  update public.plan_atividades set servico = case when p_servico is null then servico else nullif(p_servico, '') end,
    pavimentos = coalesce(p_pavimentos, pavimentos), atualizado_em = now()
  where obra = p_obra and id = any(p_ids);
  perform public.plan_frentes(p_obra);
end $$;

revoke all on function public.plan_concluir(uuid, boolean), public.plan_corrigir(uuid, date, date), public.plan_desfazer_mp(text), public.plan_excluir_pcp(uuid), public.plan_zerar(text, boolean), public.plan_religar(text, uuid[], text, text[]) from public, anon;
grant execute on function public.plan_concluir(uuid, boolean), public.plan_corrigir(uuid, date, date), public.plan_desfazer_mp(text), public.plan_excluir_pcp(uuid), public.plan_zerar(text, boolean), public.plan_religar(text, uuid[], text, text[]) to authenticated;
$p24$;
  update public.banco_versao set versao = 24, atualizado_em = now();
  raise notice 'Passo 24 aplicado: Planejamento (concluir, corrigir, desfazer e zerar)';
end $passo$;

-- =====================================================================
-- Passo 25: Conferências de serviço (FVQ) por voz
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 25 then return; end if;
  execute $p25$
-- uma conferência = uma ficha (modelo) num local; os itens e as respostas ficam em "itens"
create table if not exists public.fvq_conferencias (
  id          uuid primary key,
  obra        text not null references public.obras(id) on delete cascade,
  modelo      text not null,              -- id da ficha (ex.: fvq-030)
  modelo_nome text not null,
  pavimento   text not null,
  unidade     text,
  comodo      text,
  itens       jsonb not null default '[]',  -- [{id, txt, st: ok|nc|na|null, valor, unidade, desc, pend, pnum, lote, em}]
  resumo      jsonb not null default '{}',  -- {ok, nc, na, vz}
  status      text not null default 'andamento' check (status in ('andamento', 'concluida')),
  modo        text,                         -- voz | tela
  inicio      timestamptz not null default now(),
  fim         timestamptz,
  por         text,
  atualizado_em timestamptz not null default now()
);
create index if not exists fvq_conferencias_obra on public.fvq_conferencias (obra, inicio desc);
alter table public.fvq_conferencias enable row level security;

create or replace function public.fvq_ve(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() in ('admin', 'engenharia', 'consulta'), false)
$$;
create or replace function public.fvq_edita(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() in ('admin', 'engenharia'), false)
$$;
grant execute on function public.fvq_ve(text), public.fvq_edita(text) to authenticated;

drop policy if exists "ve fvq" on public.fvq_conferencias;
drop policy if exists "cria fvq" on public.fvq_conferencias;
drop policy if exists "edita fvq" on public.fvq_conferencias;
drop policy if exists "apaga fvq" on public.fvq_conferencias;
create policy "ve fvq" on public.fvq_conferencias for select to authenticated using (public.fvq_ve(obra));
create policy "cria fvq" on public.fvq_conferencias for insert to authenticated with check (public.fvq_edita(obra));
create policy "edita fvq" on public.fvq_conferencias for update to authenticated using (public.fvq_edita(obra)) with check (public.fvq_edita(obra));
create policy "apaga fvq" on public.fvq_conferencias for delete to authenticated using (public.fvq_edita(obra));

-- autoria e data (o aparelho não decide quem conferiu)
create or replace function public.fvq_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.por := lower(auth.jwt() ->> 'email'); else new.por := old.por; new.obra := old.obra; new.inicio := old.inicio; end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists fvq_ao_gravar on public.fvq_conferencias;
create trigger fvq_ao_gravar before insert or update on public.fvq_conferencias for each row execute function public.fvq_ao_gravar();
$p25$;
  update public.banco_versao set versao = 25, atualizado_em = now();
  raise notice 'Passo 25 aplicado: Conferências de serviço (FVQ)';
end $passo$;

-- =====================================================================
-- Passo 26: Fotos georreferenciadas (data, hora e local de cada foto)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 26 then return; end if;
  execute $p26$
-- quando e onde a foto foi tirada (a mesma informação vai marcada na foto e no arquivo)
alter table public.pendencia_fotos add column if not exists tirada_em timestamptz;
alter table public.pendencia_fotos add column if not exists lat       double precision;
alter table public.pendencia_fotos add column if not exists lng       double precision;
alter table public.pendencia_fotos add column if not exists precisao  real;
alter table public.pendencia_fotos add column if not exists endereco  text;
$p26$;
  update public.banco_versao set versao = 26, atualizado_em = now();
  raise notice 'Passo 26 aplicado: fotos georreferenciadas';
end $passo$;

-- =====================================================================
-- Passo 27: Cerâmicas: entrega por etapa (piso e parede)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 27 then return; end if;
  execute $p27$
-- o piso é assentado antes (e cura) e a parede depois: cada entrega diz para qual etapa foi
-- (vazio = banheiro completo, como as entregas antigas)
alter table public.cer_movs add column if not exists etapa text;
alter table public.cer_movs drop constraint if exists cer_movs_etapa;
alter table public.cer_movs add constraint cer_movs_etapa check (etapa is null or etapa in ('piso', 'parede'));
$p27$;
  update public.banco_versao set versao = 27, atualizado_em = now();
  raise notice 'Passo 27 aplicado: entrega de cerâmica por etapa (piso e parede)';
end $passo$;

-- =====================================================================
-- Passo 28: Aviso das 8h só em dia útil (segunda a sexta, fora feriados)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 28 then return; end if;
  execute $p28$
-- feriados a mais (emendas, recesso, feriado municipal de outra cidade...): insira aqui
--   insert into public.feriados (data, nome) values ('2026-12-24', 'Véspera de Natal (recesso)');
create table if not exists public.feriados (
  data date primary key,
  nome text not null
);
alter table public.feriados enable row level security;
drop policy if exists "ve feriados" on public.feriados;
drop policy if exists "admin feriados" on public.feriados;
create policy "ve feriados" on public.feriados for select to authenticated using (true);
create policy "admin feriados" on public.feriados for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- domingo de Páscoa (cálculo gregoriano)
create or replace function public.pascoa(p_ano int) returns date
language plpgsql immutable as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int; mes int; dia int;
begin
  a := p_ano % 19; b := p_ano / 100; c := p_ano % 100; d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - d - g + 15) % 30; i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7; m := (a + 11 * h + 22 * l) / 451;
  mes := (h + l - 7 * m + 114) / 31; dia := ((h + l - 7 * m + 114) % 31) + 1;
  return make_date(p_ano, mes, dia);
end $$;

-- nome do feriado (nacional, Rio Grande do Sul, Porto Alegre, Carnaval, Paixão, Corpus Christi ou da tabela), ou null
create or replace function public.feriado(p_dia date) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nome from public.feriados where data = p_dia),
    case to_char(p_dia, 'MM-DD')
      when '01-01' then 'Confraternização Universal' when '02-02' then 'Nossa Senhora dos Navegantes (Porto Alegre)'
      when '04-21' then 'Tiradentes' when '05-01' then 'Dia do Trabalho' when '09-07' then 'Independência'
      when '09-20' then 'Revolução Farroupilha (RS)' when '10-12' then 'Nossa Senhora Aparecida' when '11-02' then 'Finados'
      when '11-15' then 'Proclamação da República' when '11-20' then 'Consciência Negra' when '12-25' then 'Natal' end,
    case p_dia - public.pascoa(extract(year from p_dia)::int)
      when -48 then 'Carnaval' when -47 then 'Carnaval' when -2 then 'Sexta-feira Santa' when 60 then 'Corpus Christi' end)
$$;
create or replace function public.dia_util(p_dia date) returns boolean
language sql stable security definer set search_path = public as $$
  select extract(isodow from p_dia) between 1 and 5 and public.feriado(p_dia) is null
$$;
grant execute on function public.feriado(date), public.dia_util(date) to authenticated;

-- o aviso das 8h (vencidas e resumo) só sai em dia útil, no horário de Brasília
create or replace function public.push_diario() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dia_util((now() at time zone 'America/Sao_Paulo')::date) then return; end if;
  perform public.push_chamar(jsonb_build_object('tipo', 'diario'));
end $$;
revoke all on function public.push_diario() from public, anon, authenticated;
do $$ begin perform cron.unschedule('pendencias-diario'); exception when others then null; end $$;
select cron.schedule('pendencias-diario', '0 11 * * 1-5', 'select public.push_diario()');
$p28$;
  update public.banco_versao set versao = 28, atualizado_em = now();
  raise notice 'Passo 28 aplicado: aviso das 8h só em dia útil';
end $passo$;

-- =====================================================================
-- Passo 29: Cerâmicas: corrigir entrega incluindo outros locais
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 29 then return; end if;
  execute $p29$
create or replace function public.cer_mov_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare s int; pc int; outra record; v_em timestamptz; v_por text;
begin
  perform 1 from public.cer_pallets where id = new.pallet for update;
  select obra into new.obra from public.cer_pallets where id = new.pallet;
  if new.tipo <> 'ajuste' and new.pecas <= 0 then raise exception 'Informe a quantidade.'; end if;
  if tg_op = 'INSERT' then
    new.por := lower(coalesce(auth.jwt() ->> 'email', new.por)); new.em := now();
    -- local incluído numa entrega já feita (correção da Engenharia): fica com a data e a pessoa da entrega
    if new.entrega is not null and coalesce(public.perfil_atual() in ('admin', 'engenharia'), false) then
      select em, por into v_em, v_por from public.cer_movs where entrega = new.entrega and id <> new.id order by em limit 1;
      if found then new.em := v_em; new.por := v_por; end if;
    end if;
    s := public.cer_saldo(new.pallet);
  else
    new.por := old.por; new.em := old.em;
    s := public.cer_saldo(new.pallet) + case when old.tipo in ('entrega', 'quebra') then old.pecas else -old.pecas end;
  end if;
  if (new.tipo in ('entrega', 'quebra') and new.pecas > s) or (new.tipo = 'ajuste' and s + new.pecas < 0) then
    select pr.pecas_cx into pc from public.cer_pallets pl join public.cer_produtos pr on pr.id = pl.produto where pl.id = new.pallet;
    raise exception 'O pallet tem só % caixa(s)% no saldo.', s / pc, case when s % pc > 0 then ' e ' || (s % pc) || ' peça(s)' else '' end;
  end if;
  -- uma partida por andar: outra tonalidade/tamanho/lote do mesmo produto não entra
  -- (só a Engenharia libera, com justificativa)
  new.excecao := nullif(trim(coalesce(new.excecao, '')), '');
  if new.tipo = 'entrega' and new.pavimento is not null then
    select * into outra from public.cer_outras_partidas(new.obra, new.pavimento, new.pallet, case when tg_op = 'UPDATE' then old.id end) limit 1;
    if found then
      if new.excecao is null or not coalesce(public.perfil_atual() in ('admin', 'engenharia'), false) then
        raise exception 'O % já recebeu outra partida deste produto (TON % · TAM % · Lote %). Não é permitido misturar partidas no mesmo andar.',
          new.pavimento, coalesce(outra.tonalidade, '—'), coalesce(outra.tamanho, '—'), coalesce(outra.lote, '—');
      end if;
    else
      new.excecao := null;
    end if;
  else
    new.excecao := null;
  end if;
  if new.funcionario is not null and coalesce(new.funcionario_nome, '') = '' then
    select nome into new.funcionario_nome from public.pend_funcionarios where id = new.funcionario;
  end if;
  return new;
end $$;
$p29$;
  update public.banco_versao set versao = 29, atualizado_em = now();
  raise notice 'Passo 29 aplicado: correção de entregas de cerâmica com mais locais';
end $passo$;

-- =====================================================================
-- Passo 30: Reinspeção de pendências (continua ou resolvida, com fotos e data)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 30 then return; end if;
  execute $p30$
-- foto da reinspeção: como estava no dia (a pendência continua)
alter table public.pendencia_fotos drop constraint if exists pendencia_fotos_tipo_check;
alter table public.pendencia_fotos add constraint pendencia_fotos_tipo_check check (tipo in ('antes', 'depois', 'reinspecao'));

-- reinspeção: quem fecha a pendência (Engenharia, ou Segurança nas de segurança) volta ao local
--   continua: fica em aberto (se estava "corrigida", volta para "aberta"); pode ganhar prazo novo
--   resolvida: fecha
create or replace function public.pendencia_reinspecionar(p_id uuid, p_resultado text, p_comentario text default null, p_prazo date default null)
returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias; eu text := lower(auth.jwt() ->> 'email'); novo text;
begin
  select * into p from public.pendencias where id = p_id and excluida_em is null for update;
  if not found then raise exception 'Pendência não encontrada.'; end if;
  if not public.pend_decide(p.obra, p.seguranca) then
    raise exception '%', case when p.seguranca then 'Quem reinspeciona esta pendência é a Segurança do Trabalho.' else 'Quem reinspeciona é a Engenharia.' end using errcode = '42501';
  end if;
  if p.status not in ('aberta', 'em_correcao', 'corrigida') then raise exception 'Só dá para reinspecionar pendência em aberto, em correção ou corrigida.'; end if;
  if p_resultado not in ('continua', 'resolvida') then raise exception 'Resultado inválido.'; end if;
  novo := case when p_resultado = 'resolvida' then 'fechada' when p.status = 'corrigida' then 'aberta' else p.status end;
  insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
  values (p_id, eu, 'reinspecao', p.status, p_resultado, nullif(trim(coalesce(p_comentario, '')), ''));
  if novo <> p.status then
    perform set_config('app.mudanca_status', '1', true);
    update public.pendencias set status = novo where id = p_id;
    perform set_config('app.mudanca_status', '', true);
    insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
    values (p_id, eu, 'status', p.status, novo, case when novo = 'fechada' then 'Resolvida na reinspeção' else 'Continua pendente na reinspeção' end);
  end if;
  if p_resultado = 'continua' and p_prazo is not null and p_prazo is distinct from p.prazo then
    perform set_config('app.renomeando', '1', true);   -- prazo novo sem gerar "editou os dados"
    update public.pendencias set prazo = p_prazo where id = p_id;
    perform set_config('app.renomeando', '', true);
  end if;
end $$;
grant execute on function public.pendencia_reinspecionar(uuid, text, text, date) to authenticated;
$p30$;
  update public.banco_versao set versao = 30, atualizado_em = now();
  raise notice 'Passo 30 aplicado: reinspeção de pendências';
end $passo$;

-- =====================================================================
-- Passo 31: Conferências (FVQ) só para o Administrador
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 31 then return; end if;
  execute $p31$
create or replace function public.fvq_ve(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() = 'admin', false)
$$;
create or replace function public.fvq_edita(p_obra text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.obra_ok(p_obra) and coalesce(public.perfil_atual() = 'admin', false)
$$;
$p31$;
  update public.banco_versao set versao = 31, atualizado_em = now();
  raise notice 'Passo 31 aplicado: conferências só para o Administrador';
end $passo$;

-- =====================================================================
-- Passo 32: unificar modificações do mesmo apartamento (de quando só dava
-- para marcar um cômodo). A primeira fica, as outras são apagadas; a ciência
-- de um serviço só continua valendo se a equipe já tinha dado ciência em
-- todas as modificações juntadas que tinham aquele serviço.
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 32 then return; end if;
  execute $p32$
create or replace function public.pers_unificar(p_manter uuid, p_juntar uuid[], p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare p public.personalizacoes; ids uuid[]; sv text; c public.pers_ciencias; falta boolean;
begin
  select * into p from public.personalizacoes where id = p_manter for update;
  if not found then raise exception 'Modificação não encontrada.'; end if;
  if not public.pers_edita(p.obra) then raise exception 'Só a Engenharia unifica modificações.' using errcode = '42501'; end if;
  p_juntar := array(select distinct x from unnest(coalesce(p_juntar, '{}')) x where x <> p_manter);
  if cardinality(p_juntar) = 0 then raise exception 'Escolha ao menos uma modificação para juntar.'; end if;
  if (select count(*) from public.personalizacoes where id = any(p_juntar) and obra = p.obra and pavimento = p.pavimento
        and unidade = p.unidade and status = p.status) <> cardinality(p_juntar) then
    raise exception 'Só dá para unificar modificações do mesmo apartamento e na mesma situação.'; end if;
  if jsonb_typeof(p_dados -> 'itens') <> 'array' or jsonb_array_length(p_dados -> 'itens') = 0 then raise exception 'A modificação precisa de ao menos um serviço.'; end if;
  if nullif(trim(coalesce(p_dados ->> 'titulo', '')), '') is null then raise exception 'Falta o título.'; end if;
  ids := p_manter || p_juntar;

  -- ciências: por serviço da modificação unificada
  for sv in select distinct i ->> 'servico' from jsonb_array_elements(p_dados -> 'itens') i loop
    select exists (select 1 from public.personalizacoes x where x.id = any(ids)
        and exists (select 1 from jsonb_array_elements(x.itens) i where i ->> 'servico' = sv)
        and not exists (select 1 from public.pers_ciencias k where k.personalizacao = x.id and k.servico = sv)) into falta;
    if falta then
      delete from public.pers_ciencias where personalizacao = p_manter and servico = sv;
    elsif not exists (select 1 from public.pers_ciencias where personalizacao = p_manter and servico = sv) then
      select * into c from public.pers_ciencias where personalizacao = any(p_juntar) and servico = sv order by em desc limit 1;
      if found then insert into public.pers_ciencias (personalizacao, servico, por, em, obs) values (p_manter, sv, c.por, c.em, c.obs); end if;
    end if;
  end loop;
  delete from public.pers_ciencias where personalizacao = p_manter
    and servico not in (select i ->> 'servico' from jsonb_array_elements(p_dados -> 'itens') i);

  update public.personalizacoes set
    comodo = nullif(trim(coalesce(p_dados ->> 'comodo', '')), ''),
    titulo = trim(p_dados ->> 'titulo'),
    descricao = nullif(trim(coalesce(p_dados ->> 'descricao', '')), ''),
    solicitante = nullif(trim(coalesce(p_dados ->> 'solicitante', '')), ''),
    itens = p_dados -> 'itens',
    arquivos = coalesce(p_dados -> 'arquivos', '[]')
  where id = p_manter;
  delete from public.personalizacoes where id = any(p_juntar);
end $$;
grant execute on function public.pers_unificar(uuid, uuid[], jsonb) to authenticated;
$p32$;
  update public.banco_versao set versao = 32, atualizado_em = now();
  raise notice 'Passo 32 aplicado: unificar modificações';
end $passo$;

-- =====================================================================
-- Passo 33: As-built de instalações por apartamento (painel "asbuilt:<obra>").
-- Administrador e Engenharia preparam o gabarito e editam; Campo registra os
-- desvios medidos; Consulta só vê. Os gabaritos (JSON) ficam em asbuilt/<obra>/…
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 33 then return; end if;
  execute $p33$
create or replace function public.ferramenta_ok(p_ferr text, p_editar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case public.perfil_atual()
    when 'admin'      then true
    when 'engenharia' then true
    when 'seguranca'  then p_ferr = 'risco'
    when 'campo'      then p_ferr = 'asbuilt'
    when 'consulta'   then not p_editar and p_ferr in ('risco', 'concretagem', 'fachada', 'asbuilt')
    else false end, false)
$$;
create or replace function public.arquivo_ok(p_nome text, p_editar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when split_part(p_nome, '/', 1) in ('risco', 'concretagem', 'fachada', 'asbuilt')
      then public.painel_ok(split_part(p_nome, '/', 1) || ':' || split_part(p_nome, '/', 2), p_editar)
    when split_part(p_nome, '/', 1) = 'obras'
      then public.obra_ok(split_part(p_nome, '/', 2))
           and coalesce(public.perfil_atual() in ('admin', 'engenharia', 'seguranca') or (not p_editar and public.perfil_atual() is not null), false)
    when p_nome like 'pendencias/%/plantas/%'
      then public.obra_ok(split_part(p_nome, '/', 2))
           and (not p_editar or public.ferramenta_ok('risco', true))
    when split_part(p_nome, '/', 1) = 'pendencias'
      then public.pend_visivel_id(split_part(p_nome, '/', 3))
           and (not p_editar or coalesce(public.perfil_atual() <> 'consulta', false))
    when split_part(p_nome, '/', 1) = 'personalizacoes'
      then case when p_editar then public.pers_edita(split_part(p_nome, '/', 2))
                else public.pers_edita(split_part(p_nome, '/', 2)) or public.pers_visivel_id(split_part(p_nome, '/', 3)) end
    when split_part(p_nome, '/', 1) = 'ceramicas'
      then case when p_editar then public.cer_estoque(split_part(p_nome, '/', 2)) else public.cer_ve(split_part(p_nome, '/', 2)) end
    when split_part(p_nome, '/', 1) = 'almoxarifado'
      then case when p_editar then public.alm_estoque(split_part(p_nome, '/', 2)) else public.alm_ve(split_part(p_nome, '/', 2)) end
    when split_part(p_nome, '/', 1) = 'planejamento'
      then case when p_editar then public.plan_edita(split_part(p_nome, '/', 2)) else public.plan_ve(split_part(p_nome, '/', 2)) end
    else false end
$$;
$p33$;
  update public.banco_versao set versao = 33, atualizado_em = now();
  raise notice 'Passo 33 aplicado: As-built';
end $passo$;

-- =====================================================================
-- Passo 34: correção do histórico das pendências pelo administrador.
-- Apaga um registro lançado por engano (reinspeção, reabertura, comentário…)
-- e fotos erradas; pode voltar a situação para como estava antes do registro.
-- Cada correção fica anotada (acao 'ajuste'), visível no modo de correção.
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 34 then return; end if;
  execute $p34$
create or replace function public.pendencia_apagar_evento(p_evento bigint, p_reverter boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
declare e public.pendencia_eventos; st public.pendencia_eventos; p public.pendencias;
        eu text := lower(auth.jwt() ->> 'email'); volta text; txt text;
begin
  if not public.eh_admin() then raise exception 'Só o administrador corrige o histórico.' using errcode = '42501'; end if;
  select * into e from public.pendencia_eventos where id = p_evento;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if e.acao = 'criada' then raise exception 'O registro de criação não pode ser apagado (exclua a pendência).'; end if;
  select * into p from public.pendencias where id = e.pendencia for update;
  delete from public.pendencia_eventos where id = e.id;
  if e.acao = 'reinspecao' then
    -- a mudança de status que a reinspeção gerou vai junto
    select * into st from public.pendencia_eventos
     where pendencia = e.pendencia and acao = 'status' and em between e.em and e.em + interval '10 seconds'
       and comentario in ('Resolvida na reinspeção', 'Continua pendente na reinspeção')
     order by em limit 1;
    if found then delete from public.pendencia_eventos where id = st.id; if p.status = st.para then volta := st.de; end if; end if;
    txt := 'reinspeção (' || coalesce(e.para, '') || ') de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  elsif e.acao = 'status' then
    if p.status = e.para then volta := e.de; end if;
    txt := 'mudança de status (' || coalesce(e.de, '') || ' → ' || coalesce(e.para, '') || ') de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  else
    txt := e.acao || ' de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  end if;
  if coalesce(e.comentario, '') <> '' then txt := txt || ': “' || left(e.comentario, 120) || '”'; end if;
  if p_reverter and volta is not null and volta <> p.status then
    perform set_config('app.mudanca_status', '1', true);
    update public.pendencias set status = volta where id = p.id;
    perform set_config('app.mudanca_status', '', true);
    txt := txt || '; situação voltou para ' || volta;
  else volta := null;
  end if;
  insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
  values (e.pendencia, eu, 'ajuste', e.acao, volta, 'Removeu do histórico: ' || txt);
  return volta;
end $$;
grant execute on function public.pendencia_apagar_evento(bigint, boolean) to authenticated;

create or replace function public.pendencia_apagar_foto(p_foto uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare f public.pendencia_fotos; eu text := lower(auth.jwt() ->> 'email');
begin
  if not public.eh_admin() then raise exception 'Só o administrador corrige o histórico.' using errcode = '42501'; end if;
  select * into f from public.pendencia_fotos where id = p_foto;
  if not found then return null; end if;
  delete from public.pendencia_fotos where id = f.id;
  delete from public.pendencia_eventos where id = (select id from public.pendencia_eventos
    where pendencia = f.pendencia and acao = 'foto' and para = f.tipo and em = f.criado_em order by id limit 1);
  insert into public.pendencia_eventos (pendencia, por, acao, de, comentario)
  values (f.pendencia, eu, 'ajuste', 'foto', 'Removeu do histórico: foto (' || f.tipo || ') de ' || to_char(f.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'));
  return f.caminho;
end $$;
grant execute on function public.pendencia_apagar_foto(uuid) to authenticated;
$p34$;
  update public.banco_versao set versao = 34, atualizado_em = now();
  raise notice 'Passo 34 aplicado: correção do histórico das pendências';
end $passo$;

-- =====================================================================
-- Passo 35: o administrador corrige o texto de um registro do histórico
-- (comentário da reinspeção, motivo da reabertura, comentário).
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 35 then return; end if;
  execute $p35$
create or replace function public.pendencia_editar_evento(p_evento bigint, p_comentario text)
returns void
language plpgsql security definer set search_path = public as $$
declare e public.pendencia_eventos; eu text := lower(auth.jwt() ->> 'email');
begin
  if not public.eh_admin() then raise exception 'Só o administrador corrige o histórico.' using errcode = '42501'; end if;
  select * into e from public.pendencia_eventos where id = p_evento;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if e.acao not in ('comentario', 'status', 'reinspecao') then raise exception 'Este registro não tem texto para editar.'; end if;
  if e.acao = 'comentario' and coalesce(trim(p_comentario), '') = '' then raise exception 'O comentário não pode ficar vazio (apague o registro).'; end if;
  update public.pendencia_eventos set comentario = nullif(trim(coalesce(p_comentario, '')), '') where id = e.id;
  insert into public.pendencia_eventos (pendencia, por, acao, de, comentario)
  values (e.pendencia, eu, 'ajuste', e.acao, 'Alterou o texto de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
          || ': antes “' || left(coalesce(e.comentario, ''), 120) || '”');
end $$;
grant execute on function public.pendencia_editar_evento(bigint, text) to authenticated;
$p35$;
  update public.banco_versao set versao = 35, atualizado_em = now();
  raise notice 'Passo 35 aplicado: editar texto do histórico das pendências';
end $passo$;

-- =====================================================================
-- Passo 36: "Fechada sem correção" — a pendência é encerrada sabendo que não
-- vai ser corrigida (ex.: esquadro/planicidade aceitos). Fica fechada, com a
-- marca sem_correcao e o motivo no histórico. Reabrir tira a marca.
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 36 then return; end if;
  execute $p36$
alter table public.pendencias add column if not exists sem_correcao boolean not null default false;
-- a marca só muda pelas funções; fora de "fechada" ela não vale
create or replace function public.pend_sem_correcao_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sem_correcao is distinct from old.sem_correcao and coalesce(current_setting('app.mudanca_status', true), '') <> '1' then
    new.sem_correcao := old.sem_correcao;
  end if;
  if new.status <> 'fechada' then new.sem_correcao := false; end if;
  return new;
end $$;
drop trigger if exists pend_sem_correcao_guarda on public.pendencias;
create trigger pend_sem_correcao_guarda before update on public.pendencias for each row execute function public.pend_sem_correcao_guarda();

create or replace function public.pendencia_fechar_sem_correcao(p_id uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias; eu text := lower(auth.jwt() ->> 'email');
begin
  select * into p from public.pendencias where id = p_id and excluida_em is null for update;
  if not found then raise exception 'Pendência não encontrada.'; end if;
  if not public.pend_decide(p.obra, p.seguranca) then
    raise exception '%', case when p.seguranca then 'Só a Segurança do Trabalho fecha esta pendência.' else 'Só a Engenharia fecha a pendência.' end using errcode = '42501';
  end if;
  if p.status not in ('aberta', 'em_correcao', 'corrigida') then raise exception 'Só dá para fechar sem correção pendência em aberto, em correção ou corrigida.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva a justificativa da aceitação.'; end if;
  perform set_config('app.mudanca_status', '1', true);
  update public.pendencias set status = 'fechada', sem_correcao = true where id = p_id;
  perform set_config('app.mudanca_status', '', true);
  insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
  values (p_id, eu, 'status', p.status, 'sem_correcao', trim(p_motivo));
end $$;
grant execute on function public.pendencia_fechar_sem_correcao(uuid, text) to authenticated;

-- reinspeção: além de continua/resolvida, "sem_correcao" (fica assim; fecha sem correção)
create or replace function public.pendencia_reinspecionar(p_id uuid, p_resultado text, p_comentario text default null, p_prazo date default null)
returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias; eu text := lower(auth.jwt() ->> 'email'); novo text;
begin
  select * into p from public.pendencias where id = p_id and excluida_em is null for update;
  if not found then raise exception 'Pendência não encontrada.'; end if;
  if not public.pend_decide(p.obra, p.seguranca) then
    raise exception '%', case when p.seguranca then 'Quem reinspeciona esta pendência é a Segurança do Trabalho.' else 'Quem reinspeciona é a Engenharia.' end using errcode = '42501';
  end if;
  if p.status not in ('aberta', 'em_correcao', 'corrigida') then raise exception 'Só dá para reinspecionar pendência em aberto, em correção ou corrigida.'; end if;
  if p_resultado not in ('continua', 'resolvida', 'sem_correcao') then raise exception 'Resultado inválido.'; end if;
  if p_resultado = 'sem_correcao' and coalesce(trim(p_comentario), '') = '' then raise exception 'Escreva a justificativa da aceitação.'; end if;
  novo := case when p_resultado in ('resolvida', 'sem_correcao') then 'fechada' when p.status = 'corrigida' then 'aberta' else p.status end;
  insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
  values (p_id, eu, 'reinspecao', p.status, p_resultado, nullif(trim(coalesce(p_comentario, '')), ''));
  if novo <> p.status then
    perform set_config('app.mudanca_status', '1', true);
    update public.pendencias set status = novo, sem_correcao = (p_resultado = 'sem_correcao') where id = p_id;
    perform set_config('app.mudanca_status', '', true);
    insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
    values (p_id, eu, 'status', p.status, case when p_resultado = 'sem_correcao' then 'sem_correcao' else novo end,
            case when p_resultado = 'sem_correcao' then 'Fechada sem correção na reinspeção' when novo = 'fechada' then 'Resolvida na reinspeção' else 'Continua pendente na reinspeção' end);
  end if;
  if p_resultado = 'continua' and p_prazo is not null and p_prazo is distinct from p.prazo then
    perform set_config('app.renomeando', '1', true);
    update public.pendencias set prazo = p_prazo where id = p_id;
    perform set_config('app.renomeando', '', true);
  end if;
end $$;
grant execute on function public.pendencia_reinspecionar(uuid, text, text, date) to authenticated;

-- apagar do histórico: entende o "sem correção" (status 'sem_correcao' = fechada com a marca)
create or replace function public.pendencia_apagar_evento(p_evento bigint, p_reverter boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
declare e public.pendencia_eventos; st public.pendencia_eventos; p public.pendencias;
        eu text := lower(auth.jwt() ->> 'email'); volta text; txt text;
begin
  if not public.eh_admin() then raise exception 'Só o administrador corrige o histórico.' using errcode = '42501'; end if;
  select * into e from public.pendencia_eventos where id = p_evento;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if e.acao = 'criada' then raise exception 'O registro de criação não pode ser apagado (exclua a pendência).'; end if;
  select * into p from public.pendencias where id = e.pendencia for update;
  delete from public.pendencia_eventos where id = e.id;
  if e.acao = 'reinspecao' then
    -- a mudança de status que a reinspeção gerou vai junto
    select * into st from public.pendencia_eventos
     where pendencia = e.pendencia and acao = 'status' and em between e.em and e.em + interval '10 seconds'
       and comentario like '%na reinspeção'
     order by em limit 1;
    if found then delete from public.pendencia_eventos where id = st.id; if p.status = (case when st.para = 'sem_correcao' then 'fechada' else st.para end) then volta := st.de; end if; end if;
    txt := 'reinspeção (' || coalesce(e.para, '') || ') de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  elsif e.acao = 'status' then
    if p.status = (case when e.para = 'sem_correcao' then 'fechada' else e.para end) then volta := e.de; end if;
    txt := 'mudança de status (' || coalesce(e.de, '') || ' → ' || coalesce(e.para, '') || ') de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  else
    txt := e.acao || ' de ' || to_char(e.em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI');
  end if;
  if coalesce(e.comentario, '') <> '' then txt := txt || ': “' || left(e.comentario, 120) || '”'; end if;
  if p_reverter and volta is not null and volta <> p.status then
    perform set_config('app.mudanca_status', '1', true);
    update public.pendencias set status = volta where id = p.id;
    perform set_config('app.mudanca_status', '', true);
    txt := txt || '; situação voltou para ' || volta;
  else volta := null;
  end if;
  insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
  values (e.pendencia, eu, 'ajuste', e.acao, volta, 'Removeu do histórico: ' || txt);
  return volta;
end $$;
grant execute on function public.pendencia_apagar_evento(bigint, boolean) to authenticated;
$p36$;
  update public.banco_versao set versao = 36, atualizado_em = now();
  raise notice 'Passo 36 aplicado: fechada sem correção';
end $passo$;

-- =====================================================================
-- Passo 37: Avisos só nos dias de trabalho (dias da semana escolhidos, fora feriados e recessos)
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 37 then return; end if;
  execute $p37$
-- dias da semana em que saem avisos (1 = segunda ... 7 = domingo); o administrador muda em Administração > Avisos
create table if not exists public.avisos_config (
  id int primary key default 1 check (id = 1),
  dias int[] not null default '{1,2,3,4,5}'
);
insert into public.avisos_config (id) values (1) on conflict (id) do nothing;
alter table public.avisos_config enable row level security;
drop policy if exists "ve avisos_config" on public.avisos_config;
drop policy if exists "admin avisos_config" on public.avisos_config;
create policy "ve avisos_config" on public.avisos_config for select to authenticated using (true);
create policy "admin avisos_config" on public.avisos_config for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- dia de aviso: dia da semana escolhido e sem feriado (os de Porto Alegre/RS/nacionais e os da tabela feriados: recessos, emendas)
create or replace function public.dia_de_aviso(p_dia date) returns boolean
language sql stable security definer set search_path = public as $$
  select extract(isodow from p_dia)::int = any(coalesce((select dias from public.avisos_config where id = 1), '{1,2,3,4,5}'))
     and public.feriado(p_dia) is null
$$;
grant execute on function public.dia_de_aviso(date) to authenticated;

-- todos os avisos (pendências, concretagem, fachadas, modificações e o das 8h) passam por aqui: fora de dia de aviso, nada sai
create or replace function public.push_chamar(p_corpo jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare c public.push_config;
begin
  if not public.dia_de_aviso((now() at time zone 'America/Sao_Paulo')::date) then return; end if;
  select * into c from public.push_config where id = 1;
  if c.funcao_url is null or coalesce(c.segredo, '') = '' then return; end if;
  perform net.http_post(
    url := c.funcao_url,
    body := p_corpo || jsonb_build_object('site', c.site_url),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-aviso-segredo', c.segredo),
    timeout_milliseconds := 5000);
exception when others then
  raise warning 'push_chamar: %', sqlerrm;
end $$;
revoke all on function public.push_chamar(jsonb) from public, anon, authenticated;

create or replace function public.push_diario() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.dia_de_aviso((now() at time zone 'America/Sao_Paulo')::date) then return; end if;
  perform public.push_chamar(jsonb_build_object('tipo', 'diario'));
end $$;
revoke all on function public.push_diario() from public, anon, authenticated;

-- feriados de um ano para a tela: os automáticos (calculados) e os da tabela (manual = true, dá para tirar)
create or replace function public.feriados_do_ano(p_ano int) returns table (data date, nome text, manual boolean)
language sql stable security definer set search_path = public as $$
  select d::date, public.feriado(d::date), exists (select 1 from public.feriados f where f.data = d::date)
  from generate_series(make_date(p_ano, 1, 1), make_date(p_ano, 12, 31), interval '1 day') d
  where public.feriado(d::date) is not null order by 1
$$;
grant execute on function public.feriados_do_ano(int) to authenticated;

-- recesso de fim de ano 2026/2027: sem avisos de 18/12/2026 a 03/01/2027 (a obra volta em 04/01/2027)
insert into public.feriados (data, nome)
select d::date, 'Recesso de fim de ano' from generate_series(date '2026-12-18', date '2027-01-03', interval '1 day') d
on conflict (data) do nothing;
$p37$;
  update public.banco_versao set versao = 37, atualizado_em = now();
  raise notice 'Passo 37 aplicado: avisos só nos dias de trabalho';
end $passo$;

-- =====================================================================
-- Passo 38: As-built é da Engenharia (e do Administrador): são eles que medem, cada um com o seu login.
-- O perfil Campo (pedreiro, servente) não usa; Consulta só vê.
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 38 then return; end if;
  execute $p38$
create or replace function public.ferramenta_ok(p_ferr text, p_editar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case public.perfil_atual()
    when 'admin'      then true
    when 'engenharia' then true
    when 'seguranca'  then p_ferr = 'risco'
    when 'consulta'   then not p_editar and p_ferr in ('risco', 'concretagem', 'fachada', 'asbuilt')
    else false end, false)
$$;
$p38$;
  update public.banco_versao set versao = 38, atualizado_em = now();
  raise notice 'Passo 38 aplicado: as-built só da Engenharia';
end $passo$;

-- =====================================================================
-- Passo 39: o as-built recomeça do zero (planta, modelo, medições e fotos), a pedido da Engenharia, com a versão nova.
-- O que havia vai para a lixeira (Administração): dá para restaurar por 30 dias; depois a limpeza apaga os registros e os arquivos.
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 39 then return; end if;
  execute $p39$
create or replace function public.admin_lixeira()
returns table (tipo text, id text, obra text, titulo text, excluida_em timestamptz, excluida_por text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_admin() then raise exception 'Só administradores.' using errcode = '42501'; end if;
  return query
    select 'obra'::text, o.id, o.id, o.nome, o.excluida_em, o.excluida_por from public.obras o where o.excluida_em is not null
    union all
    select 'pendencia'::text, p.id::text, p.obra, '#' || coalesce(p.numero::text, '?') || ' · ' || p.pavimento || ' · ' || p.tipo, p.excluida_em, p.excluida_por
    from public.pendencias p where p.excluida_em is not null
    union all
    select 'painel'::text, l.id::text, split_part(l.painel, ':', 2),
           case split_part(l.painel, ':', 1) when 'risco' then 'Mapa de Risco' when 'concretagem' then 'Mapa de Concretagem' when 'asbuilt' then 'As-built' else 'Mapa de Fachadas' end
             || ' resetado (' || jsonb_array_length(l.registros) || ' itens)', l.excluida_em, l.excluida_por
    from public.lixeira_paineis l
    order by 5 desc;
end $$;
$p39$;
  insert into public.lixeira_paineis (painel, registros, excluida_por)
    select r.painel, jsonb_agg(to_jsonb(r)), 'sistema' from public.registros r where r.painel like 'asbuilt:%' group by r.painel;
  insert into public.admin_log (por, alvo, acao, detalhe)
    select 'sistema', split_part(r.painel, ':', 2), 'lixeira', 'asbuilt: mapa resetado (' || count(*) || ' item(ns) na lixeira)' from public.registros r where r.painel like 'asbuilt:%' group by r.painel;
  delete from public.registros where painel like 'asbuilt:%';
  update public.banco_versao set versao = 39, atualizado_em = now();
  raise notice 'Passo 39 aplicado: as-built zerado (o anterior está na lixeira)';
end $passo$;

-- =====================================================================
-- Passo 40: correções da varredura. Pendência de segurança é da Segurança; modificação alterada avisa de novo; frente liberada
-- olha pendência e modificação em aprovação; saldo não fica negativo; quem perde o acesso para de receber avisos.
-- =====================================================================
do $passo$ begin
  if (select versao from public.banco_versao) >= 40 then return; end if;
  execute $p40$
-- ---------------------------------------------------------------------
-- 1. Pendências de segurança
-- ---------------------------------------------------------------------
create or replace function public.pend_ao_criar() returns trigger
language plpgsql security definer set search_path = public as $$
declare pf text := public.perfil_atual();
begin
  perform pg_advisory_xact_lock(hashtext('pend:' || new.obra));
  select coalesce(max(numero), 0) + 1 into new.numero from public.pendencias where obra = new.obra;
  new.criado_por := lower(auth.jwt() ->> 'email');
  new.atualizado_por := new.criado_por;
  if pf = 'seguranca' then new.seguranca := true; end if;
  -- a de segurança só nasce aberta pela Segurança ou pelo administrador
  new.status := case when pf = 'campo' or new.status = 'avaliacao' or (new.seguranca and pf not in ('admin', 'seguranca')) then 'avaliacao' else 'aberta' end;
  if new.criado_em is null or new.criado_em > now() then new.criado_em := now(); end if;
  new.atualizado_em := now();
  return new;
end $$;

create or replace function public.pend_ao_alterar() returns trigger
language plpgsql security definer set search_path = public as $$
declare pf text := public.perfil_atual(); eu text := lower(auth.jwt() ->> 'email');
begin
  if new.status is distinct from old.status and coalesce(current_setting('app.mudanca_status', true), '') <> '1' then
    raise exception 'Use os botões de status do painel para mudar o status.';
  end if;
  if new.excluida_em is distinct from old.excluida_em and pf is not null and not public.pend_decide(old.obra, old.seguranca) then
    raise exception 'Você não pode excluir esta pendência.' using errcode = '42501';
  end if;
  if new.seguranca is distinct from old.seguranca and pf not in ('admin', 'seguranca') then
    if old.seguranca then raise exception 'Só a Segurança do Trabalho tira a marca de segurança.' using errcode = '42501'; end if;
    if old.status = 'fechada' then raise exception 'Reabra a pendência antes de marcar como de segurança.'; end if;
    -- virou de segurança: quem avalia passa a ser a Segurança (o evento gera o aviso)
    if old.status <> 'avaliacao' then
      new.status := 'avaliacao';
      insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
      values (old.id, eu, 'status', old.status, 'avaliacao', 'Marcada como de segurança');
    end if;
  end if;
  new.numero := old.numero; new.obra := old.obra;
  new.criado_por := old.criado_por; new.criado_em := old.criado_em;
  new.atualizado_em := now(); new.atualizado_por := eu;
  return new;
end $$;

-- a Segurança entrega a pendência para a Engenharia. O comentário avisa quem passa a decidir
create or replace function public.pendencia_tirar_seguranca(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias;
begin
  select * into p from public.pendencias where id = p_id and excluida_em is null for update;
  if not found then raise exception 'Pendência não encontrada.'; end if;
  if not public.pend_decide(p.obra, true) then raise exception 'Só a Segurança do Trabalho tira a marca de segurança.' using errcode = '42501'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo.'; end if;
  if not p.seguranca then return; end if;
  update public.pendencias set seguranca = false where id = p_id;
  insert into public.pendencia_eventos (pendencia, por, acao, para, comentario)
  values (p_id, lower(auth.jwt() ->> 'email'), 'comentario', p.status, 'Deixou de ser de segurança: ' || left(trim(p_motivo), 1900));
end $$;
revoke all on function public.pendencia_tirar_seguranca(uuid, text) from public, anon;
grant execute on function public.pendencia_tirar_seguranca(uuid, text) to authenticated;

create or replace function public.pendencia_excluir(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias;
begin
  select * into p from public.pendencias where id = p_id;
  if not found then return; end if;
  if not public.pend_decide(p.obra, p.seguranca) then
    raise exception '%', case when p.seguranca then 'Só a Segurança do Trabalho exclui esta pendência.' else 'Você não pode excluir esta pendência.' end using errcode = '42501';
  end if;
  update public.pendencias set excluida_em = now(), excluida_por = lower(auth.jwt() ->> 'email') where id = p_id;
  insert into public.pendencia_eventos (pendencia, por, acao, comentario) values (p_id, lower(auth.jwt() ->> 'email'), 'excluida', 'enviada para a lixeira');
end $$;
-- apagar de vez: só a limpeza dos 30 dias (função "usuarios", com a chave do servidor)
drop policy if exists "apaga pendencias" on public.pendencias;

-- fotos e histórico: compara pelo número (usa o índice; comparando como texto, lia a tabela inteira para cada foto) e não mostra as da lixeira
create or replace function public.pend_visivel_id(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pendencias p
                 where p.id = case when p_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_id::uuid end
                   and p.excluida_em is null
                   and public.pend_ve(p.obra, p.seguranca, p.disciplina, p.status, p.criado_por))
$$;

-- reinspeção com código: o envio repetido (resposta perdida) não registra duas vezes
alter table public.pendencia_eventos add column if not exists codigo uuid;
create unique index if not exists pendencia_eventos_codigo on public.pendencia_eventos (codigo) where codigo is not null;
drop function if exists public.pendencia_reinspecionar(uuid, text, text, date);
create or replace function public.pendencia_reinspecionar(p_id uuid, p_resultado text, p_comentario text default null, p_prazo date default null, p_codigo uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias; eu text := lower(auth.jwt() ->> 'email'); novo text;
begin
  select * into p from public.pendencias where id = p_id and excluida_em is null for update;
  if not found then raise exception 'Pendência não encontrada.'; end if;
  if not public.pend_decide(p.obra, p.seguranca) then
    raise exception '%', case when p.seguranca then 'Quem reinspeciona esta pendência é a Segurança do Trabalho.' else 'Quem reinspeciona é a Engenharia.' end using errcode = '42501';
  end if;
  if exists (select 1 from public.pendencia_eventos where codigo = p_codigo and pendencia = p_id) then return; end if;
  if p.status not in ('aberta', 'em_correcao', 'corrigida') then raise exception 'Só dá para reinspecionar pendência em aberto, em correção ou corrigida.'; end if;
  if p_resultado not in ('continua', 'resolvida', 'sem_correcao') then raise exception 'Resultado inválido.'; end if;
  if p_resultado = 'sem_correcao' and coalesce(trim(p_comentario), '') = '' then raise exception 'Escreva a justificativa da aceitação.'; end if;
  novo := case when p_resultado in ('resolvida', 'sem_correcao') then 'fechada' when p.status = 'corrigida' then 'aberta' else p.status end;
  insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario, codigo)
  values (p_id, eu, 'reinspecao', p.status, p_resultado, nullif(trim(coalesce(p_comentario, '')), ''), p_codigo);
  if novo <> p.status then
    perform set_config('app.mudanca_status', '1', true);
    update public.pendencias set status = novo, sem_correcao = (p_resultado = 'sem_correcao') where id = p_id;
    perform set_config('app.mudanca_status', '', true);
    insert into public.pendencia_eventos (pendencia, por, acao, de, para, comentario)
    values (p_id, eu, 'status', p.status, case when p_resultado = 'sem_correcao' then 'sem_correcao' else novo end,
            case when p_resultado = 'sem_correcao' then 'Fechada sem correção na reinspeção' when novo = 'fechada' then 'Resolvida na reinspeção' else 'Continua pendente na reinspeção' end);
  end if;
  if p_resultado = 'continua' and p_prazo is not null and p_prazo is distinct from p.prazo then
    perform set_config('app.renomeando', '1', true);
    update public.pendencias set prazo = p_prazo where id = p_id;
    perform set_config('app.renomeando', '', true);
  end if;
end $$;
grant execute on function public.pendencia_reinspecionar(uuid, text, text, date, uuid) to authenticated;

-- comentário com código: igual
drop function if exists public.pendencia_comentar(uuid, text);
create or replace function public.pendencia_comentar(p_id uuid, p_texto text, p_codigo uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.pendencias;
begin
  select * into p from public.pendencias where id = p_id and excluida_em is null;
  if not found or not public.pend_ve(p.obra, p.seguranca, p.disciplina, p.status, p.criado_por)
     or coalesce(public.perfil_atual(), 'consulta') = 'consulta' then
    raise exception 'Você não pode comentar nesta pendência.' using errcode = '42501';
  end if;
  if coalesce(trim(p_texto), '') = '' then raise exception 'Escreva o comentário.'; end if;
  insert into public.pendencia_eventos (pendencia, por, acao, para, comentario, codigo)
  values (p_id, lower(auth.jwt() ->> 'email'), 'comentario', p.status, left(trim(p_texto), 2000), p_codigo)
  on conflict (codigo) where codigo is not null do nothing;
end $$;
revoke all on function public.pendencia_comentar(uuid, text, uuid) from public, anon;
grant execute on function public.pendencia_comentar(uuid, text, uuid) to authenticated;

-- "continua" na reinspeção também avisa (a função "notificar" junta: um aviso por andar e pessoa no dia)
create or replace function public.push_ao_evento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.acao in ('criada', 'status', 'comentario') or (new.acao = 'reinspecao' and new.para = 'continua') then
    perform public.push_chamar(jsonb_build_object('tipo', 'evento', 'evento', to_jsonb(new)));
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 2. Modificações: mudou, avisa de novo
-- ---------------------------------------------------------------------
alter table public.personalizacoes add column if not exists versao int not null default 1;
-- o que mudou em cada versão e as ciências que caíram: [{em, por, versao, acao, servicos, ciencias}]
alter table public.personalizacoes add column if not exists historico jsonb not null default '[]';
-- uma ciência por pessoa (era uma por serviço: a de um tirava o aviso dos outros). Para liberar, basta uma
alter table public.pers_ciencias drop constraint if exists pers_ciencias_personalizacao_servico_key;
create unique index if not exists pers_ciencias_pessoa on public.pers_ciencias (personalizacao, servico, por);

-- projetos da modificação (tudo o que não é foto), sem repetição e em ordem
create or replace function public.pers_projetos(p_arquivos jsonb) returns text[]
language sql immutable as $$ select array(select distinct a ->> 'caminho' from jsonb_array_elements(coalesce(p_arquivos, '[]')) a where coalesce(a ->> 'tipo', '') not like 'image/%' order by 1) $$;

-- serviços em que mudou o que a equipe tem de fazer (saiu = a equipe não tem mais nada ali; projeto = trocou, saiu ou entrou um projeto)
create or replace function public.pers_mudou(a public.personalizacoes, b public.personalizacoes)
returns table (servico text, oficio text, instrucao text, antes text, saiu boolean, projeto boolean)
language sql stable set search_path = public as $$
  with l as (  -- mudou de lugar: vale para todos os serviços (a ordem dos cômodos não conta)
    select a.pavimento is distinct from b.pavimento or a.unidade is distinct from b.unidade
      or array(select distinct trim(x) from unnest(string_to_array(a.comodo, ',')) x order by 1) is distinct from array(select distinct trim(x) from unnest(string_to_array(b.comodo, ',')) x order by 1) as lugar,
    public.pers_projetos(a.arquivos) <> public.pers_projetos(b.arquivos) as projeto),   -- idem: o projeto não diz de qual serviço é
  o as (select i ->> 'servico' sv, i ->> 'oficio' ofi, coalesce(nullif(trim(i ->> 'instrucao'), ''), concat_ws(E'\n', trim(a.titulo), nullif(trim(a.descricao), ''))) txt from jsonb_array_elements(a.itens) i),
  n as (select i ->> 'servico' sv, i ->> 'oficio' ofi, coalesce(nullif(trim(i ->> 'instrucao'), ''), concat_ws(E'\n', trim(b.titulo), nullif(trim(b.descricao), ''))) txt from jsonb_array_elements(b.itens) i)
  select n.sv, n.ofi, n.txt, o.txt, false, l.projeto from n cross join l left join o on o.sv = n.sv
   where l.lugar or l.projeto or o.sv is null or o.ofi is distinct from n.ofi or regexp_replace(o.txt, '\s+', ' ', 'g') <> regexp_replace(n.txt, '\s+', ' ', 'g')
  union all
  select o.sv, o.ofi, null, o.txt, true, false from o where not exists (select 1 from n where n.sv = o.sv and n.ofi is not distinct from o.ofi)
$$;
revoke all on function public.pers_mudou(public.personalizacoes, public.personalizacoes) from public, anon, authenticated;

create or replace function public.pers_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare mud jsonb := '[]'; cs jsonb := '[]'; ac text;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('pers:' || new.obra));
    select coalesce(max(numero), 0) + 1 into new.numero from public.personalizacoes where obra = new.obra;
    new.criado_por := lower(coalesce(auth.jwt() ->> 'email', new.criado_por)); new.criado_em := now();
    new.versao := 1; new.historico := '[]';
  else
    new.numero := old.numero; new.obra := old.obra; new.criado_por := old.criado_por; new.criado_em := old.criado_em;
    new.versao := old.versao; new.historico := old.historico;
    -- trocar o nome de um serviço ou ofício nas Listas não muda o que fazer
    if coalesce(current_setting('app.renomeando', true), '') <> '1' then
      if old.status <> 'solicitada' then select coalesce(jsonb_agg(to_jsonb(m)), '[]') into mud from public.pers_mudou(old, new) m; end if;
      ac := case when new.status = 'cancelada' and old.status <> 'cancelada' then 'cancelada' when old.status = 'cancelada' and new.status <> 'cancelada' then 'reativada'
                 when mud = '[]' then null when coalesce(current_setting('app.unificando', true), '') = '1' then 'unificada' else 'alterada' end;
      if mud <> '[]' then new.versao := old.versao + 1; end if;
      if ac is not null then
        if ac <> 'unificada' then   -- ao unificar, quem decide a ciência é pers_unificar
          with d as (delete from public.pers_ciencias c where c.personalizacao = old.id and (ac in ('cancelada', 'reativada') or c.servico in (select x ->> 'servico' from jsonb_array_elements(mud) x))
                     returning c.servico, c.por, c.em, c.obs)
          select coalesce(jsonb_agg(to_jsonb(d)), '[]') into cs from d;
        end if;
        new.historico := old.historico || jsonb_build_object('em', now(), 'por', lower(auth.jwt() ->> 'email'), 'versao', new.versao, 'acao', ac, 'servicos', mud, 'ciencias', cs);
      end if;
    end if;
  end if;
  new.atualizado_por := lower(coalesce(auth.jwt() ->> 'email', new.atualizado_por)); new.atualizado_em := now();
  return new;
end $$;

create or replace function public.push_pers() returns trigger
language plpgsql security definer set search_path = public as $$
declare h jsonb;
begin
  if new.status = 'aprovada' and (tg_op = 'INSERT' or old.status is distinct from 'aprovada') then
    perform public.push_chamar(jsonb_build_object('tipo', 'personalizacao', 'p', to_jsonb(new) - 'historico'));
  elsif tg_op = 'UPDATE' and new.historico is distinct from old.historico and new.status <> 'solicitada' and old.status <> 'solicitada' then
    h := new.historico -> -1;
    if h ->> 'acao' in ('alterada', 'cancelada') then
      perform public.push_chamar(jsonb_build_object('tipo', case h ->> 'acao' when 'cancelada' then 'pers_cancelada' else 'personalizacao' end,
        'p', to_jsonb(new) - 'historico', 'mudou', h -> 'servicos', 'leitores', (select coalesce(jsonb_agg(distinct c ->> 'por'), '[]') from jsonb_array_elements(h -> 'ciencias') c)));
    end if;
  end if;
  return null;
end $$;

create or replace function public.pers_ciente(p_id uuid, p_servico text, p_obs text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.personalizacoes; m public.membros; ok boolean;
begin
  select * into p from public.personalizacoes where id = p_id for share;   -- a ciência não entra no meio de uma alteração
  if not found then raise exception 'Personalização não encontrada.'; end if;
  if p.status <> 'aprovada' then raise exception 'Só dá para confirmar ciência de personalização aprovada.'; end if;
  if not exists (select 1 from jsonb_array_elements(p.itens) i where i ->> 'servico' = p_servico) then raise exception 'Este serviço não está na personalização.'; end if;
  select * into m from public.membros where lower(email) = lower(auth.jwt() ->> 'email');
  ok := public.pers_edita(p.obra) or (public.obra_ok(p.obra) and m.perfil in ('campo', 'seguranca')
        and exists (select 1 from jsonb_array_elements(p.itens) i where i ->> 'servico' = p_servico and i ->> 'oficio' = any(m.disciplinas)));
  if not ok then raise exception 'Você não é da equipe deste serviço.' using errcode = '42501'; end if;
  insert into public.pers_ciencias (personalizacao, servico, por, obs)
  values (p_id, p_servico, lower(auth.jwt() ->> 'email'), nullif(trim(coalesce(p_obs, '')), ''))
  on conflict (personalizacao, servico, por) do nothing;
end $$;

-- unificar: igual ao passo 32, com as ciências de todas as pessoas e sem derrubar as que valem
create or replace function public.pers_unificar(p_manter uuid, p_juntar uuid[], p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare p public.personalizacoes; ids uuid[]; sv text; falta boolean;
begin
  select * into p from public.personalizacoes where id = p_manter for update;
  if not found then raise exception 'Modificação não encontrada.'; end if;
  if not public.pers_edita(p.obra) then raise exception 'Só a Engenharia unifica modificações.' using errcode = '42501'; end if;
  p_juntar := array(select distinct x from unnest(coalesce(p_juntar, '{}')) x where x <> p_manter);
  if cardinality(p_juntar) = 0 then raise exception 'Escolha ao menos uma modificação para juntar.'; end if;
  if (select count(*) from public.personalizacoes where id = any(p_juntar) and obra = p.obra and pavimento = p.pavimento
        and unidade = p.unidade and status = p.status) <> cardinality(p_juntar) then
    raise exception 'Só dá para unificar modificações do mesmo apartamento e na mesma situação.'; end if;
  if jsonb_typeof(p_dados -> 'itens') <> 'array' or jsonb_array_length(p_dados -> 'itens') = 0 then raise exception 'A modificação precisa de ao menos um serviço.'; end if;
  if nullif(trim(coalesce(p_dados ->> 'titulo', '')), '') is null then raise exception 'Falta o título.'; end if;
  ids := p_manter || p_juntar;

  -- ciências: por serviço da modificação unificada
  for sv in select distinct i ->> 'servico' from jsonb_array_elements(p_dados -> 'itens') i loop
    select exists (select 1 from public.personalizacoes x where x.id = any(ids)
        and exists (select 1 from jsonb_array_elements(x.itens) i where i ->> 'servico' = sv)
        and not exists (select 1 from public.pers_ciencias k where k.personalizacao = x.id and k.servico = sv)) into falta;
    if falta then
      delete from public.pers_ciencias where personalizacao = p_manter and servico = sv;
    else
      insert into public.pers_ciencias (personalizacao, servico, por, em, obs)
        select distinct on (c.por) p_manter, sv, c.por, c.em, c.obs from public.pers_ciencias c where c.personalizacao = any(p_juntar) and c.servico = sv order by c.por, c.em desc
        on conflict (personalizacao, servico, por) do nothing;
    end if;
  end loop;
  delete from public.pers_ciencias where personalizacao = p_manter
    and servico not in (select i ->> 'servico' from jsonb_array_elements(p_dados -> 'itens') i);

  perform set_config('app.unificando', '1', true);
  update public.personalizacoes set
    comodo = nullif(trim(coalesce(p_dados ->> 'comodo', '')), ''),
    titulo = trim(p_dados ->> 'titulo'),
    descricao = nullif(trim(coalesce(p_dados ->> 'descricao', '')), ''),
    solicitante = nullif(trim(coalesce(p_dados ->> 'solicitante', '')), ''),
    itens = p_dados -> 'itens',
    arquivos = coalesce(p_dados -> 'arquivos', '[]')
  where id = p_manter;
  perform set_config('app.unificando', '', true);
  delete from public.personalizacoes where id = any(p_juntar);
end $$;

-- ---------------------------------------------------------------------
-- 3. Frentes: o que impede e quem fica de fora
-- ---------------------------------------------------------------------
-- apartamentos que ficaram de fora na liberação: [{unidade, motivo: ciencia|aprovacao, id, numero, titulo}]
alter table public.frentes add column if not exists fora jsonb not null default '[]';

create or replace function public.frente_impedimentos(p_obra text, p_servico text default null, p_pavimento text default null)
returns table (servico text, pavimento text, tipo text, id uuid, numero int, unidade text, titulo text, status text, seguranca boolean, desde timestamptz)
language sql stable security definer set search_path = public as $$
  select * from (
    -- pendência não fechada que trava o serviço. O pavimento é o dela, ou o do local escrito, se citar outro pavimento ou apartamento da obra
    select distinct b ->> 'servico' as servico, coalesce(o.pav, p.pavimento) as pavimento, 'pendencia' as tipo, p.id, p.numero, coalesce(o.un, p.unidade) as unidade, p.tipo as titulo, p.status, p.seguranca, p.atualizado_em as desde
    from public.pendencias p cross join lateral jsonb_array_elements(p.bloqueios) b
    left join lateral (
      select x ->> 'nome' pav, u.un from public.pend_config c cross join lateral jsonb_array_elements(c.pavimentos) x
        left join lateral (select v un from jsonb_array_elements_text(coalesce(x -> 'unidades', '[]')) v where v = any(regexp_split_to_array(b ->> 'local', '\W+')) limit 1) u on true
      where c.obra = p.obra and (u.un is not null or lower(trim(b ->> 'local')) = lower(x ->> 'nome')) limit 1) o on true
    where p.obra = p_obra and p.excluida_em is null and p.status <> 'fechada' and coalesce(b ->> 'servico', '') <> ''
      and public.pend_ve(p.obra, p.seguranca, p.disciplina, p.status, p.criado_por)
    union all
    select distinct i ->> 'servico', p.pavimento, case p.status when 'aprovada' then 'ciencia' else 'aprovacao' end, p.id, p.numero, p.unidade, p.titulo, p.status, false, p.atualizado_em
    from public.personalizacoes p cross join lateral jsonb_array_elements(p.itens) i
    where p.obra = p_obra and coalesce(i ->> 'servico', '') <> ''
      and (p.status = 'solicitada' or (p.status = 'aprovada' and not exists (select 1 from public.pers_ciencias c where c.personalizacao = p.id and c.servico = i ->> 'servico')))
  ) t
  where public.obra_ok(p_obra) and (p_servico is null or t.servico = p_servico) and (p_pavimento is null or t.pavimento = p_pavimento)
  order by t.servico, t.pavimento, t.tipo, t.unidade, t.numero
$$;
revoke all on function public.frente_impedimentos(text, text, text) from public, anon;
grant execute on function public.frente_impedimentos(text, text, text) to authenticated;

-- pendência que trava: pede justificativa. Modificação sem ciência ou em aprovação: só aquele apartamento fica de fora
create or replace function public.frente_liberar(p_obra text, p_servico text, p_pavimento text, p_justificativa text default null) returns void
language plpgsql security definer set search_path = public as $$
declare lista text; de_fora jsonb;
begin
  if not public.pers_edita(p_obra) then raise exception 'Só a Engenharia libera frentes.' using errcode = '42501'; end if;
  select string_agg('#' || i.numero || coalesce(' (apto ' || i.unidade || ')', ''), ', ') filter (where i.tipo = 'pendencia'),
         coalesce(jsonb_agg(jsonb_build_object('unidade', i.unidade, 'motivo', i.tipo, 'id', i.id, 'numero', i.numero, 'titulo', i.titulo)) filter (where i.tipo <> 'pendencia'), '[]')
    into lista, de_fora from public.frente_impedimentos(p_obra, p_servico, p_pavimento) i;
  if lista is not null and coalesce(trim(p_justificativa), '') = '' then
    raise exception 'Falta a justificativa: há pendência que trava este serviço: %. Se a tela não mostrar onde escrever, recarregue a página.', lista;
  end if;
  insert into public.frentes (obra, servico, pavimento, liberada_em, liberada_por, justificativa, fora)
  values (p_obra, p_servico, p_pavimento, now(), lower(auth.jwt() ->> 'email'), nullif(trim(coalesce(p_justificativa, '')), ''), de_fora)
  on conflict (obra, servico, pavimento) do update set liberada_em = now(), liberada_por = excluded.liberada_por,
    justificativa = excluded.justificativa, fora = excluded.fora, atualizado_em = now();
end $$;

-- ---------------------------------------------------------------------
-- 4. Almoxarifado: saldo certo também ao desfazer, devolver e contar
-- ---------------------------------------------------------------------
alter table public.alm_movs add column if not exists contado numeric check (contado >= 0);   -- contagem: quanto tinha na prateleira

-- o que está fora do almoxarifado: entregue menos devolvido
create or replace function public.alm_fora(p_material uuid, p_exceto uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case tipo when 'saida' then qtd when 'devolucao' then -qtd else 0 end), 0) from public.alm_movs where material = p_material and id <> p_exceto
$$;
create or replace function public.num_txt(n numeric) returns text
language sql immutable as $$ select replace(trim_scale(round(n, 3))::text, '.', ',') $$;

create or replace function public.alm_mov_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare s numeric; d numeric; x numeric; un text; nm text; f record; p record; dup public.alm_movs;
begin
  perform 1 from public.alm_materiais where id = new.material for update;
  -- a mesma gravação mandada de novo (a resposta se perdeu): não grava duas vezes
  if tg_op = 'INSERT' then
    select * into dup from public.alm_movs where id = new.id;
    if found then
      if dup.material = new.material and dup.tipo = new.tipo and (dup.qtd = new.qtd or dup.contado = new.contado) then return null; end if;
      raise exception 'Este registro já tinha sido salvo com outra quantidade. Confira o histórico antes de tentar de novo.';
    end if;
  elsif new.material <> old.material then raise exception 'Não dá para trocar o material de um movimento. Desfaça e registre de novo.';
  end if;
  select obra, unidade, nome into new.obra, un, nm from public.alm_materiais where id = new.material;
  if tg_op = 'INSERT' then
    new.por := lower(coalesce(auth.jwt() ->> 'email', new.por)); new.em := now();
    s := public.alm_saldo(new.material);
    if new.tipo = 'ajuste' and new.contado is not null then
      new.qtd := new.contado - s;
      if new.qtd = 0 then return null; end if;   -- a contagem bateu
    end if;
  else
    new.por := old.por; new.em := old.em;
    s := public.alm_saldo(new.material) - case when old.tipo in ('entrada', 'devolucao', 'ajuste') then old.qtd else -old.qtd end;
  end if;
  if new.tipo = 'ajuste' then
    if new.qtd = 0 then raise exception 'O ajuste não muda nada (diferença zero).'; end if;
  elsif new.qtd is null or new.qtd <= 0 then raise exception 'Informe a quantidade.'; end if;
  if tg_op = 'INSERT' or new.tipo <> old.tipo or new.qtd <> old.qtd then
    d := case when new.tipo in ('entrada', 'devolucao', 'ajuste') then new.qtd else -new.qtd end;
    if s + d < 0 then raise exception 'Saldo insuficiente: há só % % de %.', public.num_txt(s), un, nm; end if;
    x := public.alm_fora(new.material, new.id);
    if x + (case new.tipo when 'saida' then new.qtd when 'devolucao' then -new.qtd else 0 end) < 0 and (new.tipo = 'devolucao' or tg_op = 'UPDATE') then
      raise exception 'Só saíram % % de % (já descontadas as devoluções). Para acrescentar ao estoque, use o recebimento ou a contagem.', public.num_txt(greatest(x, 0)), un, nm;
    end if;
  end if;
  if new.tipo = 'saida' and new.funcionario is null and new.pessoa is null and coalesce(trim(new.pessoa_nome), '') = '' then
    raise exception 'Diga para quem é a entrega.';
  end if;
  if new.funcionario is not null then
    select nome, equipe into f from public.pend_funcionarios where id = new.funcionario;
    new.pessoa_nome := coalesce(nullif(trim(coalesce(new.pessoa_nome, '')), ''), f.nome);
  elsif new.pessoa is not null then
    select nome, empresa into p from public.alm_pessoas where id = new.pessoa;
    new.pessoa_nome := coalesce(nullif(trim(coalesce(new.pessoa_nome, '')), ''), p.nome);
    new.empresa := coalesce(nullif(trim(coalesce(new.empresa, '')), ''), p.empresa);
  end if;
  return new;
end $$;

create or replace function public.alm_mov_ao_apagar() returns trigger
language plpgsql security definer set search_path = public as $$
declare s numeric; un text;
begin
  -- material ou obra sendo apagados: os movimentos vão junto
  select m.unidade into un from public.alm_materiais m where m.id = old.material and exists (select 1 from public.obras where id = m.obra) for update;
  if not found then return old; end if;
  if old.tipo in ('entrada', 'devolucao') or (old.tipo = 'ajuste' and old.qtd > 0) then
    s := public.alm_saldo(old.material) - old.qtd;
    if s < 0 then raise exception 'Não dá para desfazer: já saiu material deste recebimento. O saldo ficaria em % %.', public.num_txt(s), un; end if;
  elsif old.tipo = 'saida' and public.alm_fora(old.material, old.id) < 0 then
    raise exception 'Não dá para desfazer: parte deste material já foi devolvida. Desfaça a devolução antes.';
  end if;
  return old;
end $$;
drop trigger if exists alm_mov_ao_apagar on public.alm_movs;
create trigger alm_mov_ao_apagar before delete on public.alm_movs for each row execute function public.alm_mov_ao_apagar();

-- ---------------------------------------------------------------------
-- 5. Cerâmicas: o mesmo, e o que passa do previsto fica marcado
-- ---------------------------------------------------------------------
alter table public.cer_movs add column if not exists motivo text;    -- por que passou do previsto
alter table public.cer_movs add column if not exists excesso int;    -- peças acima do previsto em caixa fechada
alter table public.cer_movs add column if not exists situacao text;  -- aviso (a Engenharia deve ver) | liberada (pela Engenharia) | conferida
alter table public.cer_movs drop constraint if exists cer_movs_situacao;
alter table public.cer_movs add constraint cer_movs_situacao check (situacao is null or situacao in ('aviso', 'liberada', 'conferida'));

create or replace function public.cer_qtd_txt(p_pecas int, p_cx int) returns text
language sql immutable as $$ select p_pecas / p_cx || ' caixa(s)' || case when p_pecas % p_cx > 0 then ' e ' || (p_pecas % p_cx) || ' peça(s)' else '' end $$;

-- entregue menos devolvido de um pallet (de um local, se ele for dito)
create or replace function public.cer_fora(p_pallet uuid, p_exceto uuid, p_pavimento text default null, p_unidade text default null, p_ambiente text default null) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case tipo when 'entrega' then pecas when 'devolucao' then -pecas else 0 end), 0)::int from public.cer_movs
  where pallet = p_pallet and id <> p_exceto and (p_pavimento is null or pavimento = p_pavimento) and (p_unidade is null or unidade = p_unidade) and (p_ambiente is null or ambiente = p_ambiente)
$$;

-- peças previstas para um local: a mesma conta da tela (ceramicas.html, totalEst). Sem estimativa: nulo
create or replace function public.cer_previsto(p_obra text, p_unidade text, p_ambiente text, p_produto uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare e public.cer_estimativas; a numeric; b numeric; tot numeric;
begin
  with l as (select * from public.cer_estimativas x where x.obra = p_obra
              and case when coalesce(p_unidade, '') <> '' then x.local = 'apto' and x.final = substring(trim(p_unidade) from '(\d{2})$') else x.local = 'pavimento' end)
  select l.* into e from l where l.ambiente = p_ambiente and (l.produto = p_produto or not exists (select 1 from l y where y.produto = p_produto)) order by l.ordem limit 1;
  if not found then return null; end if;
  select larg_cm, comp_cm into a, b from public.cer_produtos where id = e.produto;
  a := coalesce(nullif(a, 0), 60); b := coalesce(nullif(b, 0), 60);
  select sum(case when nullif(p ->> 'pecas', '') is not null then (p ->> 'pecas')::numeric
      when p ->> 'tipo' = 'linear' then ceil((p ->> 'medida')::numeric / (greatest(1, floor(least(a, b) / coalesce(nullif((p ->> 'altura_cm')::numeric, 0), 10))) * greatest(a, b) / 100) - 1e-9)
      else ceil((p ->> 'medida')::numeric / (a * b / 10000) - 1e-9) end) into tot from jsonb_array_elements(e.partes) p;
  return ceil(tot * (1 + e.perda / 100) - 1e-9);
exception when invalid_text_representation then return null;   -- estimativa com texto no lugar do número: não segura a entrega
end $$;

create or replace function public.cer_mov_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare s int; pc int; x int; prod uuid; est int; ja int; outra record; v_em timestamptz; v_por text; dup public.cer_movs;
  eng boolean := coalesce(public.perfil_atual() in ('admin', 'engenharia'), false); mudou boolean := true;
begin
  perform 1 from public.cer_pallets where id = new.pallet for update;
  select pl.obra, pl.produto, pr.pecas_cx into new.obra, prod, pc from public.cer_pallets pl join public.cer_produtos pr on pr.id = pl.produto where pl.id = new.pallet;
  -- uma gravação por vez na obra: dois pallets ao mesmo tempo não misturam partida nem passam do previsto
  perform pg_advisory_xact_lock(hashtext('cer:' || new.obra));
  if tg_op = 'INSERT' then   -- a mesma gravação mandada de novo (a resposta se perdeu): não grava duas vezes
    select * into dup from public.cer_movs where id = new.id;
    if found then
      if (dup.pallet, dup.tipo, dup.pecas) = (new.pallet, new.tipo, new.pecas) and (dup.pavimento, dup.unidade, dup.ambiente) is not distinct from (new.pavimento, new.unidade, new.ambiente) then return null; end if;
      raise exception 'Este registro já tinha sido salvo com outra quantidade. Confira o histórico antes de tentar de novo.';
    end if;
  else
    if new.pallet <> old.pallet then raise exception 'Não dá para trocar o pallet de um movimento. Desfaça e registre de novo.'; end if;
    mudou := (new.tipo, new.pecas, new.pavimento, new.unidade, new.ambiente) is distinct from (old.tipo, old.pecas, old.pavimento, old.unidade, old.ambiente);
  end if;
  if new.tipo <> 'ajuste' and new.pecas <= 0 then raise exception 'Informe a quantidade.'; end if;
  if tg_op = 'INSERT' then
    new.por := lower(coalesce(auth.jwt() ->> 'email', new.por)); new.em := now();
    -- local incluído numa entrega já feita (correção da Engenharia): fica com a data e a pessoa da entrega
    if new.entrega is not null and eng then
      select em, por into v_em, v_por from public.cer_movs where entrega = new.entrega and id <> new.id order by em limit 1;
      if found then new.em := v_em; new.por := v_por; end if;
    end if;
    s := public.cer_saldo(new.pallet);
  else
    new.por := old.por; new.em := old.em;
    s := public.cer_saldo(new.pallet) + case when old.tipo in ('entrega', 'quebra') then old.pecas else -old.pecas end;
  end if;
  if mudou and ((new.tipo in ('entrega', 'quebra') and new.pecas > s) or (new.tipo in ('ajuste', 'devolucao') and s + new.pecas < 0)) then
    raise exception 'O pallet tem só % no saldo.', public.cer_qtd_txt(greatest(s, 0), pc);
  end if;
  if mudou and new.tipo = 'devolucao' then
    x := least(public.cer_fora(new.pallet, new.id), public.cer_fora(new.pallet, new.id, new.pavimento, new.unidade, new.ambiente));
    if new.pecas > x then
      raise exception 'Só saíram % deste pallet% (já descontadas as devoluções).', public.cer_qtd_txt(greatest(x, 0), pc), case when new.pavimento is not null then ' para esse local' else '' end;
    end if;
  end if;
  -- uma partida por andar: outra tonalidade/tamanho/lote do mesmo produto não entra
  -- (só a Engenharia libera, com justificativa)
  new.excecao := nullif(trim(coalesce(new.excecao, '')), '');
  if new.tipo = 'entrega' and new.pavimento is not null then
    select * into outra from public.cer_outras_partidas(new.obra, new.pavimento, new.pallet, case when tg_op = 'UPDATE' then old.id end) limit 1;
    if found then
      if new.excecao is null or not eng then
        raise exception 'O % já recebeu outra partida deste produto (TON % · TAM % · Lote %). Não é permitido misturar partidas no mesmo andar.',
          new.pavimento, coalesce(outra.tonalidade, '—'), coalesce(outra.tamanho, '—'), coalesce(outra.lote, '—');
      end if;
    else
      new.excecao := null;
    end if;
  else
    new.excecao := null;
  end if;
  -- acima do previsto (total do local, em caixa fechada). O excesso de uma etapa (piso ou parede) quem calcula é a tela, junto com o motivo
  new.motivo := nullif(trim(coalesce(new.motivo, '')), '');
  if mudou then
    if new.motivo is null or new.tipo <> 'entrega' or new.excesso < 0 then new.excesso := null; end if;
    new.situacao := null;
    if new.tipo = 'entrega' then
      if new.ambiente is not null then est := public.cer_previsto(new.obra, new.unidade, new.ambiente, prod); end if;
      if est is not null then
        select coalesce(sum(case tipo when 'entrega' then pecas else -pecas end), 0) into ja from public.cer_movs
         where obra = new.obra and tipo in ('entrega', 'devolucao') and id <> new.id and coalesce(pavimento, '') = coalesce(new.pavimento, '') and coalesce(unidade, '') = coalesce(new.unidade, '') and ambiente = new.ambiente;
        est := ceil(est::numeric / pc) * pc;
        new.excesso := nullif(greatest(coalesce(new.excesso, 0), ja + new.pecas - est), 0);
      end if;
      if new.excesso > pc and not eng then
        raise exception 'Passa de 1 caixa acima do previsto em % %: a Engenharia precisa liberar. Podem sair até % caixa(s) agora.',
          coalesce(new.unidade, new.pavimento), new.ambiente, greatest(0, new.pecas - new.excesso + pc) / pc;
      end if;
      if new.excesso is not null or new.motivo is not null then new.situacao := case when eng then 'liberada' else 'aviso' end; end if;
    end if;
  end if;
  if new.funcionario is not null and coalesce(new.funcionario_nome, '') = '' then
    select nome into new.funcionario_nome from public.pend_funcionarios where id = new.funcionario;
  end if;
  return new;
end $$;

create or replace function public.cer_mov_ao_apagar() returns trigger
language plpgsql security definer set search_path = public as $$
declare pc int; s int;
begin
  select pr.pecas_cx into pc from public.cer_pallets pl join public.cer_produtos pr on pr.id = pl.produto
   where pl.id = old.pallet and exists (select 1 from public.obras where id = pl.obra) for update of pl;
  if not found then return old; end if;   -- pallet ou obra sendo apagados
  if old.tipo = 'devolucao' or (old.tipo = 'ajuste' and old.pecas > 0) then
    s := public.cer_saldo(old.pallet) - old.pecas;
    if s < 0 then raise exception 'Não dá para desfazer: estas peças já saíram de novo. O saldo ficaria em −%.', public.cer_qtd_txt(-s, pc); end if;
  -- corrigir uma entrega apaga uma linha e aumenta outra: só confere quando sai a última linha dela
  elsif old.tipo = 'entrega' and not exists (select 1 from public.cer_movs where entrega = old.entrega and id <> old.id) and public.cer_fora(old.pallet, old.id) < 0 then
    raise exception 'Não dá para desfazer: parte destas peças já foi devolvida. Desfaça a devolução antes.';
  end if;
  return old;
end $$;
drop trigger if exists cer_mov_ao_apagar on public.cer_movs;
create trigger cer_mov_ao_apagar before delete on public.cer_movs for each row execute function public.cer_mov_ao_apagar();

create or replace function public.cer_pallet_ao_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare pc int; saiu int;
begin
  if tg_op = 'INSERT' then new.recebido_por := lower(coalesce(auth.jwt() ->> 'email', new.recebido_por));
  else new.recebido_por := old.recebido_por; new.obra := old.obra; end if;
  new.serie := nullif(trim(coalesce(new.serie, '')), '');
  if (select obra from public.cer_produtos where id = new.produto) is distinct from new.obra then
    raise exception 'Produto de outra obra.'; end if;
  if tg_op = 'UPDATE' and (new.caixas <> old.caixas or new.produto <> old.produto) then
    select pecas_cx into pc from public.cer_produtos where id = new.produto;
    select coalesce(sum(case when tipo in ('entrega', 'quebra') then pecas else -pecas end), 0) into saiu from public.cer_movs where pallet = new.id;
    if saiu > new.caixas * pc then raise exception 'Já saíram % deste pallet: as caixas não podem ser menos que isso.', public.cer_qtd_txt(saiu, pc); end if;
  end if;
  return new;
end $$;

create or replace function public.cer_pallet_ao_apagar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.obras where id = old.obra) and exists (select 1 from public.cer_movs where pallet = old.id) then
    raise exception 'Este pallet já tem movimentos e não pode ser excluído.';
  end if;
  return old;
end $$;
drop trigger if exists cer_pallet_ao_apagar on public.cer_pallets;
create trigger cer_pallet_ao_apagar before delete on public.cer_pallets for each row execute function public.cer_pallet_ao_apagar();

-- peças por caixa do produto: vale para os pallets que já existem
create or replace function public.cer_produto_ao_alterar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pecas_cx <> old.pecas_cx and exists (select 1 from public.cer_pallets p where p.produto = new.id and p.caixas * (new.pecas_cx - old.pecas_cx) + public.cer_saldo(p.id) < 0) then
    raise exception 'Com % peça(s) por caixa, há pallet que ficaria com saldo negativo.', new.pecas_cx;
  end if;
  return new;
end $$;
drop trigger if exists cer_produto_ao_alterar on public.cer_produtos;
create trigger cer_produto_ao_alterar before update on public.cer_produtos for each row execute function public.cer_produto_ao_alterar();

-- pallet: quem cuida do estoque cadastra e edita; excluir é da Engenharia
drop policy if exists "grava cer_pallets" on public.cer_pallets;
drop policy if exists "cria cer_pallets" on public.cer_pallets;
drop policy if exists "edita cer_pallets" on public.cer_pallets;
drop policy if exists "apaga cer_pallets" on public.cer_pallets;
create policy "cria cer_pallets" on public.cer_pallets for insert to authenticated with check (public.cer_estoque(obra));
create policy "edita cer_pallets" on public.cer_pallets for update to authenticated using (public.cer_estoque(obra)) with check (public.cer_estoque(obra));
create policy "apaga cer_pallets" on public.cer_pallets for delete to authenticated using (public.cer_edita(obra));

-- contas usadas só pelas regras acima: respondiam a qualquer um, até sem login
revoke all on function public.cer_saldo(uuid), public.cer_partida(uuid), public.cer_outras_partidas(text, text, uuid, uuid), public.alm_saldo(uuid),
  public.alm_fora(uuid, uuid), public.cer_fora(uuid, uuid, text, text, text), public.cer_previsto(text, text, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Acesso: quem sai para de receber avisos; bloquear guarda obras e ofícios
-- ---------------------------------------------------------------------
create table if not exists public.membros_bloqueados (
  email       text primary key,
  perfil      text,
  disciplinas text[] not null default '{}',   -- shortcut: não acompanha o ofício renomeado nas Listas; conferir ao devolver o acesso
  obras       text[] not null default '{}',
  em          timestamptz not null default now(),
  por         text
);
alter table public.membros_bloqueados enable row level security;
drop policy if exists "admins veem bloqueados" on public.membros_bloqueados;
create policy "admins veem bloqueados" on public.membros_bloqueados for select to authenticated using (public.eh_admin());

create or replace function public.membros_funcionarios() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.membro_funcionarios(case when tg_op = 'DELETE' then old.email else new.email end);
  if tg_op = 'DELETE' then delete from public.push_inscricoes where lower(email) = lower(old.email); end if;
  return null;
end $$;
-- aparelhos de quem já tinha perdido o acesso
delete from public.push_inscricoes s where not exists (select 1 from public.membros m where lower(m.email) = lower(s.email));

create or replace function public.admin_definir_perfil(alvo text, novo_perfil text, novos_oficios text[] default null, novas_obras text[] default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  e text := lower(trim(alvo));
  m public.membros;
  b public.membros_bloqueados;
  rot jsonb := '{"admin":"Administrador","engenharia":"Engenharia","seguranca":"Segurança","campo":"Campo","consulta":"Consulta","almoxarifado":"Almoxarifado"}';
  antes text; depois text;
begin
  if not public.eh_admin() then raise exception 'Só administradores podem mudar o perfil das pessoas.' using errcode = '42501'; end if;
  if e is null or e = '' or position('@' in e) = 0 then raise exception 'E-mail inválido.'; end if;
  if novo_perfil not in ('admin', 'engenharia', 'seguranca', 'campo', 'consulta', 'almoxarifado', 'nenhum') then raise exception 'Perfil inválido.'; end if;
  select * into m from public.membros where lower(email) = e;
  if m.perfil = 'admin' and novo_perfil <> 'admin' and (select count(*) from public.membros where perfil = 'admin') <= 1 then
    raise exception 'Esta é a única conta de administrador. Torne outra pessoa administradora antes.';
  end if;
  antes := case when m.email is null then 'sem acesso' else
             coalesce(rot ->> m.perfil, m.perfil)
             || case when m.perfil in ('campo', 'seguranca') and array_length(m.disciplinas, 1) > 0 then ' (' || array_to_string(m.disciplinas, ', ') || ')' else '' end
             || case when m.perfil <> 'admin' then ' · obras: ' || coalesce(nullif(array_to_string(m.obras, ', '), ''), 'nenhuma') else '' end end;
  if novo_perfil = 'nenhum' then
    if m.email is not null then
      insert into public.membros_bloqueados (email, perfil, disciplinas, obras, por) values (e, m.perfil, m.disciplinas, m.obras, lower(auth.jwt() ->> 'email'))
      on conflict (email) do update set perfil = excluded.perfil, disciplinas = excluded.disciplinas, obras = excluded.obras, em = now(), por = excluded.por;
    end if;
    delete from public.membros where lower(email) = e;
    depois := 'sem acesso';
  else
    if m.email is null then   -- volta de um bloqueio: com as obras (que ainda existem) e os ofícios de antes
      select * into b from public.membros_bloqueados where email = e;
      if found then
        novos_oficios := coalesce(novos_oficios, b.disciplinas);
        novas_obras := coalesce(novas_obras, array(select o from unnest(b.obras) o where exists (select 1 from public.obras where id = o)));
      end if;
    end if;
    if novo_perfil = 'campo' and array_length(coalesce(novos_oficios, m.disciplinas, '{}'), 1) is null then
      raise exception 'Marque ao menos um ofício para quem é de campo.';
    end if;
    -- Almoxarifado não tem ofício
    if novo_perfil = 'almoxarifado' then novos_oficios := '{}'; end if;
    if m.email is null then
      insert into public.membros (email, perfil, disciplinas, obras)
      values (e, novo_perfil, coalesce(novos_oficios, '{}'), coalesce(novas_obras, '{}'));
      delete from public.membros_bloqueados where email = e;
    else
      update public.membros set perfil = novo_perfil,
             disciplinas = coalesce(novos_oficios, disciplinas),
             obras = coalesce(novas_obras, obras)
      where lower(email) = e;
    end if;
    select * into m from public.membros where lower(email) = e;
    depois := coalesce(rot ->> m.perfil, m.perfil)
              || case when m.perfil in ('campo', 'seguranca') and array_length(m.disciplinas, 1) > 0 then ' (' || array_to_string(m.disciplinas, ', ') || ')' else '' end
              || case when m.perfil <> 'admin' then ' · obras: ' || coalesce(nullif(array_to_string(m.obras, ', '), ''), 'nenhuma') else '' end;
  end if;
  if antes is distinct from depois then
    insert into public.admin_log (por, alvo, acao, detalhe) values (lower(auth.jwt() ->> 'email'), e, 'perfil', antes || ' → ' || depois);
  end if;
end $$;

drop function if exists public.admin_usuarios();
create or replace function public.admin_usuarios()
returns table (email text, nome text, perfil text, oficios text[], obras text[], papel text, admin boolean, cargo text, disciplinas text[],
               criado_em timestamptz, ultimo_acesso timestamptz, tem_conta boolean, confirmado boolean, avisos int, pendencias int, bloqueado_em timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.eh_admin() then
    raise exception 'Só administradores podem ver a lista de usuários.' using errcode = '42501';
  end if;
  return query
    select x.email, x.nome, x.perfil, x.disciplinas, x.obras, x.papel, x.admin, x.cargo, x.disciplinas,
           x.criado_em, x.ultimo_acesso, x.tem_conta, x.confirmado,
           (select count(*)::int from public.push_inscricoes s where lower(s.email) = x.email),
           (select count(*)::int from public.pendencias pd where lower(pd.criado_por) = x.email), x.bloqueado_em
    from (
      select lower(u.email)::text as email, p.nome, m.perfil, coalesce(m.disciplinas, b.disciplinas, '{}') as disciplinas,
             coalesce(m.obras, b.obras, '{}') as obras, m.papel, coalesce(m.admin, false) as admin, m.cargo,
             u.created_at as criado_em, u.last_sign_in_at as ultimo_acesso, true as tem_conta,
             (u.email_confirmed_at is not null) as confirmado, case when m.email is null then b.em end as bloqueado_em
      from auth.users u
      left join public.membros m on lower(m.email) = lower(u.email)
      left join public.membros_bloqueados b on b.email = lower(u.email)
      left join public.perfis  p on lower(p.email) = lower(u.email)
      where u.email is not null
      union all
      select lower(m.email)::text, p.nome, m.perfil, coalesce(m.disciplinas, '{}'), coalesce(m.obras, '{}'),
             m.papel, m.admin, m.cargo, m.criado_em, null::timestamptz, false, false, null::timestamptz
      from public.membros m
      left join public.perfis p on lower(p.email) = lower(m.email)
      where not exists (select 1 from auth.users u where lower(u.email) = lower(m.email))
    ) x
    order by x.email;
end $$;
revoke all on function public.admin_usuarios() from public, anon;
grant execute on function public.admin_usuarios() to authenticated;
$p40$;
  update public.banco_versao set versao = 40, atualizado_em = now();
  raise notice 'Passo 40 aplicado: correções da varredura';
end $passo$;

-- =====================================================================
-- Conferência final
-- =====================================================================
do $fim$ begin
  if not exists (select 1 from public.membros where perfil = 'admin') then
    raise warning 'Nenhum administrador. Troque SEU_EMAIL@exemplo.com no começo do banco-instalacao.sql pelo seu e-mail e rode os dois de novo.';
  end if;
  raise notice 'Banco na versão %.', (select versao from public.banco_versao);
end $fim$;

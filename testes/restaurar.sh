#!/bin/bash
# Restaura uma cópia de segurança (o arquivo .json de Administração > Dados) num banco NOVO, já instalado (banco-instalacao.sql e
# depois banco.sql) e ainda sem obras. Tudo ou nada: com qualquer erro, o banco fica como estava.
# Uso: testes/restaurar.sh <copia.json> <banco>   <banco> = nome local ou o endereço "Connection string" do Supabase
# Não vêm na cópia: os arquivos (fotos, plantas: baixe em Dados e suba de novo), as contas e senhas (convide as pessoas com o
# mesmo e-mail: o perfil e as obras voltam sozinhos), a configuração dos avisos e os aparelhos inscritos (cada um liga de novo).
# shortcut: não confere se sobrou linha sem par (foto sem pendência) quando algo foi apagado no meio da cópia; conferir se a cópia passar de alguns minutos
set -euo pipefail
[ $# = 2 ] && [ -s "$1" ] || { echo "Uso: testes/restaurar.sh <copia.json> <banco>"; exit 1; }
{ cat <<'SQL'
set local session_replication_role = replica;   -- sem gatilhos: nada de avisos, números novos ou conferências sobre dado que já valeu
create temp table copia (d json) on commit drop;
copy copia from stdin with (format csv, quote e'\x01', delimiter e'\x02');
SQL
tr -d '\r\n' < "$1"; printf '\n\\.\n'
cat <<'SQL'
do $r$
declare t text; linhas json; cols text; estranha text; n bigint; seq record;
begin
  if (select count(*) from public.obras) + (select count(*) from public.pendencias) + (select count(*) from public.registros) > 0 then
    raise exception 'Este banco já tem dados. A restauração é só para um banco novo.'; end if;
  if (select (d -> 'tabelas' -> 'banco_versao' -> 0 ->> 'versao')::int from copia) > (select versao from public.banco_versao) then
    raise exception 'A cópia é de uma versão mais nova do banco. Rode antes o banco.sql atual.'; end if;
  for t, linhas in select e.key, e.value from copia, json_each(d -> 'tabelas') e where e.key <> 'banco_versao' loop
    if to_regclass('public.' || quote_ident(t)) is null then raise exception 'A cópia tem a tabela "%", que este banco não tem.', t; end if;
    execute format('delete from public.%I', t);   -- o que a instalação já põe (listas, dias de aviso)
    continue when json_array_length(linhas) = 0;
    select string_agg(quote_ident(k), ','), min(k) filter (where not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = t and c.column_name = k))
      into cols, estranha from json_object_keys(linhas -> 0) k;
    if estranha is not null then raise exception 'Tabela "%": este banco não tem a coluna "%" (cópia incompleta ou de outra versão).', t, estranha; end if;
    execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from json_populate_recordset(null::public.%1$I, $1)', t, cols) using linhas;
    get diagnostics n = row_count; raise notice '%: % linha(s)', t, n;
  end loop;
  -- a numeração automática continua de onde parou
  for seq in select c.table_name tb, c.column_name co, pg_get_serial_sequence('public.' || quote_ident(c.table_name), c.column_name) s from information_schema.columns c
             where c.table_schema = 'public' and pg_get_serial_sequence('public.' || quote_ident(c.table_name), c.column_name) is not null loop
    execute format('select setval(%L, greatest((select max(%I) from public.%I), 1))', seq.s, seq.co, seq.tb);
  end loop;
end $r$;
SQL
} | ${PSQL:-psql} -X -q -1 -v ON_ERROR_STOP=1 -d "$2" -f - 2>&1 | sed 's/^psql:<stdin>:[0-9]*: //'
echo "Restaurado."

#!/bin/bash
# Ensaio do banco num Postgres vazio: instala do zero (banco-instalacao.sql + banco.sql), confere se a versão é a que o site
# espera e roda o banco.sql de novo, que não pode mudar nada. O workflow "banco" aplica o banco.sql sozinho no Supabase
# quando ele entra no main: o erro tem que aparecer aqui antes.
# Uso: testes/banco.sh   (precisa do Postgres instalado; cria e apaga só o banco "ensaio_obra")
set -euo pipefail
cd "$(dirname "$0")/.."
pg_isready -q || sudo service postgresql start; for i in $(seq 20); do pg_isready -q && break; sleep 0.5; done
no() { sudo -u postgres "$@"; }
sql() { no psql -X -q -At -v ON_ERROR_STOP=1 -d ensaio_obra "$@"; }
atualizar() { sql -1 -f - < banco.sql 2>&1 | { grep -E "ERROR|Passo|versão" || true; }; }   # -1: uma transação só, como no Supabase
retrato() { no pg_dump ensaio_obra | grep -vE '^\\(un)?restrict '; }                          # estrutura e dados
no dropdb --if-exists ensaio_obra 2>/dev/null; no createdb ensaio_obra; trap 'no dropdb --if-exists ensaio_obra' EXIT
sql < testes/supabase-minimo.sql 2>/dev/null
sed -E 's/^create extension if not exists (pg_net|pg_cron);//' banco-instalacao.sql | sql >/dev/null 2>&1 || { echo "FALHOU: banco-instalacao.sql"; exit 1; }
atualizar; primeira=$(retrato | md5sum)
versao=$(sql -c "select versao from public.banco_versao"); espera=$(grep -oE "BANCO_ESPERADO = [0-9]+" admin.html | grep -oE "[0-9]+")
# o banco pode estar à frente (ele é publicado antes do site); o site à frente do banco, nunca
[ "$versao" -ge "$espera" ] || { echo "FALHOU: o banco.sql chega na versão $versao, mas o admin.html espera a $espera"; exit 1; }
atualizar >/dev/null; [ "$(retrato | md5sum)" = "$primeira" ] || { echo "FALHOU: rodar o banco.sql de novo mudou o banco"; exit 1; }
# passo 39: zera só o as-built, com cópia na lixeira; os outros mapas ficam
sql -c "update public.banco_versao set versao = 38; insert into public.registros (painel, colecao, id, dados) values ('asbuilt:z', 'ab2', 'tipoA', '{\"asset\": \"asbuilt/z/a\"}'), ('asbuilt:z', 'ab2u', '401', '{}'), ('risco:z', 'config', 'a', '{}')"
atualizar >/dev/null; zerou=$(sql -c "select (select string_agg(painel, ',') from public.registros where painel like '%:z') || ' ' || (select painel || ' ' || jsonb_array_length(registros) from public.lixeira_paineis)")
[ "$zerou" = "risco:z asbuilt:z 2" ] || { echo "FALHOU: zerar o as-built: $zerou"; exit 1; }
# avisos: domingo de recesso, segunda da volta, Carnaval e sábado comum
dias=$(sql -c "select string_agg(public.dia_de_aviso(d)::text, ' ' order by o) from unnest('{2027-01-03,2027-01-04,2027-02-09,2027-01-09}'::date[]) with ordinality t(d, o)")
[ "$dias" = "false true false false" ] || { echo "FALHOU: dias de aviso: $dias"; exit 1; }
# passagem da versão 39 (a que estava no ar) direto para a atual, com uma obra cheia: nenhuma linha some e nenhum valor antigo muda
no dropdb --if-exists ensaio_volta 2>/dev/null; no createdb ensaio_volta; trap 'no dropdb --if-exists ensaio_volta; no dropdb --if-exists ensaio_obra' EXIT
P2="no psql -X -q -At -v ON_ERROR_STOP=1 -d ensaio_volta"; corte() { sed "/$1/,\$d" "$2"; }
{ cat testes/supabase-minimo.sql; sed -E 's/^create extension if not exists (pg_net|pg_cron);//' banco-instalacao.sql; corte '^-- Passo 40:' banco.sql; for s in semente semente-grande; do corte '^-- ==== passo 41' testes/lab/$s.sql; done; } | $P2 >/dev/null 2>&1 || { echo "FALHOU: montar o banco na versão 39"; exit 1; }
[ "$($P2 -c "select versao from public.banco_versao")" = 39 ] || { echo "FALHOU: o ensaio não ficou na versão 39"; exit 1; }
# "Ver como": a configuração que chama antes_do_pedido em todo pedido nunca pode ficar ligada sem a função. Passo que quebra no meio
# (com e sem transação), repetido, e a instalação rodada de novo por cima
no psql -X -q -c "do \$\$ begin create role authenticator login noinherit password 'lab'; exception when duplicate_object or unique_violation then null; end \$\$" 2>/dev/null
ligada() { $P2 -c "select (select count(*) from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase where d.datname = current_database() and s.setconfig::text like '%antes_do_pedido%') || ' ' || (to_regprocedure('public.antes_do_pedido()') is not null)"; }
quebrado() { sed 's/^  update public.banco_versao set versao = 41,/  raise exception '"'quebrou'"'; &/' banco.sql; }
for t in "-1" ""; do if quebrado | $P2 $t -f - >/dev/null 2>&1; then echo "FALHOU: o ensaio de quebra não quebrou"; exit 1; fi; [ "$(ligada)" = "0 false" ] || { echo "FALHOU: o passo quebrado deixou o antes_do_pedido: $(ligada)"; exit 1; }; done
# guarda cada tabela como estava e, depois, compara só as colunas que já existiam
$P2 -c "create schema antes; do \$\$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'public' loop execute format('create table antes.%1\$I as table public.%1\$I', t); end loop; end \$\$"
$P2 -1 -f - < banco.sql >/dev/null 2>&1 || { echo "FALHOU: passar da versão 39 para a atual"; exit 1; }
mudou=$($P2 -c "do \$\$ declare t text; c text; a bigint; b bigint; begin for t in select tablename from pg_tables where schemaname = 'antes' and tablename <> 'banco_versao' loop
  select string_agg(quote_ident(column_name), ',') into c from information_schema.columns where table_schema = 'antes' and table_name = t;
  execute format('select count(*) from (select %1\$s from antes.%2\$I except all select %1\$s from public.%2\$I) x', c, t) into a; execute format('select count(*) from (select %1\$s from public.%2\$I except all select %1\$s from antes.%2\$I) x', c, t) into b;
  if a + b > 0 then raise warning 'tabela %: % linha(s) sumiram ou mudaram, % nova(s)', t, a, b; end if; end loop; end \$\$" 2>&1)
[ -z "$mudou" ] || { echo "FALHOU: a passagem mexeu em dado antigo: $mudou"; exit 1; }
for f in banco.sql banco-instalacao.sql banco.sql; do sed -E 's/^create extension if not exists (pg_net|pg_cron);//' $f | $P2 -f - >/dev/null 2>&1 || true; [ "$(ligada)" = "1 true" ] || { echo "FALHOU: depois de rodar o $f de novo: $(ligada)"; exit 1; }; done
$P2 -c "set role anon; select public.antes_do_pedido()" >/dev/null || { echo "FALHOU: sem login, o antes_do_pedido não roda"; exit 1; }
# as-built: a Engenharia lê e grava, a Consulta só lê, o Campo não usa (registros e arquivos)
sql -c "insert into public.obras (id, nome) values ('ensaio', 'Ensaio'); insert into public.membros (email, perfil, obras) values ('eng@t', 'engenharia', '{ensaio}'), ('campo@t', 'campo', '{ensaio}'), ('ve@t', 'consulta', '{ensaio}')"
for quem in eng@t=1111 campo@t=0000 ve@t=1010; do
  tem=$(sql -c "set request.jwt.claims = '{\"email\": \"${quem%=*}\"}'" -c "select concat(painel_ok('asbuilt:ensaio', false)::int, painel_ok('asbuilt:ensaio', true)::int, arquivo_ok('asbuilt/ensaio/x', false)::int, arquivo_ok('asbuilt/ensaio/x', true)::int)")
  [ "$tem" = "${quem#*=}" ] || { echo "FALHOU: permissão do as-built de $quem: $tem"; exit 1; }
done
# cópia semanal: toda tabela tem que estar nela (menos as push_, que guardam chaves secretas) e com a chave certa para ler em ordem
F=supabase/functions/usuarios/index.ts; chave() { grep -oE "[ {]$1: '[a-z_,]+'" $F | grep -oE "'.*'" | tr -d "'" || echo id; }
for t in $(sql -c "select tablename from pg_tables where schemaname = 'public' and tablename !~ '^push_'"); do
  grep "^const TABELAS" $F | grep -q "'$t'" || { echo "FALHOU: a tabela $t está fora da cópia semanal"; exit 1; }
  sql -c "select 1 from public.$t order by $(chave $t) limit 1" >/dev/null 2>&1 || { echo "FALHOU: cópia semanal, a tabela $t não tem a coluna $(chave $t)"; exit 1; }
done
# regras do passo 40, cada pessoa com o próprio login
falhou=$(sql < testes/regras.sql 2>&1 | grep -vE '^[|0-9]*$' || true); [ -z "$falhou" ] || { echo "FALHOU: regras do banco"; echo "$falhou"; exit 1; }
# cópia de segurança: num banco novo, volta tudo igual, e com dado já lá não entra
export TMP_COPIA=$(mktemp); no dropdb --if-exists ensaio_volta 2>/dev/null; trap 'rm -f "$TMP_COPIA"; no dropdb --if-exists ensaio_volta; no dropdb --if-exists ensaio_obra' EXIT
TAB=$(grep "^const TABELAS" $F | grep -oE "'[a-z_]+'" | tr -d "'")
sql -c "insert into public.registros (painel, colecao, id, dados) values ('risco:mod', 'c', 'acentos', '{\"t\": \"ção \\\\n \\\"aspas\\\" 2º\"}'); update public.pend_listas set extra = '{\"cor\": 1}' where tipo = 'disciplina'"
sql -c "select json_build_object('tabelas', json_object_agg(t, l)) from (values $(for t in $TAB; do echo -n "('$t', (select coalesce(json_agg(x), '[]') from public.$t x)),"; done | sed 's/,$//')) v(t, l)" > "$TMP_COPIA"
no createdb ensaio_volta; S2="no psql -X -q -At -v ON_ERROR_STOP=1 -d ensaio_volta"; $S2 < testes/supabase-minimo.sql 2>/dev/null
{ sed -E 's/^create extension if not exists (pg_net|pg_cron);//' banco-instalacao.sql; cat banco.sql; } | $S2 >/dev/null 2>&1
volta() { PSQL="sudo -u postgres psql" testes/restaurar.sh "$TMP_COPIA" ensaio_volta 2>&1; }
r=$(volta) || { echo "FALHOU: restaurar a cópia: $r"; exit 1; }
for t in $TAB; do [ $t = banco_versao ] && continue; q="select count(*) || ' ' || md5(coalesce(string_agg(x::text, '' order by x::text), '')) from public.$t x"
  [ "$(sql -c "$q")" = "$($S2 -c "$q")" ] || { echo "FALHOU: a tabela $t voltou diferente da cópia"; exit 1; }; done
$S2 -c "insert into public.pendencia_eventos (pendencia, acao) select id, 'teste' from public.pendencias limit 1" >/dev/null || { echo "FALHOU: registrar algo novo depois de restaurar"; exit 1; }
if r=$(volta); then echo "FALHOU: restaurou por cima de um banco com dados"; exit 1; fi
echo "Banco: instalação e atualização ok (versão $versao); rodar de novo não muda nada."

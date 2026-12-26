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
[ "$versao" = "$espera" ] || { echo "FALHOU: o banco.sql chega na versão $versao, mas o admin.html espera a $espera"; exit 1; }
atualizar >/dev/null; [ "$(retrato | md5sum)" = "$primeira" ] || { echo "FALHOU: rodar o banco.sql de novo mudou o banco"; exit 1; }
# passo 39: zera só o as-built, com cópia na lixeira; os outros mapas ficam
sql -c "update public.banco_versao set versao = 38; insert into public.registros (painel, colecao, id, dados) values ('asbuilt:z', 'ab2', 'tipoA', '{\"asset\": \"asbuilt/z/a\"}'), ('asbuilt:z', 'ab2u', '401', '{}'), ('risco:z', 'config', 'a', '{}')"
atualizar >/dev/null; zerou=$(sql -c "select (select string_agg(painel, ',') from public.registros where painel like '%:z') || ' ' || (select painel || ' ' || jsonb_array_length(registros) from public.lixeira_paineis)")
[ "$zerou" = "risco:z asbuilt:z 2" ] || { echo "FALHOU: zerar o as-built: $zerou"; exit 1; }
# avisos: domingo de recesso, segunda da volta, Carnaval e sábado comum
dias=$(sql -c "select string_agg(public.dia_de_aviso(d)::text, ' ' order by o) from unnest('{2027-01-03,2027-01-04,2027-02-09,2027-01-09}'::date[]) with ordinality t(d, o)")
[ "$dias" = "false true false false" ] || { echo "FALHOU: dias de aviso: $dias"; exit 1; }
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
echo "Banco: instalação e atualização ok (versão $versao); rodar de novo não muda nada."

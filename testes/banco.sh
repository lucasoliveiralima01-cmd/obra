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
# avisos: domingo de recesso, segunda da volta, Carnaval e sábado comum
dias=$(sql -c "select string_agg(public.dia_de_aviso(d)::text, ' ' order by o) from unnest('{2027-01-03,2027-01-04,2027-02-09,2027-01-09}'::date[]) with ordinality t(d, o)")
[ "$dias" = "false true false false" ] || { echo "FALHOU: dias de aviso: $dias"; exit 1; }
echo "Banco: instalação e atualização ok (versão $versao); rodar de novo não muda nada."

#!/bin/bash
# Monta uma cópia do site em modo local (sem login nem banco: tudo fica no navegador) para testar antes de publicar.
# Uso: testes/montar-teste.sh [pasta]   (padrão: testes/site)
set -e
cd "$(dirname "$0")/.."
DEST="${1:-testes/site}"
rm -rf "$DEST"; mkdir -p "$DEST"
cp *.html *.js *.css *.webmanifest *.png "$DEST"/ 2>/dev/null || true
cp -r icones "$DEST"/
rm -f "$DEST"/sw.js
# config vazio = modo local
cat > "$DEST/config.js" <<'CFG'
window.MAPA_CONFIG = { supabaseUrl: '', supabaseAnonKey: '', titulo: 'Ambiente de teste', permitirCadastro: false, bucket: 'arquivos', vapidPublica: '' };
CFG
# selo de teste e downloads pelo Claude (testes/teste-ambiente.js), antes de qualquer outro script
cp testes/teste-ambiente.js "$DEST"/
for f in "$DEST"/*.html; do sed -i '0,/<head>/s//<head>\n<script src="teste-ambiente.js"><\/script>/' "$f"; done
node testes/gerar-ifc.js >/dev/null && mkdir -p "$DEST/exemplos" && cp testes/arquivos/*.ifc "$DEST/exemplos/"
echo "Site de teste em $DEST"
# versão para publicar como artefato no Claude: só o painel as-built, sem banco (modo local)
ART="$(dirname "$DEST")/artefato"; rm -rf "$ART"; mkdir -p "$ART/icones"
cp "$DEST"/{app.js,estilo.css,teste-ambiente.js,asbuilt-prancha.js,asbuilt-extrator.js,ifc-leitor.js,dxf-leitor.js} "$ART"/; cp icones/asbuilt.svg "$ART/icones/"
grep -v 'supabase-js\|src="config.js"\|NUVEM_FERRAMENTA\|src="nuvem.js"\|rel="manifest"' "$DEST/asbuilt.html" \
  | sed 's#<title>As-built</title>#<title>As-built · ambiente de teste</title>\n<meta name="claude:search" content="Cópia de teste do painel de as-built de obra: importa arquivos IFC de arquitetura e elétrica, monta as pranchas por apartamento, permite registrar desvios de paredes e pontos e gerar a prancha em PDF. Os dados ficam só no navegador.">#' > "$ART/index.html"
echo "Artefato em $ART"

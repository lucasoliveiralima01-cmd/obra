#!/bin/bash
# Monta uma cópia do site em modo local (sem login nem banco: tudo fica no navegador) para testar antes de publicar.
# Uso: testes/montar-teste.sh [pasta]   (padrão: testes/site)
set -e
cd "$(dirname "$0")/.."
DEST="${1:-testes/site}"
rm -rf "$DEST"; mkdir -p "$DEST"
cp *.html *.js *.css *.webmanifest *.png "$DEST"/ 2>/dev/null || true
cp -r icones novo "$DEST"/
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
# versão para publicar como artefato no Claude: o painel novo (As-built 2), sem banco (modo local)
ART="$(dirname "$DEST")/artefato"; rm -rf "$ART"; mkdir -p "$ART/icones"
cp "$DEST"/{app.js,estilo.css,asbuilt2.css,asbuilt2-motor.js,teste-ambiente.js,dxf-leitor.js,ab2-base.js,ab2-prancha.js,ab2-editor.js,ab2-cotas.js,ifc-leitor.js,asbuilt-extrator.js,asbuilt-prancha.js,ab2-disc.js,ab2-campo.js,ab2-painel.js} "$ART"/; cp icones/asbuilt.svg "$ART/icones/"
sed -e '/supabase-js@\|src="config.js"\|NUVEM_FERRAMENTA\|src="nuvem.js"/d' -e 's#<title>As-built</title>#<title>As-built, ambiente de teste</title>\n<meta name="claude:search" content="Ambiente de teste do novo painel de as-built de obra: carrega a planta de arquitetura em DXF do pavimento tipo, separa os apartamentos por final, liga e desliga peças e textos e gera a prancha em PDF no formato NBR. Os dados ficam só no navegador.">#' "$DEST/asbuilt2.html" > "$ART/index.html"
node testes/gerar-dxf.js "$DEST/exemplos/exemplo-arq.dxf" >/dev/null
echo "Artefato em $ART"

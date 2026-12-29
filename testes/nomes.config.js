/* Acha nome usado sem existir (a edição de pendência já parou por isso). Rodar: npx eslint -c testes/nomes.config.js "*.js" "novo/*.js" */
const nomes = l => Object.fromEntries(l.split(' ').map(n => [n, 'readonly']));
module.exports = [{ files: ['**/*.js'], languageOptions: { sourceType: 'script', ecmaVersion: 2024, globals: { ...require('globals').browser, ...require('globals').serviceworker,
  ...nomes('module require exports AppObra Casca CargaStart DXFLeitor EditorPlaca FachadaGerar Fim FotoGeo IFCReader JSZip MAPA_FICHA MAPA_MARGEM Mapa Mapas Marcas Material MaterialContas Nuvem PendFila Placa PlanoPDF PlanoSemana RelatorioPDF THREE TUTORIAL Versao XLSX polygonClipping') } }, rules: { 'no-undef': 'error' }, linterOptions: { reportUnusedDisableDirectives: 'off' } }];

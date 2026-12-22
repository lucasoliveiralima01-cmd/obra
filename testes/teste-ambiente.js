/* Só na cópia de teste (testes/montar-teste.sh coloca este script em cada página; o site no ar não tem).
   - Selo "Ambiente de teste" no canto, para não confundir com o site publicado.
   - Dentro do Claude a página não pode baixar arquivos direto: os downloads (prancha PDF, CSV, JSON, HTML)
     passam pelo Claude, que pergunta antes de salvar. Fora do Claude (navegador comum) nada muda. */
(function () {
  'use strict';
  const dentroDoClaude = () => !!(window.claude && window.claude.use);
  // guarda o conteúdo dos links blob: (a página costuma liberar o link logo depois do clique)
  const blobs = new Map(), criar = URL.createObjectURL.bind(URL);
  URL.createObjectURL = o => { const u = criar(o); if (o instanceof Blob) blobs.set(u, o); return u; };
  const salvar = async a => {
    try {
      const d = await window.claude.use('downloads'); if (!d) return console.warn('Downloads indisponíveis nesta visualização.');
      const data = blobs.get(a.href) || await (await fetch(a.href)).blob();
      await d.save({ filename: a.getAttribute('download') || 'arquivo', data });
    } catch (e) { console.warn('download', e && (e.code || e.message || e)); }
  };
  const ehDownload = a => dentroDoClaude() && a instanceof HTMLAnchorElement && a.hasAttribute('download');
  const clique = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (ehDownload(this)) return void salvar(this); return clique.call(this); };
  const disparar = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (ev) { if (ev && ev.type === 'click' && ehDownload(this)) { salvar(this); return false; } return disparar.call(this, ev); };
  document.addEventListener('click', ev => { const a = ev.target.closest && ev.target.closest('a[download]'); if (a && ehDownload(a)) { ev.preventDefault(); salvar(a); } }, true);

  // dentro do Claude confirm() é recusado (sempre "não"); no teste, toda confirmação é "sim" e o selo mostra a pergunta que o site faria
  const confirmar = window.confirm.bind(window);
  window.confirm = m => { if (!dentroDoClaude()) return confirmar(m); dizer('No site aparece esta pergunta (aqui a resposta é sempre sim):\n\n' + m); return true; };

  const s = document.createElement('div'), NOME = 'Ambiente de teste · dados só neste navegador'; let volta = null;
  const dizer = t => { s.textContent = t; clearTimeout(volta); volta = setTimeout(() => s.textContent = NOME, 9000); };
  const selo = () => { s.textContent = NOME;
    s.style.cssText = 'position:fixed;left:8px;bottom:8px;max-width:min(420px,calc(100vw - 36px));white-space:pre-line;z-index:99999;background:#b45309;color:#fff;font:600 12px/1.2 system-ui,sans-serif;padding:6px 10px;border-radius:6px;pointer-events:none;opacity:.92';
    document.body.appendChild(s); };
  if (document.body) selo(); else document.addEventListener('DOMContentLoaded', selo);
})();

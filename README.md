# Ferramentas da Obra

Site com ferramentas de engenharia e segurança que trabalham sobre o modelo IFC da obra:

- **Mapa de Risco** (NR-5): áreas com riscos por grupo e intensidade, símbolos de sinalização, hachuras, revisões e exportação das pranchas em PDF/PNG.
- **Mapa de Concretagem**: concretagens por pavimento e por caminhão, áreas e pilares concretados, corpos de prova e pendências de rompimento, revisões por pavimento e pranchas em PDF/PNG (com quadro de concretagens), além da exportação em Excel.

- **Mapa de Fachadas**: as 4 fachadas geradas do IFC da arquitetura (o IFC é lido no computador de quem importa; só imagens leves das fachadas vão para a nuvem). Camadas livres (chapisco, reboco, textura, pinturas…) com material e tempo de cura; cada aplicação é desenhada sobre a fachada com a data. O painel mostra o que está liberado, o que está em cura e quanto falta, as quebras de cura (camada seguinte aplicada antes do prazo) e as áreas prontas para a próxima etapa, com a área sem janelas e portas. Na cor por data, cada dia tem uma cor própria que foge das cores das áreas vizinhas. A etiqueta fica sempre dentro da área e pode ser arrastada (com a área selecionada). Exporta imagem e planilha (CSV).

- **As-built** (por apartamento-tipo): a Engenharia carrega a planta do tipo (DXF da arquitetura), confere o contorno e o desenho de cada final, que já saem fechados e com a laje técnica (dá para ajustar no editor, para todos os pavimentos ou só para um), diz em que pavimentos existe cada final e importa as disciplinas (IFC da elétrica, hidráulica, gás e climatização). As cotas são propostas sozinhas (de parede a parede e cada trecho de parede, sem atravessar porta); **Propor cotas** só acrescenta as que faltam, num final ou em todos; **Arrumar cotas** realinha as propostas do final sem perder as medidas nem mexer nas postas à mão. O alto da tela mostra o próximo passo de uma planta nova (pavimentos, estrutura, instalações, contornos, cotas, selo) e o botão **Medidos** abre o que já foi medido por pavimento e apartamento. Na obra, pelo celular ou tablet, a Engenharia escolhe o apartamento e a disciplina e mede cada cota e a altura de cada ponto **a partir do contrapiso**; diferença de 5 cm ou mais do projeto pede confirmação, e cada medida guarda quem mediu e quando. No celular e no tablet a medição tem tela própria: planta sempre à vista, teclado de números na tela, itens na ordem de caminhada (cômodo por cômodo, parede por parede), **Igual ao projeto** para o item, a parede ou o cômodo (com Desfazer) e foto da parede aberta, que sem sinal fica no aparelho e sobe depois. Os pontos podem ser movidos, apagados ou acrescentados. Gera a prancha as-built em PDF (A3 ou A4, escala automática, selo com a localização do apartamento no pavimento, assinatura e número da ART ou RRT; simbologia NBR na elétrica; número do desenho, quadro de revisões, data da última medida e norte opcional) e avisa o que ainda falta medir. O **caderno** junta num PDF todas as folhas do apartamento ou do pavimento. Os dados vão para o banco da obra, o que duas pessoas fazem ao mesmo tempo se soma, e as 5 últimas versões da planta ficam guardadas. Abre e mede sem sinal (sobe quando a internet volta).

- **Pendências de obra**: registro de pendências e retrabalhos com fotos (antes e depois), ofício de quem corrige, prioridade e prazo, serviços travados, fluxo (em avaliação →) aberta → em correção → corrigida → fechada, histórico, resumo e relatórios em PDF. Funciona sem sinal: o que é registrado fica no aparelho e sobe sozinho quando a conexão volta.

### Perfis e obras

Cada pessoa tem **um perfil** (escolhido em **Administração**) e vê **só as obras liberadas para ela** (o administrador vê todas):

| Perfil | Risco | Concretagem e Fachadas | Pendências | Modificações | Cerâmicas e Almoxarifado | Administração |
|---|---|---|---|---|---|---|
| **Administrador** | edita | edita | tudo o que a Engenharia faz, e fecha também as de segurança | edita | edita | sim |
| **Engenharia** | edita | edita | abre, edita, avalia as sugestões e fecha as que não são de segurança | registra, aprova e libera as frentes | edita tudo (estimativa, pallets, entregas) | não |
| **Segurança** (técnicos de segurança) | edita | não vê | registra pendências oficiais direto (sem passar pela Engenharia), avalia e fecha as de segurança | não vê | não vê | não |
| **Campo** | não vê | não vê | vê as dos seus **ofícios**, marca como corrigida (com foto) e **sugere** novas | vê as do seu ofício e dá **Estou ciente** | não vê | não |
| **Consulta** | só vê | só vê | só vê | só vê | só vê | não |
| **Almoxarifado** | não vê | não vê | não vê | não vê | recebe material, imprime etiquetas e registra entregas (vê a estimativa das cerâmicas) | não |

- **As-built**: Administrador e Engenharia preparam a base (planta, disciplinas, modelo da prancha), medem na obra e geram as pranchas; Consulta só vê. Os outros perfis não veem.
- **Ofícios** (Pedreiro, Eletricista, Impermeabilizador…) são obrigatórios para quem é de Campo e podem ser vários. Quem é da Segurança pode ter ofício também (ex.: Técnico de segurança), para receber as pendências desse ofício e ser escolhido como responsável. Técnico de segurança deve ficar no perfil **Segurança**, não em Campo; a Administração avisa quando isso acontece. A lista de ofícios fica em **Listas e regras → Ofícios**.
- **Pendência de segurança**: a Segurança registra e escolhe quem corrige. Quando a Engenharia vê uma não conformidade de segurança, marca **É de segurança do trabalho** e ela vai **em avaliação** para a Segurança, que escolhe quem corrige e encaminha. Quem dá a baixa final é a Segurança.
- **Sugestão de Campo**: quem é de Campo registra o que encontrou; a pendência fica **em avaliação** até a Engenharia aprovar (escolhendo quem corrige) ou não aprovar (com o motivo, que volta para quem sugeriu).

Essas regras ficam no banco (RLS), não só na tela.

A obra **Start** é criada sozinha, com o modelo IFC, o mapa de risco do térreo e as concretagens já registradas, na primeira vez que alguém da Engenharia (ou um administrador) abre a lista de obras.

Como funciona:

1. A pessoa entra com login e escolhe a **obra** (cada cartão mostra um resumo: pendências abertas e vencidas, última concretagem, última revisão do mapa de risco) ou cadastra uma nova, com nome e modelo IFC.
2. Na página da obra, escolhe a **ferramenta**. Dentro da ferramenta, as abas no topo trocam de ferramenta na mesma obra, e um toque no nome da obra abre a lista para trocar de obra. As ações secundárias e o tema (automático, claro ou escuro) ficam no menu **⋯**.
3. O modelo fica guardado **na obra** e serve para todas as ferramentas. Ele só precisa ser enviado uma vez.
4. Cada ferramenta guarda os próprios dados de cada obra. Todos da equipe veem a mesma versão.
5. Se duas pessoas alteram o mesmo item ao mesmo tempo, o painel avisa e deixa escolher qual versão fica.

Se o `config.js` ficar vazio, o site abre sem login, no **modo local**. Nesse caso tudo fica só no navegador de quem abriu e não há cadastro de obras.

## Pendências técnicas (para depois)

- [ ] **As-built: pontos de personalização em outra cor na prancha.** Ponto elétrico acrescentado ou mudado de lugar a pedido do cliente (Modificações) sai numa cor própria, com legenda, para o cliente ver o que é do projeto e o que veio do pedido dele. Hoje a prancha sai toda em preto (a diferença de obra x projeto não aparece para o cliente, de propósito); a cor nova é só para o que for personalização, não para desvio de execução. Falta decidir como marcar o ponto como personalização (ligar à modificação do apartamento ou marcar na hora de mover/acrescentar).
- [ ] **Página inicial:** as consultas já saem juntas, só com as colunas usadas, e as obras aparecem antes do resumo. Falta medir no celular (aba Rede do navegador) se ainda há algo lento.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html` | Página inicial: escolha da ferramenta e da obra, cadastro de obras |
| `risco.html` | Mapa de Risco |
| `concretagem.html` | Mapa de Concretagem |
| `pendencias.html` | Pendências de obra |
| `asbuilt2.html`, `ab2-*.js`, `dxf-leitor.js` | As-built: tela (base, medições, prancha, modelo), leitor de DXF, editor, cotas, disciplinas e prancha em PDF. Grava no banco em `registros` (painel `asbuilt:<obra>`: `ab2/tipoA`, `ab2/modelo`, `ab2u/<apto>`, `ab2f/<foto>`) e a planta e as fotos em `arquivos/asbuilt/<obra>/` |
| `asbuilt-extrator.js`, `asbuilt-prancha.js` | As-built: pontos das disciplinas nos IFCs e símbolos NBR com a legenda |
| `fachadas.html` | Mapa de Fachadas |
| `conferencia.html`, `fvq-voz.js`, `fvq-modelos.js` | Conferências (FVQ) por voz: tela, entendedor da fala e fichas |
| `planejamento.html`, `plan-pdf.js` | Planejamento: lê o PDF do médio prazo e do PCP, semana e dia, erros, histórico e frentes |
| `ifc-leitor.js`, `fachada-gerar.js` | Leem o IFC da arquitetura e geram as imagens das fachadas (só carregam na hora de gerar) |
| `sw.js` | Guarda as páginas no aparelho para as pendências abrirem sem sinal |
| `start.js`, `start-concretagem.js` | Dados da obra Start (modelo IFC, mapa de risco e concretagens). Baixados só quando usados (carga inicial ou modelo de exemplo) |
| `foto-geo.js` | Fotos com data, hora e local: marca no canto da foto e GPS no próprio arquivo (EXIF). Endereço pelo OpenStreetMap (gratuito) |
| `config.js` | Onde você cola o endereço e a chave do Supabase |
| `nuvem.js` | Login, perfil de quem entrou, cadastro de obras e conexão com o banco (não precisa mexer) |
| `estilo.css` | Cores e fontes comuns a todas as páginas (tema claro e escuro) |
| `banco.sql` | Atualização do banco (passos recentes). É o arquivo que se roda a cada mudança |
| `banco-instalacao.sql` | Base do banco (passos 1 a 21: tabelas, regras de acesso e pasta de arquivos). Só para banco novo |
| `admin.html`, `listas.html` | Administração (pessoas, perfis, obras, dados) e Listas e regras (ofícios, problemas, locais…) |
| `supabase/functions/` | Funções `notificar` (avisos) e `usuarios` (convites, backup e limpeza da lixeira) |
| `testes/` | Testes (rodam sozinhos a cada envio). `testes/lab/` monta o site com um banco de mentira no próprio computador: `node testes/lab/lab.js 1` abre em http://localhost:4410 (senha de todos: `teste`) |

## Atualizar o banco (quem já usa o sistema)

**Automático:** quando o `banco.sql` muda no `main`, o GitHub roda o arquivo no Supabase (workflow **banco**). Ele vê sozinho o que o banco já tem e aplica só o que falta; se um passo falhar, o banco fica como estava e o GitHub avisa por e-mail. Para rodar na hora: **Actions → banco → Run workflow**. As funções `notificar` e `usuarios` vão do mesmo jeito (workflow **funcoes**).

Os dois usam o segredo `SUPABASE_ACCESS_TOKEN` (no GitHub: **Settings → Secrets and variables → Actions**), um token criado em supabase.com → **Account → Access Tokens**. Se o token vencer, crie outro e troque o segredo.

**À mão** (sem o segredo, ou se o workflow falhar):

1. No Supabase, abra **SQL Editor → New query**, cole o `banco.sql` **inteiro** e clique em **Run** (não precisa trocar o e-mail do começo). Rodar de novo não estraga nada.
2. Se a mudança pedir, republique as funções `notificar` e `usuarios` (veja abaixo).

Se o banco estiver desatualizado, a página de **Administração** avisa no topo.

**Desta versão (perfis e obras):** rode o `banco.sql` e republique as duas funções. Quem já tinha acesso ganha um perfil a partir do acesso e do cargo de antes (Editar + Engenharia → Engenharia, Só visualizar sem cargo → Consulta, encarregado → Campo…) e continua vendo as obras que já existiam; quem é de Campo fica nas obras em que estava cadastrado como funcionário. Depois, confira cada pessoa em **Administração**.

### Backup e lixeira

- **Backup**: todo domingo de madrugada uma cópia dos dados é guardada no Supabase (ficam as 8 últimas). Em **Administração → Dados** dá para baixar os dados (JSON) e todos os arquivos (ZIP) a qualquer momento; guarde essas cópias fora do Supabase de vez em quando. Se uma cópia automática falhar, os administradores recebem aviso, o motivo fica em **Atividade** e a cópia anterior continua guardada.
- **Restaurar uma cópia**: num banco novo, rode o `banco-instalacao.sql` e o `banco.sql` e depois `testes/restaurar.sh <copia.json> "<Connection string do Supabase>"` (precisa do `psql`). Ou volta tudo ou nada muda, e ele recusa banco que já tem dados. Não vêm na cópia: os arquivos (baixe o ZIP em **Dados** e suba de novo na pasta `arquivos`), as contas (convide as pessoas com o mesmo e-mail: perfil e obras voltam sozinhos) e a configuração dos avisos.
- **Lixeira**: obras e pendências excluídas, pendências não aprovadas e mapas resetados ficam 30 dias em **Administração → Dados** (dá para restaurar) e depois são apagados de vez, junto com os arquivos. **Resetar o mapa** (Risco ou Concretagem) é só para administradores.
- **Local na planta**: as plantas dos pavimentos são geradas sozinhas quando alguém que edita o **Mapa de Risco** abre o mapa da obra (e de novo quando o modelo IFC muda).

## Passo a passo (instalação nova)

### 1. Criar o banco no Supabase

1. Crie uma conta em [supabase.com](https://supabase.com) e um projeto novo (o plano gratuito serve para começar).
2. No projeto, abra **SQL Editor → New query**.
3. Abra o `banco-instalacao.sql`, troque `SEU_EMAIL@exemplo.com` (no começo) pelo seu e-mail, cole tudo no editor e clique em **Run**. Você vira o primeiro administrador.
4. Numa query nova, cole o `banco.sql` inteiro e clique em **Run** (traz os passos recentes).
5. Vá em **Project Settings → API** (ou **Data API / API Keys**) e copie:
   - **Project URL**, só o endereço, sem `/rest/v1/` no fim;
   - a chave **anon / publishable** (nunca a `service_role` / `secret`).

### 2. Configurar o login

1. Em **Authentication → URL Configuration**:
   - **Site URL**: o endereço do GitHub Pages, por exemplo `https://seu-usuario.github.io/obra/`
   - **Redirect URLs**: adicione o mesmo endereço.
2. Em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up**. Assim só entra quem você cadastrar.
3. Crie o seu usuário em **Authentication → Users → Add user → Create new user**, com o seu e-mail e uma senha.

### 3. Preencher o `config.js`

```js
supabaseUrl: 'https://abcdxyz.supabase.co',
supabaseAnonKey: 'sb_publishable_...',
```

Confira as aspas e as vírgulas. Se o arquivo tiver um erro de digitação, o site mostra um aviso na tela.

### 4. Publicar no GitHub Pages

1. Envie os arquivos para o repositório (pelo GitHub Desktop: **Commit** e depois **Push origin**).
2. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`, e salve.
3. Em um ou dois minutos o link aparece no topo da página de Pages. Abra e entre com o seu e-mail e a sua senha.

> No plano gratuito do GitHub, o Pages exige repositório público. Isso expõe só o código. Os dados das obras ficam no Supabase, protegidos pelo login.

## App instalável e avisos (notificações)

O site pode ser instalado como app: no Chrome ou no Edge aparece o botão **Instalar app** no topo (ou use o menu do navegador → Instalar). No iPhone: Safari → **Compartilhar** → **Adicionar à Tela de Início**. No iPhone, os avisos só funcionam com o app instalado assim.

Cada pessoa liga os avisos no próprio aparelho pelo botão **🔔 Avisos** do painel de Pendências. Quem recebe o quê:

- **Nova pendência** → quem foi escolhido para corrigir (ou todos de Campo daquele ofício na obra).
- **Sugestão de Campo** → Engenharia da obra; **pendência de segurança encaminhada** → Segurança da obra.
- **Sugestão não aprovada** → quem sugeriu, com o motivo.
- **Marcada como corrigida** → Engenharia (ou Segurança, nas de segurança).
- **Reprovada ou reaberta** → quem corrige, com o motivo.
- **Continua na reinspeção** → quem corrige: um aviso por andar no dia, e não um por pendência.
- **Modificação alterada depois de aprovada** (instrução, equipe, lugar ou projeto) → a equipe do serviço, que confirma a ciência de novo; **cancelada** → as equipes e quem já tinha confirmado.
- **Todo dia às 8h** → vencidas para quem corrige (e para a Segurança, nas de segurança) e um resumo para a Engenharia.

Cada pessoa só recebe avisos das obras liberadas para ela.

Configuração (uma vez, no Supabase):

1. **SQL Editor**: rode o `banco.sql` (se ainda não rodou) e depois a linha `update public.push_config ...` do arquivo `segredos-push.txt` (gerado no seu computador, fora do GitHub).
2. **Edge Functions → Deploy a new function → Via Editor**: nome `notificar`, cole o conteúdo de `supabase/functions/notificar/index.ts` e publique. Nos detalhes da função, desligue **Verify JWT** (a função confere o acesso sozinha).
3. **Edge Functions → Secrets**: crie `VAPID_PUBLIC`, `VAPID_PRIVATE`, `VAPID_SUBJECT` e `AVISO_SEGREDO` com os valores do `segredos-push.txt`.
4. No painel de Pendências: **🔔 Avisos → Ligar avisos → Enviar teste**.

A chave pública das notificações fica no `config.js` (`vapidPublica`); a privada, só nos segredos do Supabase. Se gerar chaves novas, quem já tinha ligado os avisos precisa ligar de novo.

## Dar acesso a outras pessoas

**Pelo site (administradores):** o botão **Administração** abre a página `admin.html`:

- **Pessoas**: um cartão por pessoa com o **perfil** (Administrador, Engenharia, Segurança, Campo ou Consulta), os **ofícios** (só para Campo) e as **obras** dela. Cada toque salva na hora. Filtros por perfil, “aguardando liberação”, “convite não aceito” e “sem obra”; ações para **enviar link de senha**, **reenviar convite**, **bloquear acesso** e **excluir conta**.
- **+ Convidar pessoa**: e-mail, nome, perfil, ofícios e obras num passo só; o convite sai por e-mail.
- **Atividade**: quem mudou o perfil ou as obras de quem, convites, links de senha, exclusões e lixeira.
- **Dados**: espaço usado, backup e lixeira.
- **Ofícios e listas**: abre **Listas e regras** (ofícios, tipos de problema, locais…). Quem corrige mas **não usa o sistema** é cadastrado em **Listas e regras → Funcionários** de cada obra; quem usa o sistema com perfil Campo aparece lá sozinho.

Quem cria a obra já entra nela. Para colocar outras pessoas na obra nova, marque a obra no cartão de cada uma.

Para convidar e excluir contas pelo site, publique também a Edge Function `usuarios` (mesmo jeito da `notificar`: **Edge Functions → Deploy a new function → Via Editor**, nome `usuarios`, cole `supabase/functions/usuarios/index.ts`, publique e desligue **Verify JWT**). Ela não precisa de segredos novos. Sem ela, o resto da página funciona e o convite pode ser feito pelo Supabase (**Authentication → Users → Invite user**); depois, a pessoa aparece em **Administração** como “aguardando liberação”.

Quem tem login mas ainda não foi liberado vê a mensagem "Acesso pendente" e não enxerga nenhum dado.

**Nomes:** no primeiro acesso, cada pessoa informa como quer ser chamada. Depois dá para mudar clicando no próprio nome no topo da página. O administrador também pode mudar o nome de qualquer pessoa na Administração.

## Links

- `.../obra/`: página inicial (escolher a ferramenta)
- `.../obra/?ferramenta=risco`: lista de obras do Mapa de Risco
- `.../obra/risco.html?obra=residencial-x`: Mapa de Risco da obra `residencial-x`

O endereço da obra (`residencial-x`) é criado a partir do nome e não muda quando a obra é renomeada.

## Incluir uma ferramenta nova

1. Crie a página, por exemplo `concretagem.html`. Antes do `nuvem.js`, coloque `<script>window.NUVEM_FERRAMENTA='concretagem'</script>`.
2. Em `index.html`, na lista `FERRAMENTAS`, preencha `pagina: 'concretagem.html'`.
3. Na página, `Nuvem.obras.obter(Nuvem.obraId)` traz o nome e o modelo IFC da obra, e `Nuvem.db` guarda os dados da ferramenta separados por obra.
4. Diga quais perfis veem e editam a ferramenta: em `nuvem.js` (listas `VE` e `EDITA`), em `app.js` (lista `FERR`) e, no banco, na função `ferramenta_ok` (um passo novo no fim do `banco.sql`).

## Bom saber

- **Modelo IFC**: é compactado antes de subir. Um IFC de 1,3 MB vira cerca de 0,3 MB. O limite é 50 MB já compactado.
- **Alteração ao mesmo tempo**: se outra pessoa salvou o mesmo item depois que você o abriu, o painel mostra a versão dela e pergunta se você quer manter a dela ou gravar a sua por cima.
- **E-mails do Supabase** (convite, "esqueci minha senha"): o envio gratuito tem limite baixo por hora. Se a equipe for grande, prefira **Create new user**.
- **Projetos gratuitos do Supabase** ficam pausados depois de um tempo sem uso. Se o site parar de conectar, entre no Supabase e reative o projeto.
- **Logo no carimbo**: na janela **Exportar PDF**, use o campo **Logo da empresa ou da obra no carimbo**.
- **Zoom no celular**: a página não amplia com pinça nem com toque duplo, para a tela não sair do lugar. Ampliam só os mapas de desenho, a planta da pendência e a foto aberta em tela cheia.
- **Pendências no iPhone**: a pendência fica guardada no aparelho até subir. Se o Safari não deixar guardar (modo privado, ou ao voltar da câmera), ela sobe direto, desde que haja sinal.
- **Relatórios de pendências em PDF** (botão **Relatório PDF** e, na ficha, **⋯ → Exportar PDF**): *Consolidado* (duas pendências por página, blocos de tamanho fixo), *Individual* (uma página por pendência, com a planta e o encerramento), *Fotográfico* e *Lista detalhada*. Fotos além de quatro por categoria e textos longos vão para os anexos. O desenho fica em `relatorio-pdf.js`; o logo, a empresa e o endereço ficam guardados em cada aparelho.
- **Modificações** (`personalizacoes.html`): pedidas pelos compradores em cada apartamento (ex.: fechar uma porta do banheiro). Cada uma lista os **serviços afetados**, a equipe (ofício) e a instrução. Aprovada, a equipe de cada serviço recebe o aviso e precisa tocar em **Estou ciente** (ou a Engenharia registra quem foi avisado). Na aba **Frentes de trabalho** (serviço × pavimento) dá para marcar a **data prevista**: o sistema avisa 7 dias antes (no Meu dia e no celular, 5 dias antes) se ainda falta ciência, e a frente só é **liberada** com todas as ciências ou com uma justificativa registrada. As Pendências mostram quando o apartamento é personalizado.
- **Conferências (FVQ)** (`conferencia.html`, `fvq-voz.js`, `fvq-modelos.js`): conferência dos serviços pelas fichas de verificação, **por voz e sem custo** (usa a voz e o reconhecimento de voz do próprio navegador, sem IA). O celular pergunta cada item com frases variadas e entende a resposta do jeito que se fala (“tá ok”, “tá torto”, “deu 3 milímetros”, “uns 10”), várias respostas numa frase (“o local tá limpo e o protótipo também”) e comandos: *pula*, *volta*, *repete*, *não se aplica*, *quanto falta*, *pausa*, *o resto tá tudo ok* (só para itens simples; críticos e medidas são perguntados um a um) e *encerrar*. Medida fora da tolerância vira não conforme. No não conforme pergunta o que está errado, abre a câmera (*tira* fotografa, sem tocar) e abre a pendência já preenchida (apto, cômodo citado, ofício da ficha, fotos). Tudo funciona também por botões ou digitando. A conferência fica guardada (itens, medidas, pendências). Fichas cadastradas em `fvq-modelos.js` (FVQ-030 Plaqueamento de shaft em drywall). Só o Administrador acessa.
- **Planejamento** (`planejamento.html`): a Engenharia anexa o PDF do **médio prazo** (e o do **PCP** da semana); o sistema lê as atividades, datas, equipes e os avisos de cada disciplina, mostra uma revisão (erros, locais e serviços que não reconheceu, o que mudou desde a versão anterior) e importa. Na aba **Semana**: o que começa e termina em cada dia, as tarefas do PCP por equipe, as atrasadas e o que **preparar para a semana seguinte** (com a ciência das modificações e a liberação da frente). **Revisar** aponta erros no planejamento (término antes do início, ano trocado, fora da sequência, serviço que começa antes do anterior no mesmo pavimento). Cada atividade guarda o **histórico** de datas e quantas vezes foi reprogramada. As **Frentes de trabalho** (serviço × pavimento) ficam aqui, com a data vinda do médio prazo; a liberação continua dependendo do “Estou ciente” das Modificações. Na Semana, a Engenharia marca com **✓** o que já foi concluído (vale mesmo que o PDF seguinte ainda não traga como concluído; dá para desfazer). Em **Revisar**, cada erro tem **Corrigir datas** (a correção continua valendo enquanto o PDF trouxer a mesma data errada) ou **Está certo**. Na engrenagem: **Ligações de serviços e locais** (trocar vale na hora), **Desfazer a última importação** e **Zerar o planejamento**; no Histórico dá para excluir um PCP. Todos os perfis veem; só Administrador e Engenharia importam e alteram. O PDF de cada versão fica guardado.
- **Cerâmicas** (`ceramicas.html`): estoque por **pallet** com os dados da etiqueta (qualidade, tonalidade, tamanho/calibre, lote, PLT…) e a foto da etiqueta. O código quadrado da etiqueta (DataMatrix) traz só a **série** do pallet, então o pallet é registrado uma vez ao chegar; depois, o almoxarifado toca em **Ler etiqueta**, aponta o celular para o código e só escolhe **para quem** (os funcionários de ofício Azulejista aparecem primeiro), **para onde** (pavimento → apartamento → ambiente, pelo final: o 01 tem banheiro social e suíte) e **quantas caixas**. Uma entrega pode ir para **vários locais**: a quantidade tem que bater com o que os locais marcados ainda precisam pela estimativa (nem menos, nem mais; só a última caixa pode sobrar peças). **Uma partida por andar**: se o andar já recebeu uma tonalidade/tamanho/lote do produto, outra partida dele não entra (o banco recusa; só a Engenharia libera, com justificativa registrada). O saldo é guardado em peças (caixa + peças avulsas) e nunca fica negativo. A aba **Estimativa** calcula as peças de cada ambiente (área ÷ área da peça; rodapé pela peça cortada em tiras) com **margem de perda** ajustável, e a aba **Apartamentos** compara o entregue com o estimado e avisa quando um ambiente recebeu **duas partidas** (tonalidade, tamanho ou lote diferentes). O leitor usa o do navegador (Android) ou a biblioteca zxing-wasm (iPhone); sem câmera ao vivo, dá para tirar uma foto da etiqueta ou digitar o número.
- **Almoxarifado** (`almoxarifado.html`): estoque geral de **qualquer material** da obra. Cada material ganha um **código do sistema** (M0001, M0002…, gerado pelo banco) e uma **etiqueta com QR Code** para colar na prateleira, impressa em **folha A4 comum, preto e branco** (pequena: 21 por folha; grande: 8 por folha; recorte nas linhas tracejadas). O QR guarda um link da página, então até a câmera comum do celular abre o material. Materiais com **código de barras** na embalagem podem ter um ou vários códigos ligados (outro fornecedor, ou a caixa fechada: "cada leitura = 50"). Tocar em **Ler código** e ler o QR ou o código de barras abre a **entrega**: para quem (funcionários cadastrados, próprios e terceiros, ou **pessoas avulsas com empresa/empreiteira**, cadastradas na hora), quantidade e, opcionalmente, para onde (pavimento e local). Depois da entrega, **Ler outro item** mantém a mesma pessoa. Código desconhecido: **receber material novo** com ele ou **ligá-lo** a um material existente. Também tem devolução, perda (com motivo), **contagem** (inventário: grava a diferença como ajuste), **estoque mínimo** (aviso no topo e na página inicial), **validade** por recebimento (aviso 30 dias antes) e o histórico filtrável por pessoa ou empresa, com o total que cada uma retirou. O saldo nunca fica negativo (o banco confere); desfazer: quem registrou, em 24 h, ou a Engenharia.

# Tomo — Especificação de Produto e Arquitetura

| | |
| --- | --- |
| **Versão do documento** | 1.0 |
| **Data** | 25/12/2026 |
| **Status** | Aprovado para implementação |
| **Produto** | Tomo *(nome provisório)* |
| **Plataforma da v1.0** | Windows 11 (x64), com arquitetura portável |
| **Stack** | Go 1.27 · Wails v3.2.x · React 18 + TypeScript + Vite 8 · Fluent UI React v9 · CodeMirror 6 |

> **Sobre o nome.** "Tomo" é um nome de trabalho (binário `tomo.exe`, CLI `tomo`, dados em `%APPDATA%\Tomo`). Antes de qualquer distribuição pública, verificar disponibilidade de marca e de pacote. No código, o nome fica numa única constante de marca — nunca espalhado em strings.

## Sumário

1. [Visão e princípios](#1-visão-e-princípios)
2. [Stack e decisões de arquitetura](#2-stack-e-decisões-de-arquitetura)
3. [Escopo por fase e critérios de aceitação](#3-escopo-por-fase-e-critérios-de-aceitação)
4. [Modelo de produto: arquivo, pasta, sessão](#4-modelo-de-produto-arquivo-pasta-sessão)
5. [Experiência e interface](#5-experiência-e-interface)
6. [Markdown, wikilinks e índice](#6-markdown-wikilinks-e-índice)
7. [Arquivos: leitura, escrita e conflitos](#7-arquivos-leitura-escrita-e-conflitos)
8. [CLI e ciclo de vida](#8-cli-e-ciclo-de-vida)
9. [Arquitetura técnica](#9-arquitetura-técnica)
10. [Roadmap detalhado pós-v1.0](#10-roadmap-detalhado-pós-v10)
11. [Riscos e mitigações](#11-riscos-e-mitigações)
12. [Decisões em aberto](#12-decisões-em-aberto)
- [Apêndice A — Referências](#apêndice-a--referências)
- [Apêndice B — Checklist manual de aceite (v1.0)](#apêndice-b--checklist-manual-de-aceite-v10)

**Convenções normativas.** DEVE = obrigatório; NÃO DEVE = proibido; PODE = opcional. Requisitos têm identificadores (`RF-*` funcional, `RNF-*` não funcional) e critérios de aceitação (`AC-*`) testáveis. Quando este documento e o protótipo visual divergirem, vale este documento; o protótipo (`prototipo.html`) é a referência de direção visual e de tom, não de estado funcional.

---

## 1. Visão e princípios

### 1.1 O que é o Tomo

Tomo é um editor e leitor de documentos de texto para desktop, com foco em Markdown, que abre arquivos e pastas comuns do sistema — **sem cofre**, sem banco de dados proprietário e sem cerimônia de onboarding. A experiência lembra a do Obsidian (árvore de arquivos, abas, leitura renderizada, wikilinks, backlinks, outline, quick switcher e paleta de comandos), mas o modelo de dados é o do sistema de arquivos: **o arquivo é a fonte da verdade**.

O app é chamável pela linha de comando: `tomo arquivo.md` abre o arquivo; `tomo .\caderno` abre a pasta. Se já existir uma instância aberta, o comando entrega os argumentos a ela e encerra — sem abrir uma segunda janela.

### 1.2 Princípios de produto

| # | Princípio | Implicação prática |
| --- | --- | --- |
| P1 | **Arquivos primeiro** | Markdown e TXT comuns, em pastas comuns. Nenhum formato proprietário, banco ou metadado obrigatório dentro da pasta do usuário. |
| P2 | **Sem cofre** | A pasta aberta é o workspace *implícito*. A UI nunca usa as palavras "cofre" ou "vault"; não há tela de criação de workspace. |
| P3 | **Local-first e silencioso** | Nenhuma telemetria, conta ou chamada de rede iniciada pelo app na v1.0. Conteúdo remoto só carrega por ação explícita. |
| P4 | **Teclado primeiro** | Toda ação frequente tem atalho e aparece na paleta de comandos. O mouse é conforto, não requisito. |
| P5 | **CLI é cidadã de primeira classe** | `tomo arquivo.md` e `tomo pasta` são o caminho mais curto para abrir algo; o comportamento é previsível e documentado em `--help`. |
| P6 | **Nativo no Windows, portável por dentro** | Visual Fluent 2, Mica, Segoe UI Variable e integração com Explorer/Lixeira no Windows. Operações de SO ficam atrás de uma camada de plataforma. |
| P7 | **Simples por fora, completo por dentro** | Poucos conceitos (arquivo, pasta, aba, painel) e recursos bem-acabados em vez de um marketplace de plugins. |
| P8 | **Nunca perder trabalho** | Escrita atômica, autosave, detecção de conflito externo e nenhuma sobrescrita silenciosa. |

### 1.3 Não-objetivos (v1.x)

- Vaults, cofres, bancos de dados de notas, workspaces nomeados.
- Sync, nuvem, contas, colaboração, publicação.
- Marketplace/ecossistema de plugins e temas de terceiros.
- Mobile, web ou servidor.
- Edição de `.docx`, `.pdf`, `.odt` ou planilhas; leitura deles fica no roadmap.
- Renderização de HTML bruto embutido em Markdown, execução de scripts em notas ou em SVGs.
- IA, chat, geração de texto, telemetria.
- Editor WYSIWYG completo ou paridade total com o Live Preview do Obsidian (ver fases).

### 1.4 Glossário

| Termo | Significado |
| --- | --- |
| **Raiz (root)** | Pasta que delimita o workspace ativo. Caminhos persistidos (abas, sessão, índice) são relativos a ela. |
| **Modo pasta** | A janela tem uma raiz e o índice cobre os arquivos dela. |
| **Modo arquivo único** | Aba(s) abertas sem indexar a pasta; árvore oculta; wikilinks desativados. |
| **Nota** | Arquivo Markdown (`.md`, `.markdown`, `.mdown`) dentro da raiz. |
| **Documento** | Qualquer arquivo aberto numa aba: nota, TXT ou imagem. |
| **Buffer** | Conteúdo em memória de um documento aberto, editável e ainda não necessariamente igual ao disco. |
| **Vault** | Termo do Obsidian que o Tomo deliberadamente não usa. |
| **Índice** | Estrutura em memória (no Web Worker) com arquivos, headings, links, tags, aliases e texto plano, alimentada pelo backend. |
| **Quick switcher** | Busca fuzzy de arquivos para abrir ou trocar de aba (`Ctrl+O`). |
| **Paleta de comandos** | Lista fuzzy de ações do app (`Ctrl+P`). |

---

## 2. Stack e decisões de arquitetura

### 2.1 Decisões (ADRs resumidas)

| ID | Decisão | Status | Justificativa |
| --- | --- | --- | --- |
| ADR-01 | **Go 1.27 + Wails v3.2.x** como runtime desktop | Aceita | Stack já exercitada em spike interno no Windows 11; v3 estável desde out/2026; `SingleInstance` nativo com args + `cwd`; binário único com frontend embutido; Go é forte em CLI, filesystem, watcher e concorrência. |
| ADR-02 | **Versão do Wails fixada** (`v3.2.x` exato no `go.mod` e na CLI) | Aceita | v3 é recente (v3.0.0 em 26/10/2026; v3.2.0 em 23/12/2026); atualização é mudança deliberada com reteste de single-instance, menus e diálogos. |
| ADR-03 | **Frontend React 18 + TypeScript + Vite 8 + Fluent UI React v9** | Aceita | Fluent 2 dá tokens, componentes acessíveis e visual Windows 11 sobre uma base madura e enxuta (React 18 + Vite 8). Componentes próprios apenas onde o Fluent não cobre (editor, árvore, abas). |
| ADR-04 | **CodeMirror 6** como editor | Aceita | Leve, extensível, parser Lezer para Markdown com extensões customizadas (wikilink, tag); base do próprio Obsidian; Monaco é pesado e não expõe o parser de Markdown. |
| ADR-05 | **unified/remark/rehype no frontend como parser canônico** | Aceita | Uma única gramática para leitura, preview dividido, extração de links/tags/headings e busca. O Go não parseia Markdown (evita duas gramáticas divergindo). |
| ADR-06 | **Indexação em Web Worker** | Aceita | Mantém digitação e rolagem fluidas em pastas grandes; o worker recebe conteúdo em lotes do Go e devolve entradas de índice. |
| ADR-07 | **Estado do frontend com Zustand** | Aceita | Pequeno, tipado, sem boilerplate; stores separadas por domínio. |
| ADR-08 | **Nenhum metadado na pasta do usuário** | Aceita | Configuração, sessões e cache vivem em `%APPDATA%\Tomo`. A única escrita na pasta aberta é conteúdo de documento criado/editado pelo usuário. |
| ADR-09 | **Fontes empacotadas localmente** | Aceita | Sem CDN. Segoe UI Variable e Cascadia Code/Mono vêm do Windows 11; fallbacks do sistema para futuras plataformas. |
| ADR-10 | **Sem auto-update na v1.x** | Aceita | Distribuição manual (portable + instalador). Atualização automática exige assinatura de código e servidor de releases. |

### 2.2 Alternativas descartadas

| Alternativa | Por que não |
| --- | --- |
| **Tauri v2** (Rust) | Tecnicamente viável e mais maduro em ecossistema, porém exigiria backend em Rust, sem ganho relevante para este produto; fica como plano B se o projeto migrar para Rust. Tauri v3 ainda é alpha em dez/2026. |
| **Neutralinojs** | Leve, mas sem single-instance nativo (issue aberta desde 2022) — exigiria reconstruir IPC, forwarding de args e associações de arquivo; ecossistema fraco para indexação. |
| **Electron** | Binário e memória muito maiores, sem vantagem para um app local-first. |
| **markdown-it** | Mais simples, porém a árvore mdast do unified dá extração de metadados mais limpa e uma única passada para HTML + links + headings. |
| **goldmark/comrak no backend** | Duplicaria a gramática de Markdown e divergiria em wikilinks/frontmatter. |
| **Monaco** | Pesado, modo Markdown só de highlight, sem ganchos para sintaxe inline customizada. |

### 2.3 Premissas e restrições

- **WebView2** é pré-requisito no Windows 11 (já vem instalado). O instalador DEVE detectar a ausência e orientar a instalação do Evergreen Bootstrapper.
- O Wails v3 é jovem: recursos usados devem ser cobertos por testes manuais de fumaça no executável real (não só no `vite dev`), especialmente single-instance, diálogos nativos, menus de contexto e arrastar-e-soltar arquivos na janela.
- Frontend sempre empacotado (`frontend/dist` embutido via `embed.FS`); nenhum servidor local em produção.
- A janela usa WebView2 com `windowsgui`; implicações de console estão na seção 8.5.
- Sem dependência de Node em tempo de execução para o usuário final.
- Código e identificadores em inglês; UI e documentação de usuário em pt-BR (seção 5.16).

---

## 3. Escopo por fase e critérios de aceitação

### 3.1 v1.0 — Fundação (primeira versão distribuível)

**Abertura e workspace**
- `tomo` sem argumentos restaura a última sessão (ou mostra Boas-vindas).
- `tomo arquivo.md`, `tomo pasta`, `tomo .`, múltiplos caminhos; forward para instância existente.
- Modos pasta e arquivo único com as regras da seção 4.2; Boas-vindas, Recentes, abrir arquivo/pasta, arrastar e soltar na janela.

**Janela e abas**
- Janela única com árvore à esquerda, editor/leitura ao centro, painel direito, barra de status; painéis redimensionáveis e colapsáveis; larguras/estado lembrados.
- Abas com dirty indicator, fechar (flush do autosave), reordenar por arrastar, menu de contexto, reabrir última fechada, um único tab por caminho.
- Tema Claro/Escuro/Sistema; Mica no Windows 11 com fallback sólido.

**Arquivos**
- Árvore de pastas e arquivos suportados (pastas primeiro, ordem alfabética pt-BR), expandir/colapsar persistido, revelar ativo, navegação por teclado.
- Nova nota, nova pasta, renomear (inline), mover para pasta, excluir para a Lixeira do Windows, revelar no Explorer, copiar caminho.
- Imagens `.png .jpg .jpeg .gif .webp .svg` em aba de visualização somente leitura.

**Editor (fonte)**
- CodeMirror 6 para Markdown e TXT; syntax highlighting de Markdown com marcadores esmaecidos (nada oculto); realce de wikilinks resolvidos/não resolvidos/ambíguos; busca e substituição no arquivo; undo/redo; atalhos de formatação; modo Vim opcional.
- Autosave com debounce, escrita atômica, preservação de EOL/BOM, detecção de conflito externo.

**Leitura e visualização dividida**
- Renderização a partir do buffer: CommonMark + GFM (tabelas, tarefas, riscado, autolinks, notas de rodapé), frontmatter como cartão de propriedades, atributos `data-source-line`, code highlight estático, imagens locais, wikilinks e tags.
- Visualização dividida editor | leitura redimensionável, preview a partir do buffer não salvo.
- HTML bruto não é renderizado (exibido como texto). Conteúdo remoto bloqueado.

**Navegação e conhecimento**
- Quick switcher (`Ctrl+O`), paleta de comandos (`Ctrl+P`), busca na pasta (`Ctrl+Shift+F`), outline e backlinks.
- Wikilinks `[[Nota]]`, `[[Nota|rótulo]]`, `[[Nota#Título]]`, `[[#Título]]`; resolução por caminho ou nome; ambiguidade explícita; criação de nota ao clicar em link não resolvido; reescrita de links ao renomear/mover dentro do app.
- Tags inline e de frontmatter com painel de tags; índice incremental com cache em `%APPDATA%`.

**Configurações e sessão**
- Diálogo de configurações (Aparência, Editor, Arquivos, Atalhos, Sobre), persistido em `config.json`.
- Sessão por raiz (abas, aba ativa, cursores/rolagem, pastas expandidas, painéis), janela (tamanho, posição, maximizado), restauração tolerante a arquivos ausentes.

### 3.2 v1.1 — Conforto de edição e navegação

- **Live Preview** incremental no CodeMirror: (a) esconder marcadores e estilizar headings/ênfase/código inline fora da linha ativa; (b) widgets inline para checkboxes, imagens e regras; tabelas e blocos complexos continuam em fonte/leitura.
- Embeds `![[Nota]]`, `![[imagem.png]]` (com limite de profundidade e guarda de ciclo), links de bloco `^id`, aliases de frontmatter na resolução e no quick switcher.
- Callouts `> [!note]`, matemática com KaTeX, `==destaque==`, Mermaid sob demanda (clique para renderizar), scroll sync no modo dividido.
- `--wait` (com shim de console no Windows), `--new-window`, múltiplas janelas, abrir arquivo em janela existente por raiz, `arquivo.md:linha` para abrir na linha.
- Seletor de codificação (UTF-8, UTF-8 com BOM, UTF-16 LE/BE, Windows-1252, ISO-8859-1) com reabertura/regravação segura.
- Menções não vinculadas em backlinks; arrastar-e-soltar na árvore para mover; desfazer de renomear/mover; atalhos remapeáveis; "Salvar como…".
- Suporte experimental a macOS (WKWebView), sem promessa de paridade visual.

### 3.3 v1.2 — Alcance

- Grafo global e grafo local (força dirigida, filtros por tag/pasta, foco no arquivo ativo).
- Busca full-text com SQLite FTS5 se a busca em memória não atender aos orçamentos; ranking e expressões (`tag:`, `path:`, `"frase"`).
- Renomear/mover pastas com refactor completo; histórico de versões local opcional (fora da pasta do usuário).
- Exportar HTML autocontido e PDF (via impressão do WebView); temas de leitura (serifado, compacto); fonte de leitura customizada.
- Leitura de `.rst`, `.adoc`, `.html`; avaliação de `.docx`/`.pdf` somente leitura.
- Suporte a Linux (WebKitGTK) como alvo experimental.

### 3.4 Fora de escopo

Vaults, sync/nuvem, contas, colaboração, publicação, marketplace de plugins, mobile, IA, edição de formatos binários, scripts em notas, E2EE, atualização automática.

### 3.5 Critérios de aceitação da v1.0

Cada critério é verificável manualmente (Apêndice B) ou por teste automatizado onde indicado.

| ID | Critério |
| --- | --- |
| AC-01 | `tomo exemplo.md` com o app fechado abre a janela com a aba de `exemplo.md` ativa, em modo pasta se a pasta pai for segura, ou modo arquivo único caso contrário. |
| AC-02 | Com o app aberto, `tomo outro.md` (mesma raiz) abre/ativa a aba em < 500 ms e foca a janela; nenhum segundo processo permanece rodando. |
| AC-03 | `tomo .\caderno` com outra raiz ativa salva a sessão anterior, troca a raiz e restaura a sessão de `caderno`. |
| AC-04 | `tomo --help` e `tomo --version` imprimem no console do chamador e saem com código 0 sem criar janela. |
| AC-05 | Nenhum arquivo/pasta persistente de configuração, cache ou metadado é criado dentro da pasta aberta (verificável com `git status` numa pasta versionada); o único temporário é `.tomo-tmp-*.tmp`, durante a gravação atômica, removido em seguida. |
| AC-06 | Editar e parar de digitar salva em ≤ 1,2 s após o último caractere; matar o processo durante a escrita nunca deixa o arquivo corrompido ou truncado. |
| AC-07 | Alterar `exemplo.md` por fora com a aba aberta mostra banner de conflito; "Recarregar" descarta o buffer e "Manter minhas alterações" grava o buffer; nada é sobrescrito antes da escolha. |
| AC-08 | `[[Ideias]]` resolve para `Ideias.md` em qualquer subpasta quando é o único candidato; `[[sub/Ideias]]` resolve por caminho relativo à raiz. |
| AC-09 | Com `a/Nota.md` e `b/Nota.md` indexados, `[[Nota]]` a partir da raiz é marcado como ambíguo e abre o seletor com os dois candidatos; nenhum destino é escolhido em silêncio. |
| AC-10 | Clicar em `[[Pesquisa com usuários]]` não resolvido cria `Pesquisa com usuários.md` na mesma pasta da nota atual (ou pergunta, conforme configuração), abre a nota e o backlink aparece em até 1 s. |
| AC-11 | Renomear `Ideias.md` para `Ideias de produto.md` reescreve todos os links resolvidos para ele, preservando rótulo `|...` e âncora `#...`, e atualiza abas abertas; arquivos com alterações não salvas são atualizados no buffer. |
| AC-12 | Excluir arquivo pela árvore pede confirmação e o envia para a Lixeira do Windows; abas afetadas fecham e links para ele viram não resolvidos. |
| AC-13 | Busca na pasta por `fluent` retorna resultados de `.md` e `.txt`, com linha e trecho, e abre o arquivo na linha correta; atualiza em ≤ 2 s após salvar um arquivo. |
| AC-14 | Quick switcher com 5.000 arquivos mostra resultados em ≤ 50 ms por tecla; Enter abre; setas navegam; Esc fecha. |
| AC-15 | Nota com `<script>alert(1)</script>`, `<img onerror=...>`, link `[x](javascript:...)` e imagem remota não executa script nem carrega a imagem; tags aparecem como texto e links perigosos são inertes. |
| AC-16 | `![](../../fora-do-root.png)` ou caminho com traversal não serve arquivos fora da raiz pelo protocolo local. |
| AC-17 | Arquivo com CRLF continua com CRLF após salvar; BOM UTF-8 é preservado; arquivo inválido em UTF-8 não é gravado silenciosamente. |
| AC-18 | Arquivo com mais de 2 MB ou 20.000 linhas abre em modo somente leitura com opção explícita de "Abrir mesmo assim"; acima de 20 MB só oferece abrir no aplicativo padrão. |
| AC-19 | Pastas `.git`, `node_modules`, `.obsidian` e qualquer diretório iniciado por `.` não aparecem na árvore nem no índice; links dentro delas não são reescritos. |
| AC-20 | Fechar a janela com edições pendentes conclui o flush do autosave; se houver conflito não resolvido, o fechamento é interrompido com o banner em foco. |
| AC-21 | App inicia em ≤ 1,5 s até interativo (p95, máquina de desenvolvimento) com sessão típica; índice de 1.000 notas conclui em ≤ 1,5 s após a janela ficar interativa, sem travar a UI. |
| AC-22 | Tema claro/escuro/sistema acompanha mudança do Windows em tempo real; janela mantém tamanho/posição/maximizado entre execuções. |
| AC-23 | Destacar um link `[[...]]` no editor e pressionar `Ctrl+Enter` (ou `Ctrl+clique`) abre a nota de destino; `Alt+←`/`Alt+→` navegam no histórico. |
| AC-24 | Nenhuma requisição de rede é feita pelo app na inicialização, abertura de pasta ou leitura de nota sem imagens remotas (verificável em DevTools/Network). |

---

## 4. Modelo de produto: arquivo, pasta, sessão

### 4.1 Arquivo, pasta e workspace

- A fonte da verdade é o sistema de arquivos. O Tomo não mantém banco de notas nem formata o conteúdo dos arquivos.
- **Raiz** é a pasta do workspace ativo. Toda identidade de arquivo dentro do workspace é o **caminho relativo à raiz**, normalizado com `/` (ex.: `Referências/Design Fluent.md`). No Windows, comparações de caminho DEVEM ser case-insensitive e Unicode NFC.
- O caminho absoluto é usado apenas para exibição (status bar, tooltips, "Copiar caminho"), integração com o Explorer e persistência de recentes.
- **Pasta = workspace implícito.** Não existe entidade "cofre", "projeto" ou "workspace" criada pelo usuário. A UI chama de **pasta** (ou pelo nome da pasta, ex.: `caderno`).
- O Tomo **NÃO DEVE** criar, renomear ou modificar nenhum arquivo/pasta dentro da raiz do usuário que não seja consequência direta de uma ação explícita: salvar um documento editado, criar nota/pasta, renomear, mover, excluir, reescrever links em refactor. Nada de `.tomo/`, `.obsidian/`, sidecars, locks ou caches na pasta.
- A única exceção implícita é o conteúdo de arquivos indexados ser lido (nunca escrito) para montar links/tags/busca.

### 4.2 Regras de abertura

Toda entrada — argumentos da CLI, encaminhamento de segunda instância, "Abrir…", recentes ou arrastar-e-soltar — passa pelo mesmo normalizador (`internal/workspace`), que decide raiz e modo.

| Entrada | Resultado |
| --- | --- |
| `tomo` (sem argumentos) | Restaura a última sessão (pasta e abas, ou abas avulsas). Sem sessão anterior → tela de Boas-vindas. |
| `tomo arquivo.md` (pai "seguro") | Modo **pasta** com raiz = pasta pai do arquivo; `arquivo.md` aberto e ativo. |
| `tomo arquivo.md` (pai "inseguro") | Modo **arquivo único** com uma aba. |
| `tomo pasta` / `tomo .` | Modo **pasta** com raiz = pasta informada. Se a pasta não existir ou não for legível → Boas-vindas com banner de erro. |
| Vários argumentos | Agrupar por raiz/modo resultante. Vence o primeiro grupo que contiver uma **pasta** explícita; se nenhum tiver, vence o grupo do primeiro argumento. Os arquivos do grupo vencedor abrem em abas (na ordem dos argumentos; primeiro arquivo ativo; se o grupo for só a pasta, restaura a sessão dela). Grupos restantes são ignorados com aviso "N arquivo(s) fora da pasta aberta foram ignorados". |
| Caminho inexistente | Não abre aba nem troca de raiz; mostra aviso com o caminho. Em execução primária sem nada válido para abrir, permanece nas Boas-vindas com o aviso. |
| Arquivo de tipo não suportado | Aviso "Tipo de arquivo não suportado nesta versão: <nome>". Pastas sempre são aceitas como raiz. |

**Pai seguro (para `tomo arquivo.md`).** A pasta pai é *insegura* se for: o perfil do usuário (`%USERPROFILE%`), a raiz de uma unidade (`C:\`), qualquer ancestral do perfil, ou se a **sondagem** encontrar mais de **2.000 arquivos suportados** ou mais de **1.000 diretórios** (profundidade máxima 12, ignorando as mesmas pastas da seção 6.12). A sondagem para assim que cruzar um limite — não varre a pasta inteira. Em modo arquivo único, a árvore fica oculta e a seção 6.4 se aplica.

**Arrastar e soltar na janela.** Arquivos/pastas soltos sobre a janela seguem exatamente as regras acima (como se viessem da CLI, com `cwd` atual). Soltar dentro do editor só insere texto quando o arrasto não contém arquivos (comportamento padrão do WebView para texto). `<input type=file>` nunca é usado para abrir arquivos do workspace (o app lê caminhos reais via Go); o diálogo nativo de arquivos retorna caminhos.

**Normalização de caminhos.** Absoluto, `filepath.Clean`, sem barra final (exceto raiz), `~` expandido apenas em argumentos de CLI, deduplicação case-insensitive no Windows. Caminhos relativos da CLI são resolvidos contra o diretório de trabalho de quem chamou (o `cwd` recebido no encaminhamento, não o do processo primário).

### 4.3 Janela única e troca de workspace (v1.0)

- A v1.0 tem **uma janela**. Ela tem no máximo um workspace de pasta ativo; todas as abas abertas pertencem à raiz ativa.
- Abrir uma pasta diferente (por CLI, recentes ou "Abrir pasta…") **troca o workspace na mesma janela**: a sessão da pasta atual é salva, a sessão de destino é restaurada (abas anteriores + arquivos recém-pedidos) e as abas da pasta anterior deixam de existir na janela — voltam quando a pasta for reaberta.
- Se o destino for a **mesma raiz** já ativa (comparação canônica case-insensitive), apenas abre/ativa as abas pedidas, sem mexer no resto.
- **Modo arquivo único:** as abas avulsas abertas nesse modo convivem entre si mesmo que venham de pastas diferentes (não há raiz para conflitar). Abrir um arquivo avulso a partir de um workspace de pasta troca para o modo arquivo único; abrir uma pasta a partir do modo avulso troca para modo pasta. A sessão avulsa é única e global (`looseTabs`).
- Em modo arquivo único, "Nova nota", criação por wikilink, árvore, busca na pasta, backlinks, outline entre arquivos e quick switcher de pasta ficam **desabilitados**; o quick switcher lista apenas abas avulsas e recentes. Um botão "Abrir pasta da nota" (na faixa de aviso e no menu de contexto da aba) executa a abertura da pasta pai com as regras normais. Para ativar wikilinks sem sair do arquivo, o usuário abre a pasta.
- Multi-janela, `--new-window` e abrir pastas distintas em paralelo ficam para a v1.1 (seção 10.1).
- Fechar a última aba não fecha a janela: mostra o estado vazio "Nenhuma aba aberta" com ações (Nova nota, Abrir arquivo, Abrir pasta, Recentes) ou as Boas-vindas se não houver raiz.

### 4.4 Sessão e persistência

- **Sessão de pasta** (por raiz): abas (`relPath`, modo de visualização da aba `edit|read|split`, posição do cursor `{line, ch}`, rolagem), aba ativa, `expandedDirs`, estado dos painéis (visível, largura, aba interna), histórico de navegação (até 50 entradas), modo de visualização global padrão.
- **Sessão avulsa:** abas com `absPath` (modo arquivo único), aba ativa, estados por aba.
- **Janela:** limites (x, y, largura, altura), maximizado, monitor.
- **Recentes:** até 10 pastas e 10 arquivos, em `config.json` (não em `sessions.json`).
- Escrita de sessão com debounce de 500 ms após mudanças relevantes e flush no fechamento da janela. Escrita atômica (tmp + rename). JSON corrompido é ignorado (renomeado para `.corrompido` na próxima gravação) sem impedir a abertura.
- **Restauração tolerante:** arquivos ausentes são omitidos com aviso agregado ("N arquivo(s) da sessão anterior não foram encontrados"); raiz ausente → Boas-vindas com banner e opção de esquecer a sessão. A janela fica interativa antes de o índice terminar; abas restauradas leem o conteúdo imediatamente.
- Trocar de workspace salva a sessão atual de forma síncrona antes de aplicar a nova (na prática, debounce + flush).
- Não há restauração de abas "não salvas": toda aba corresponde a um arquivo em disco (seção 7.2).

### 4.5 Tipos de arquivo suportados na v1.0

| Categoria | Extensões (case-insensitive) | Árvore | Índice de links/tags | Índice de busca (texto plano) | Comportamento |
| --- | --- | --- | --- | --- | --- |
| **Markdown (nota)** | `.md`, `.markdown`, `.mdown` | Sim | Sim | Sim | Editor, leitura, dividido, wikilinks, outline, backlinks. |
| **Texto puro** | `.txt` | Sim | Não (não é alvo de wikilink nem tem headings/tags) | Sim | Editor de texto com realce mínimo, modo leitura = texto com quebra de linha; busca na pasta e quick switcher. |
| **Imagem** | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg` | Sim | Não | Não | Aba de visualização somente leitura: ajustar à janela (padrão) ou 100%, zoom com `Ctrl+scroll`/botões, fundo xadrez para transparência, nome e dimensões. SVG é exibido exclusivamente via `<img>` (sem scripts). |
| **Outros** | qualquer outra | Não | Não | Não | Ignorados pela árvore. Se vierem da CLI/arrastar: aviso de tipo não suportado. Roadmap: seção 10.2. |

- Arquivos sem extensão (ex.: `README`, `Makefile`) não são suportados na v1.0.
- Extensões são comparadas em minúsculas; `.MD` e `.Md` funcionam.
- Toda nota criada pelo app usa `.md` por padrão.
- O filtro de tipo da árvore é fixo na v1.0 (sem seletor "mostrar todos os arquivos").

### 4.6 Onde o Tomo escreve

| Local | Conteúdo | Formato |
| --- | --- | --- |
| `%APPDATA%\Tomo\config.json` | Preferências globais, recentes, estado de UI | JSON versionado |
| `%APPDATA%\Tomo\sessions.json` | Sessões de pastas + sessão avulsa | JSON versionado |
| `%APPDATA%\Tomo\index\<rootHash>.json` | Cache de índice por raiz | JSON versionado, descartável |
| `%APPDATA%\Tomo\logs\tomo.log` | Log rotativo (1 MB × 2 arquivos) | Texto |
| `%LOCALAPPDATA%\Tomo\webview\` | Dados do WebView2 (cache, storage) | Gerenciado pelo WebView2 |

- `%APPDATA%` = `C:\Users\<usuário>\AppData\Roaming` (Roaming); `%LOCALAPPDATA%` = `...\AppData\Local`.
- O app **NÃO DEVE** usar o Registro do Windows para preferências (apenas o instalador/desinstalador para integrações padrão).
- Não há telemetria, analytics, crash reporting remoto nem verificação de atualizações na v1.0.
- Desinstalar não apaga `%APPDATA%\Tomo` por padrão (o usuário pode apagar manualmente; "Sobre" mostra o caminho e abre a pasta).

### 4.7 Estrutura de dados (resumo)

```
%APPDATA%\Tomo\
├─ config.json          # preferências + recentes
├─ sessions.json        # sessões de pastas + abas avulsas
├─ index\
│  ├─ 8f3a…c1.json      # cache da raiz (sha1 do caminho canônico em minúsculas)
│  └─ ...
└─ logs\
   └─ tomo.log
```

```jsonc
// sessions.json (esquema)
{
  "version": 1,
  "window": { "x": 120, "y": 80, "width": 1440, "height": 900, "maximized": false },
  "loose": { "tabs": [{ "absPath": "C:\\Users\\Davi\\nota.md", "viewMode": "edit", "cursor": { "line": 0, "ch": 0 }, "scrollTop": 0 }], "activeTab": 0 },
  "folders": {
    "c:\\users\\davi\\caderno": {
      "tabs": [{ "relPath": "Roteiro do app.md", "viewMode": "read", "cursor": { "line": 12, "ch": 0 }, "scrollTop": 0 }],
      "activeTab": 0,
      "expandedDirs": ["Referências", "Diário"],
      "sidebar": { "visible": true, "width": 272, "panel": "files" },
      "rightPanel": { "visible": true, "width": 300, "panel": "backlinks" },
      "history": [{ "relPath": "Ideias.md", "line": 4 }]
    }
  }
}
```

Detalhes de `config.json` na seção 9.9; cache na seção 9.11. A chave de pasta é o caminho absoluto canônico em minúsculas e NFC, com `/` normalizado; o caminho original é guardado em `displayPath` dentro da sessão para exibição e reabertura.

---

## 5. Experiência e interface

Direção visual: **Fluent 2 / Windows 11** — Mica, Segoe UI Variable, acento azul do Windows, cantos arredondados, camadas translúcidas, bordas de 1 px e sombras só em overlays. O cromo é discreto e o conteúdo manda. O protótipo `prototipo.html` é a referência de composição e tokens.

### 5.1 Layout da janela

- Tamanho inicial 1440×900; mínimo 960×640. Tamanho/posição/maximizado persistidos e validados contra a área útil do monitor atual (se off-screen, centraliza).
- Janela sem moldura do Wails (frameless) com Mica (`DWMWA_SYSTEMBACKDROP_TYPE`) e tema sincronizado com o Windows; fallback para fundo sólido quando Mica não estiver disponível. Cantos arredondados e Snap Layouts DEVEM continuar funcionando: o botão maximizar expõe a região de hit-test de Snap Layouts (validar em spike com Wails v3.2; se não for viável, usar barra de título nativa do Windows com a faixa de abas logo abaixo, mantendo o restante do layout).
- Colunas: **barra de título (48 px)** → **sidebar esquerda** (padrão 272 px, arrastável 200–420 px, colapsável) | **área principal** (flexível, mínimo 480 px) | **painel direito** (padrão 300 px, arrastável 220–420 px, colapsável) → **barra de status (28 px)**.
- Em janelas com largura < 1100 px, o painel direito inicia oculto; o usuário pode abri-lo (ele reduz a área principal, em vez de sobrepor). Preferências de painéis persistem por workspace.
- Divisores: 1 px visual, área de arrasto de 5 px, cursor `col-resize`; duplo clique no divisor restaura a largura padrão. Larguras persistem na sessão.
- A área principal mostra, conforme a aba ativa: editor (fonte), leitura, dividido ou visualizador de imagem; sem abas, o estado vazio descrito em 4.3.
- Não há foco dedicado por `F6`/`Ctrl+Alt+←/→` na v1.0: o foco ocorre por atalhos diretos (seção 5.14) e `Tab`. Não há "ribbon" de ícones nem barra lateral de atividades.

### 5.2 Barra de título e abas

- **Esquerda:** logotipo (não arrastável; clique = menu do app: Sobre, Configurações, Abrir pasta…, Sair), botões Voltar/Avançar do histórico de navegação (habilitados só com histórico), botão mostrar/ocultar painel esquerdo. Ícones 16 px em botões 32×32 com raio 4.
- **Centro:** faixa de abas com rolagem horizontal (roda do mouse rola; sem barra visível) e botão `+` (Nova nota) fixo à direita da faixa. Área vazia da faixa e da barra é região de arrasto da janela; duplo clique maximiza/restaura.
- **Direita:** botões de legenda Minimizar, Maximizar/Restaurar, Fechar (46×48 px, canto superior direito arredondado; Fechar fica vermelho `#C42B1C` no hover).
- **Aba:** altura 36 px, largura 120–220 px, ícone do tipo (nota, TXT, imagem), título = nome do arquivo com reticências, botão fechar (aparece no hover/foco; no lugar do indicador de dirty). Indicador de dirty: ponto de acento de 8 px enquanto o buffer difere do disco. Aba ativa: fundo `layer` elevado, texto primário e barra inferior de 2 px no acento; inativas: texto secundário. Arrastar reordena; clique do meio fecha; `+` e menu de contexto conforme 5.12.
- **Uma aba por caminho:** abrir um arquivo já aberto apenas ativa a aba existente. Fechar aba com alterações pendentes dispara flush do autosave antes (seção 7.2); conflito não resolvido mantém a aba aberta com o banner em foco.
- `Ctrl+Tab` / `Ctrl+Shift+Tab` alternam por ordem de uso recente (MRU). `Ctrl+Shift+T` reabre a última aba fechada (pilha de até 10).
- Com muitas abas, a aba ativa é sempre rolada para a área visível.

### 5.3 Sidebar esquerda

Cabeçalho da sidebar: seletor de painel em formato de abas discretas com ícone + rótulo — **Arquivos** | **Busca** | **Tags** — e botão de colapsar. Cada painel tem estado vazio próprio.

**Arquivos**
- Cabeçalho da pasta: ícone de pasta, nome da raiz, seta com menu (Abrir outra pasta…, Revelar no Explorer, Copiar caminho, Fechar pasta), e ações: Nova nota (`Ctrl+N`), Nova pasta, Recolher tudo.
- Árvore: pastas primeiro, depois arquivos; ordenação `localeCompare('pt-BR', { numeric: true, sensitivity: 'base' })`. Linhas de 28 px, indentação de 16 px por nível com guia vertical sutil, chevron só em pastas. Ícones: pasta (aberta/fechada), nota Markdown, TXT, imagem. Linha ativa: fundo `accent-soft` + barra de 3 px no acento à esquerda (estilo NavigationView).
- Expandir/colapsar persiste na sessão; a pasta do arquivo ativo é expandida e a linha ativa rolada para a área visível ao ativar uma aba.
- Teclado: `↑/↓` move; `→` expande/entra; `←` colapsa/sai; `Enter` abre arquivo ou alterna pasta; `F2` renomeia; `Delete` exclui; `Shift+F10`/tecla de contexto abre o menu; digitar letras não faz busca incremental na v1.0.
- Renomear inline (input sobre a linha, pré-seleção do nome sem extensão para arquivos; Enter confirma, Esc cancela; valida caracteres proibidos e colisões — se o nome já existir na pasta, aviso e não confirma).
- Carregamento preguiçoso por diretório (`ListDirectory`), com indicador de carregando em pastas lentas (rede) e mensagem de erro inline com "Tentar novamente".
- Pasta vazia: "Nenhuma nota por aqui ainda." + botão Nova nota. Pastas ignoradas não aparecem (6.12).

**Busca** — seção 5.10.

**Tags**
- Lista todas as tags do índice (inline + frontmatter), com contagem de notas; tags hierárquicas (`#decisões/arquitetura`) exibidas em árvore colapsável com o prefixo como pai.
- Clique numa tag abre o painel Busca com `tag:#nome` (ou `tag:#pai` para o grupo) e executa a busca. Tags de código/blocos de código não contam.

### 5.4 Painel direito

Abas **Estrutura** e **Backlinks**, com estado lembrado por workspace. Disponível apenas em modo pasta; em modo arquivo único fica oculto.

**Estrutura (outline)**
- Lista os headings da nota ativa (ATX e setext) indentados pelo nível, com texto sem os `#`; nível mínimo presente vira o topo visual.
- Clique rola a área de leitura/editor até o heading (no editor, centraliza a linha). O heading ativo acompanha o cursor (edição) ou a posição de rolagem (leitura) com fundo `accent-soft` e barra de acento.
- Nota sem headings: "Esta nota não tem títulos." Nota TXT/imagem: painel desabilitado com explicação.

**Backlinks**
- Cabeçalho "Menções vinculadas" + contagem de arquivos e de links.
- Agrupa por arquivo de origem; cada grupo mostra o nome do arquivo (clicável, abre na primeira ocorrência) e até 3 trechos de contexto (linha anterior + linha do link + próxima linha, com o wikilink destacado no acento), com número da linha. Clique em um trecho abre o arquivo na linha exata (modo de visualização atual ou edição, com cursor na linha).
- Links ambíguos que incluem a nota como candidata aparecem com selo "ambíguo". Auto-referências são listadas normalmente. Arquivos ignorados/pastas ocultas não entram.
- Vazio: "Nenhuma menção vinculada ainda. Quando outra nota apontar para esta, ela aparece aqui."
- Atualização em ≤ 1 s após salvar/criar/renomear (via evento de índice).

### 5.5 Editor (fonte) — v1.0

- CodeMirror 6, com `EditorState` preservado por aba (cursor, seleção, undo/redo, rolagem). Um editor visível por vez no modo edição; no modo dividido, um editor.
- **Realce Markdown:** parser Lezer + extensões customizadas para wikilink e tag. Marcadores (`#`, `**`, `` ` ``, `-`, `>`, `[[`, `]]`) ficam sempre visíveis e esmaecidos (`text-3`). Headings recebem destaque tipográfico (peso/cor/tamanho) mantendo os `#` visíveis; ênfase, riscado, código inline e links aplicam estilo visual. Blocos de código cercados têm fundo próprio e realce de linguagem para um conjunto embutido (JS/TS, JSON, YAML, Go, Bash/PowerShell, HTML, CSS, SQL, Python, Markdown); linguagens desconhecidas ficam em monoespaçado sem realce. Frontmatter YAML com realce de chaves/valores.
- **Wikilinks no editor:** resolvido = cor de acento com sublinhado ao segurar `Ctrl`; não resolvido = texto apagado com sublinhado tracejado; ambíguo = tracejado em cor de aviso. Tooltip (somente ao passar o mouse) mostra o caminho resolvido, "Criar nota" ou "Ambíguo: N destinos". `Ctrl+clique` ou cursor dentro do link + `Ctrl+Enter` abre/cria; link ambíguo abre o seletor (6.5).
- **Autocomplete de wikilink:** ao digitar `[[`, abre popup (Fluent, ancorado no cursor) com notas do índice filtradas por fuzzy (nome e caminho relativo) e uma opção "Criar '<texto>'". `↑↓` navega, `Enter`/`Tab` insere `[[Nome]]` (fecha `]]` se faltar), `Esc` fecha. Continua funcionando dentro de `[[Nota|` (sem sugerir nada) e após `[[Nota#` na v1.1.
- **Busca no arquivo:** `Ctrl+F` abre painel de busca no topo direito do editor; `Ctrl+H` (ou botão) revela substituir; `Enter`/`Shift+Enter` próximo/anterior; `Esc` fecha e devolve foco ao editor; contador "3 de 12". Substituir tudo é uma única transação de undo.
- **Edição:** quebra de linha visual sempre ativada (sem rolagem horizontal); `Tab` insere espaços (configurável: 2 padrão, 4 ou tab); `Enter` continua listas (`- `, `1. `, `- [ ] `, `> `) e indentação; `Tab`/`Shift+Tab` indentam itens de lista; sem números de linha por padrão (configurável); linha atual com fundo sutil; sem minimapa. Corretor ortográfico nativo do WebView desligado por padrão (configurável).
- **Formatação:** `Ctrl+B` negrito (`**`), `Ctrl+I` itálico (`*`), `Ctrl+K` link Markdown `[texto](url)` (com seleção, mantém o texto e posiciona o cursor na URL), `Ctrl+Shift+K` wikilink `[[texto]]`. Com seleção vazia, inserem marcadores e posicionam o cursor dentro. Alternar (remover marcação) quando a seleção já está envolvida.
- **Vim:** opcional (`editor.vimMode`, padrão off), via `@replit/codemirror-vim`; status "VIM — NORMAL/INSERT" na barra de status.
- **TXT:** editor simples, sem realce Markdown, wikilinks ou outline; mesmas regras de autosave e busca.
- **Somente leitura:** por permissão ou limite de tamanho não confirmado — editor sem edição, cursor e seleção permitidos, banner explica o motivo.
- **IME:** o app NÃO DEVE interceptar `compositionstart/update/end`; nenhuma atualização externa de buffer ocorre durante composição; abas com composição ativa não são fechadas por atalho.
- Buffer editado dispara dirty e agenda autosave (7.2). Alterações externas de buffer (refactor, troca de aba) passam por transações do CM6 preservando undo quando possível.

### 5.6 Leitura e visualização dividida

**Modo leitura**
- Renderiza o HTML do pipeline unified (seção 6.1) a partir do **buffer** (não do disco). Coluna centralizada com largura máxima configurável: Padrão 720 px, Largo 900 px, Total (sem limite) — padrão 720 px. Padding horizontal mínimo de 32 px.
- Tipografia padrão: corpo 16 px / entrelinha 1,7, Segoe UI Variable Text; H1 30/38 semibold, H2 24/32 semibold, H3 19/27 semibold, H4 16 bold (Segoe UI Variable Display); parágrafos com espaçamento de 0,9em; listas com recuo confortável. Tamanho do corpo configurável (14–22 px).
- Elementos: headings com âncoras; parágrafos; listas ordenadas/não ordenadas/aninhadas; listas de tarefa com caixas Fluent (somente leitura na v1.0); tabelas com cabeçalho em `layer`, bordas de 1 px e contêiner com cantos arredondados (rolagem horizontal se larga); citações com barra de acento de 3 px e fundo sutil; código inline em pílula `code-bg`; blocos de código com fundo `code-bg`, raio 8, rótulo de linguagem e botão "Copiar" no hover; imagens locais com largura máxima 100%, raio 8 e borda de 1 px, `alt` visível como texto alternativo se a imagem falhar; links externos com abertura no navegador; links locais `.md` abrem a nota; `#âncora` rola suavemente (respeitando movimento reduzido); riscos horizontais; notas de rodapé ao final.
- **Propriedades (frontmatter):** cartão no topo da leitura com título "Propriedades" e linhas chave/valor (tags e aliases como chips; tags clicáveis filtram a busca; datas e números formatados como texto). YAML inválido: cartão de aviso "Frontmatter inválido" sem impedir a leitura do corpo.
- **Wikilinks:** resolvidos em cor de acento; não resolvidos com tracejado apagado (clique cria, conforme 6.5); ambíguos com tracejado em cor de aviso (clique abre seletor). Tags inline como chips sutis clicáveis (abrem busca `tag:`). HTML bruto aparece como texto literal (escape), nunca é interpretado.
- **Imagens remotas:** bloqueadas por padrão; o lugar mostra um placeholder "Imagem externa bloqueada — Carregar" e só carrega por clique naquele item. (Preferência global fica para v1.1.)
- Toda a leitura é somente leitura; edição acontece no editor.

**Modo dividido**
- Editor à esquerda, leitura à direita, 50/50 por padrão, divisor arrastável (mínimo 360 px por painel); proporção persiste por workspace.
- A leitura é atualizada a partir do buffer com debounce de 120 ms após a digitação e imediatamente em salvar/trocar de aba; renderização nunca bloqueia a digitação (worker).
- As duas metades rolam de forma independente na v1.0 (sincronização de rolagem na v1.1). O outline reflete o editor (cursor).

**Troca de modo**
- Controle segmentado na barra de status: Editar | Leitura | Dividido (ícones + rótulos, com tooltip e atalho).
- `Ctrl+E`: edição ↔ leitura; se estiver em dividido, volta para edição. `Ctrl+Shift+V`: liga/desliga dividido; de leitura vai para dividido; de dividido volta para edição. O modo é por aba e persiste na sessão.

### 5.7 Barra de status

- Altura 28 px, fundo `layer`, borda superior de 1 px, texto 12 px `text-2`.
- **Esquerda:** ícone + estado de salvamento ("Salvo", "Editando…", "Salvando…", "Conflito", "Somente leitura", "Erro ao salvar") seguido do caminho relativo do documento ativo (reticências no meio; tooltip com caminho absoluto; clique copia o caminho relativo).
- **Direita:** contagem de palavras e tempo de leitura ("342 palavras · 2 min de leitura"; palavras = sequência não vazia separada por espaço; tempo = `ceil(palavras/200)`) para notas e TXT, oculto para imagens; controle segmentado de modo (Editar/Leitura/Dividido). Em larguras pequenas, a contagem é omitida antes do controle de modo.
- Em modo arquivo único, um chip "Arquivo único" à esquerda com tooltip explicando que a pasta não está indexada e um botão "Abrir pasta".

---

### 5.8 Quick switcher (`Ctrl+O`)

- Overlay flutuante centralizado horizontalmente, a 96 px do topo, largura 640 px, fundo `flyout` com efeito acrílico/translúcido, borda de 1 px, raio 8, sombra de flyout. Fundo escurecido em 20%. Não é uma janela separada; foco preso no overlay enquanto aberto.
- Campo de busca com ícone e placeholder "Ir para arquivo…". Lista de resultados abaixo, máximo 50, com altura máxima de 420 px e rolagem.
- **Consulta vazia:** abas abertas (exceto a ativa) + arquivos recentes do workspace, até 8 itens, com cabeçalho "Recentes e abas abertas".
- **Consulta:** fuzzy match (subsequência, pontuação por caractere contíguo, início de palavra e limite de nome; bônus para correspondência no nome do arquivo sobre o caminho) sobre o caminho relativo sem extensão. Desempate: abertura mais recente (MRU) e depois ordem alfabética. Caracteres correspondidos destacados no nome; pastas correspondidas destacadas no caminho.
- Linha: ícone do tipo, nome do arquivo com extensão, caminho relativo da pasta em `text-3`, e selo "aberta" quando já existe aba (Enter apenas ativa). Rodapé com dicas: "↑↓ navegar · Enter abrir · Esc fechar" e atalho `Ctrl+O` à direita.
- Escopo: `.md/.markdown/.mdown/.txt` indexados do workspace ativo (não inclui imagens nem pastas ocultas). Em modo arquivo único: abas avulsas abertas + recentes globais; sem arquivos da pasta.
- `Enter` abre (ou ativa a aba) no modo de visualização atual; a aba nova entra à direita da ativa. `↑/↓` navegam com wrap; `Esc` ou clique fora fecha sem ação; o foco volta ao editor/leitura anterior. Atualiza resultados conforme o índice muda.

### 5.9 Paleta de comandos (`Ctrl+P`)

- Mesmo componente de overlay do quick switcher, largura 620 px, placeholder "Digite um comando…".
- **Consulta vazia:** todos os comandos habilitados no contexto atual, agrupados por categoria (Arquivo, Abas, Visualização, Navegação, Preferências), na ordem da seção 5.18. **Consulta:** fuzzy match sobre rótulo + categoria, com os mesmos critérios de pontuação.
- Linha: ícone, rótulo, atalho em `<kbd>` à direita. `Enter` executa e fecha; comandos são avaliados no contexto da aba ativa e comandos inaplicáveis não aparecem (ex.: "Nova nota" em modo arquivo único, "Voltar" sem histórico). A lista reflete o estado real (ex.: "Mostrar painel direito" vira "Ocultar painel direito").
- Com a consulta vazia, a ordem é fixa por categoria (previsível); a v1.0 não prioriza comandos recentes.

### 5.10 Busca na pasta (`Ctrl+Shift+F`)

- Abre o painel **Busca** na sidebar esquerda e foca o campo (se já aberto, seleciona o texto). Largura mínima da sidebar quando em Busca: 280 px.
- Campo com ícone, botão limpar e três alternâncias: **Aa** (diferenciar maiúsculas; padrão falso), **Palavra inteira** (padrão falso), **`.*`** (expressão regular; padrão falso). A consulta atual persiste enquanto o workspace estiver ativo.
- Executa com 200 ms de debounce; exige ≥ 2 caracteres (1 em modo regex). Busca no **texto legível** de `.md` e `.txt` indexados — linhas preservadas, sem marcação Markdown (6.1/6.13) — em até 2 MB por arquivo; não busca sobre o HTML renderizado.
- **Operadores** (reconhecidos fora do modo regex): `tag:#nome` filtra notas com a tag; `path:trecho` filtra pelo caminho relativo; `"frase exata"` busca a frase literal. Operadores podem ser combinados com termos livres (AND). `tag:` e `path:` sozinhos listam os arquivos correspondentes.
- Resultados agrupados por arquivo (caminho relativo + contagem, expansível), com até 20 linhas visíveis por arquivo e "Mostrar mais"; cada linha mostra número da linha e trecho de ~160 caracteres com o match em `<mark>`. Total máximo de 500 matches; ao exceder, aviso "Mostrando os primeiros 500 resultados — refine a busca". Cabeçalho: "N resultados em M arquivos · tempo".
- Clique/`Enter` abre o arquivo na linha (no modo atual; em leitura, rola até o bloco com `data-source-line` mais próximo anterior). `Ctrl+Enter` abre em modo edição com cursor na linha. `↑/↓` navegam pelos resultados quando o foco está na lista; a partir do campo, `Enter` vai ao primeiro resultado.
- Atualização incremental quando o índice muda; buscas obsoletas são canceladas (nunca resultados de consulta antiga). Enquanto digita, resultados anteriores ficam com opacidade reduzida e indicador de progresso discreto.
- Estados: dica inicial ("Busque em todas as notas e arquivos de texto da pasta"), "Nenhum resultado para 'x'." e erro inline para regex inválida ("Expressão regular inválida: …") sem executar busca.

### 5.11 Menus de contexto e confirmações

- **Arquivo na árvore:** Abrir · Renomear (`F2`) · Mover para… · Excluir… · Copiar caminho · Revelar no Explorer. **Pasta:** Nova nota aqui · Nova pasta aqui · Renomear (`F2`) · Excluir… (move a pasta e todo o conteúdo para a Lixeira) · Copiar caminho · Revelar no Explorer.
- **Aba:** Fechar (`Ctrl+W`) · Fechar outras abas · Fechar todas as abas · Reabrir aba fechada (`Ctrl+Shift+T`, se houver) · Renomear… · Mover para… · Copiar caminho · Revelar no Explorer · Excluir….
- **Editor:** menu nativo de edição (Recortar/Copiar/Colar/Selecionar tudo), com Desfazer/Refazer e sugestões de ortografia quando o corretor estiver ligado. Nenhum item customizado na v1.0.
- Menus são Flyouts Fluent ancorados ao elemento, com navegação por teclado, `Esc` fecha e foco retorna à origem. Atalhos exibidos à direita quando existirem.
- **"Mover para…":** diálogo Fluent com a árvore de pastas da raiz (somente pastas; "Raiz" no topo), busca por nome de pasta e botão "Mover". Não permite destino fora da raiz na v1.0. Mesmo pipeline de refactor de links que renomear (6.7).
- **Excluir:** diálogo de confirmação com nome, quantidade de itens (para pastas) e aviso de que links para os arquivos ficarão não resolvidos; ações "Cancelar" e "Mover para a Lixeira" (estilo destrutivo). Nunca exclui permanentemente. Após concluir: toast "N itens movidos para a Lixeira".
- **Renomear:** inline na árvore/aba; valida caracteres proibidos (`< > : " / \ | ? *`, controle), nomes reservados do Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`), ponto/espaço no final, nome vazio e colisão case-insensitive na mesma pasta. Renomear com caminho contendo `\` ou `/` não é permitido (mover é ação separada).

### 5.12 Configurações (`Ctrl+,`)

- Diálogo modal Fluent (880×640, raio 8, sombra de diálogo), com navegação lateral: **Aparência, Editor, Arquivos, Atalhos, Sobre**. Abre na última seção visitada. Alterações aplicam imediatamente (preview ao vivo) e são gravadas em `config.json`; "Concluído" fecha; `Esc` fecha; sem botão "Salvar".
- "Restaurar padrões" (na Aparência) pede confirmação e afeta apenas `config.json`, nunca arquivos/sessões.

| Chave | Seção | Rótulo / controle | Padrão | Valores |
| --- | --- | --- | --- | --- |
| `appearance.theme` | Aparência | Tema — segmentado | `system` | `light` · `dark` · `system` |
| `appearance.readingWidth` | Aparência | Largura de leitura — segmentado | `720` | `720` · `900` · `full` |
| `appearance.readingFontSize` | Aparência | Tamanho da fonte de leitura — slider | `16` | 14–22 px |
| `appearance.editorFontSize` | Aparência | Tamanho da fonte do editor — slider | `14` | 12–20 px |
| `appearance.uiZoom` | Aparência | Zoom da interface — slider | `100` | 80–200% (equivale a `Ctrl+=`/`Ctrl+-`/`Ctrl+0`) |
| `editor.autosave` | Editor | Salvamento automático — switch | `true` | bool |
| `editor.autosaveDelayMs` | Editor | Atraso do autosave — slider | `800` | 300–5000 ms (desabilitado se autosave off) |
| `editor.tabSize` | Editor | Tabulação — segmentado | `2` | `2` · `4` · `tab` |
| `editor.lineWrap` | Editor | Quebra de linha — switch | `true` | bool |
| `editor.lineNumbers` | Editor | Números de linha — switch | `false` | bool |
| `editor.vimMode` | Editor | Modo Vim — switch | `false` | bool |
| `editor.spellcheck` | Editor | Corretor ortográfico — switch | `false` | bool |
| `files.unresolvedLinkAction` | Arquivos | Ao clicar em link não resolvido — rádio | `sameFolder` | `sameFolder` (criar ao lado) · `root` (criar na raiz) · `ask` |
| `files.restoreSession` | Arquivos | Restaurar última sessão ao abrir sem argumentos — switch | `true` | bool |
| `files.confirmDelete` | Arquivos | Confirmar antes de mover para a Lixeira — switch | `true` | bool |
| `interface.language` | Aparência | Idioma — seletor | `pt-BR` | `pt-BR` (único na v1.0) |

- **Arquivos** também mostra: botão "Abrir pasta de dados do app" e "Escolher apps padrão do Windows" (abre `ms-settings:defaultapps`).
- **Atalhos:** lista somente leitura agrupada como em 5.13; remapeamento fica para v1.1.
- **Sobre:** nome, versão + commit + data de build, licença, aviso de nome provisório, versão do WebView2, caminho dos dados, botão para abrir a pasta de logs e "Licenças de terceiros" (texto embutido no bundle).

### 5.13 Atalhos de teclado (Windows)

Convenção: `Ctrl` = `Control`. Atalhos de edição só valem com foco no editor. Onde a ação aparece na paleta, o atalho é exibido à direita.

| Contexto | Atalho | Ação |
| --- | --- | --- |
| Global | `Ctrl+O` | Quick switcher |
| Global | `Ctrl+P` | Paleta de comandos |
| Global | `Ctrl+E` | Alternar edição ↔ leitura (de dividido → edição) |
| Global | `Ctrl+Shift+V` | Ligar/desligar visualização dividida |
| Global | `Ctrl+S` | Salvar agora (flush do autosave) |
| Global | `Ctrl+N` | Nova nota |
| Global | `Ctrl+Shift+F` | Busca na pasta |
| Global | `Ctrl+\` | Mostrar/ocultar painel esquerdo |
| Global | `Ctrl+Shift+\` | Mostrar/ocultar painel direito |
| Global | `Ctrl+,` | Configurações |
| Global | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Aumentar / diminuir / redefinir zoom da interface |
| Global | `Esc` | Fechar overlay, menu ou popover; cancelar renomear inline |
| Abas | `Ctrl+W` | Fechar aba ativa |
| Abas | `Ctrl+Shift+T` | Reabrir última aba fechada |
| Abas | `Ctrl+Tab` / `Ctrl+Shift+Tab` | Próxima / anterior aba (MRU) |
| Abas | `Ctrl+1`…`Ctrl+8`, `Ctrl+9` | Ir para a aba N; `Ctrl+9` = última aba |
| Navegação | `Alt+←` / `Alt+→` | Voltar / avançar no histórico (botões laterais do mouse também) |
| Árvore | `↑` `↓` `→` `←` | Mover, expandir/entrar, colapsar/sair |
| Árvore | `Enter` | Abrir arquivo ou alternar pasta |
| Árvore/aba | `F2` | Renomear arquivo/pasta |
| Árvore | `Delete` | Excluir (Lixeira) |
| Árvore | `Shift+F10` | Menu de contexto |
| Editor | `Ctrl+F` / `Ctrl+H` | Buscar / substituir no arquivo |
| Editor | `F3` / `Shift+F3` | Próxima / anterior ocorrência |
| Editor | `Ctrl+B` / `Ctrl+I` | Negrito / itálico |
| Editor | `Ctrl+K` / `Ctrl+Shift+K` | Inserir link Markdown / wikilink |
| Editor | `Ctrl+Z` / `Ctrl+Y` (ou `Ctrl+Shift+Z`) | Desfazer / refazer |
| Editor | `Ctrl+Espaço` | Abrir autocomplete de wikilink no cursor (quando aplicável) |
| Editor | `Ctrl+clique` / `Ctrl+Enter` | Abrir/criar/desambiguar wikilink sob o cursor |
| Overlays | `↑` `↓` `Enter` `Esc` | Navegar, confirmar, fechar |

- Atalhos do editor não devem disparar quando o foco está em campo de texto comum (busca, renomear) ou overlay.
- `Ctrl+Enter` dentro de wikilink ambíguo abre o seletor; dentro de link resolvido, abre a nota.
- Conflitos com atalhos do WebView2 (ex.: `Ctrl+P` impressão, `Ctrl+F` busca nativa, `Ctrl+S` salvar página, `F5`) são suprimidos no app.

---

### 5.14 Estados de erro, avisos e limites

**Regra geral.** Erros acionáveis usam **banner** (InfoBar Fluent) no topo da área principal, acima do editor/leitura, com ícone de severidade, mensagem, ações e (quando informativo) botão fechar. Ações rápidas e informativas usam **toast** no canto inferior direito, acima da barra de status (4 s, máximo 3 empilhados, com ação opcional). Modais só para confirmações destrutivas, escolha de pasta e limites rígidos. Nunca usar `alert()`/`confirm()` do WebView.

| Estado | Onde / aparência | Ações | Regra |
| --- | --- | --- | --- |
| **Conflito externo** | Banner de aviso fixo: "Este arquivo foi alterado fora do Tomo." | "Recarregar do disco" (secundário, descarta o buffer) · "Manter minhas alterações" (primário, sobrescreve o disco) | Surge quando o arquivo em disco diverge da base do buffer (7.3). Nada é sobrescrito antes da escolha. O status da barra mostra "Conflito". |
| **Arquivo removido externamente** | Banner de aviso: "O arquivo foi removido ou movido fora do Tomo." O buffer é preservado. | "Salvar novamente" (recria no mesmo caminho, se a pasta existir) · "Fechar aba" | Se a pasta também sumiu, "Salvar novamente" fica desabilitado com explicação. Se o arquivo reaparecer igual à base, o banner some. |
| **Sem permissão de escrita** | Banner informativo: "Sem permissão para salvar. O arquivo está aberto somente para leitura." | "Tentar novamente" · "Abrir no Explorer" | Aba em modo somente leitura; status "Somente leitura". |
| **Erro ao salvar** | Banner de perigo: "Não foi possível salvar: <motivo>." Buffer preservado e marcado como não salvo. | "Tentar novamente" · "Copiar conteúdo" | "Salvar como…" fica para v1.1. Fechar a aba/janela com erro de escrita pede confirmação explícita de descarte. |
| **Arquivo grande (limite flexível)** | Ao abrir arquivo acima de 2 MB **ou** 20.000 linhas (até 20 MB): abre somente leitura + banner: "Arquivo grande (3,2 MB · 24.000 linhas). Aberto somente para leitura para manter o app fluido." | "Abrir mesmo assim" (habilita edição; banner vira aviso persistente "Editando arquivo grande — o desempenho pode ficar reduzido") · "Abrir no app padrão" | Vale para `.md` e `.txt`. Acima de 20 MB ou 200.000 linhas: modal "Arquivo muito grande para editar (24 MB)." com "Abrir no app padrão" / "Cancelar"; nenhuma aba é criada. |
| **Codificação não suportada** | Arquivo não é UTF-8 válido (inclui UTF-16): somente leitura + banner: "O arquivo não está em UTF-8 e não pode ser editado com segurança nesta versão." | "Abrir no app padrão" · "Fechar aba" | Nunca gravar de volta em encoding desconhecido. Seletor de encoding na v1.1. |
| **Link ambíguo** | Popover Fluent ancorado ao link clicado (leitura) ou ao cursor (editor): "Qual destino?" com os candidatos (caminho relativo completo, ícone de nota), sem preview do candidato em hover na v1.0. | `Enter`/clique abre a nota · "Qualificar link" (somente editor: reescreve o alvo para o caminho relativo único) · `Esc` cancela | Nunca escolher destino em silêncio. Em backlinks, a ocorrência ambígua leva o selo "ambíguo". |
| **Caminho inválido via CLI/arrastar** | Toast de perigo "Não foi possível abrir <caminho>: <motivo>." | — | Não troca de raiz nem abre aba. Na primeira execução sem nada válido, permanece nas Boas-vindas com banner. |
| **Tipo não suportado** | Toast informativo "Tipo de arquivo não suportado nesta versão: <nome>." | — | Arquivos não suportados não aparecem na árvore. |
| **Pasta grande / índice parcial** | Faixa informativa persistente no rodapé da árvore: "Índice parcial: limite de 10.000 arquivos de texto atingido." | Tooltip explicando que links, backlinks, tags e busca podem estar incompletos | A árvore continua navegável; só o índice é limitado (6.12). |
| **Indexação em andamento** | Rodapé da árvore: "Indexando 1.234 de 5.000 notas…" com barra de progresso de 2 px. | — | Some ao concluir; nunca bloqueia a UI. Quick switcher/backlinks usam o que já está indexado. |
| **Pasta vazia** | Estado vazio na árvore: "Nenhuma nota por aqui ainda." | "Nova nota" | Também para pasta só com subpastas vazias. |
| **Pasta inválida / sem permissão** | Boas-vindas (ou workspace atual, se encaminhado) com banner de perigo: "Não foi possível abrir a pasta: <caminho> (<motivo>)." | "Escolher outra pasta…" · fechar | "Abrir…" que falha não altera o workspace atual. |
| **Arquivo ausente na restauração** | Toast agregado: "N arquivo(s) da sessão anterior não foram encontrados." | — | Abas ausentes são omitidas; sessão é regravada sem elas. |
| **Busca sem resultados** | No painel Busca: "Nenhum resultado para 'x'." | — | Regex inválida: erro inline, sem busca. |
| **Imagem quebrada** | Na leitura: moldura placeholder com texto alternativo. Em aba de imagem: estado de erro com caminho e "Abrir no app padrão". | "Abrir no app padrão" (aba) | — |
| **Disco cheio / arquivo bloqueado** | Igual a "Erro ao salvar", com motivo do SO traduzido. | "Tentar novamente" · "Copiar conteúdo" | O arquivo original permanece íntegro (escrita atômica). |

### 5.15 Acessibilidade

- **Teclado:** todas as ações têm caminho por teclado (atalhos, Tab, setas, Enter, Esc, menu de contexto). Nenhum "buraco de foco": overlays prendem o foco (focus trap) e o devolvem à origem ao fechar; diálogos idem.
- **Foco visível:** anel de foco Fluent de 2 px no acento com contorno interno de 1 px em `solid`, em todos os controles interativos, inclusive na árvore, abas e editor quando focado.
- **Semântica:** árvore com `role="tree"`/`treeitem` e `aria-expanded`, `aria-level`, `aria-selected`; abas com `role="tablist"`/`tab`/`tabpanel` e `aria-selected`; overlays e diálogos com `role="dialog"`, `aria-modal`, rótulo; campos de busca com `combobox`/`listbox` e `aria-activedescendant`; banners com `role="status"` (informativo) ou `aria-live="assertive"` (conflito/erro); toasts em região `aria-live="polite"`.
- **Não depender só de cor:** link não resolvido tem sublinhado tracejado + tooltip; ambíguo tem padrão tracejado diferente + tooltip + selo "ambíguo" em backlinks; estado de aba tem também o status textual na barra de status; foco e seleção usam forma + cor.
- **Contraste:** texto normal ≥ 4,5:1 e texto grande ≥ 3:1 contra o fundo efetivo (incluindo translucidez sobre Mica; validar com o fundo mais claro/escuro do wallpaper). Placeholders usam `text-3` apenas para dicas não essenciais.
- **Movimento:** respeitar `prefers-reduced-motion` (animações reduzidas a ≤ 1 ms; rolagem suave desligada). Nenhum movimento automático piscante.
- **Alto contraste:** suporte básico a `forced-colors` (bordas e foco visíveis, fundos do sistema) via CSS; validação manual com tema Contraste alto do Windows.
- **Zoom:** zoom da interface de 80% a 200% sem perda de funcionalidade; a 200%, painéis podem colapsar automaticamente, mas continuam acessíveis pelos atalhos.
- **Leitor de tela:** Narrator deve anunciar árvore, abas, mudanças de modo, banners e resultados de busca. Editor CodeMirror com `aria-label` "Editor de <nome>"; leitura com `<article>` e headings hierárquicos.

### 5.16 Idioma e textos

- UI e mensagens (incluindo `--help`, erros de CLI e toasts) em **pt-BR** na v1.0. Logs técnicos em inglês.
- Todas as strings ficam em `frontend/src/i18n/pt-BR.ts` (objeto tipado; nenhuma string de UI hardcoded em componentes). Datas relativas ("há 2 dias") via `Intl.RelativeTimeFormat('pt-BR')`; números e ordenação via `Intl`/`localeCompare('pt-BR')`.
- Conteúdo Markdown nunca é traduzido ou alterado. Nomes de exemplo em documentação usam acentuação e "—" para exercitar Unicode.
- Estrutura pronta para `en-US` (mesmas chaves), sem seletor visível até existir tradução revisada.

### 5.17 Identidade visual e tokens

Base: **Fluent 2 / Windows 11**, com o azul do Windows como único acento. Marca provisória "Tomo": bloco de marca em gradiente azul (`#60CDFF` → `#0A84FF`) com glifo de livro aberto em branco. O protótipo usa fontes locais do Windows (Segoe UI Variable, Cascadia Code); o app real não baixa fontes.

**Cores (principais)**

| Token | Escuro | Claro | Uso |
| --- | --- | --- | --- |
| `accent` | `#60CDFF` | `#005FB8` | Ações primárias, seleção, links, foco |
| `accent-2` | `#4CC2FF` | `#0067C0` | Hover de ações primárias |
| `on-accent` | `#00131C` | `#FFFFFF` | Texto/ícone sobre acento |
| `text` | `#FFFFFF` | `#1B1B1F` | Texto primário |
| `text-2` | `rgba(255,255,255,.74)` | `rgba(0,0,0,.62)` | Secundário |
| `text-3` | `rgba(255,255,255,.55)` | `rgba(0,0,0,.45)` | Terciário, marcadores, metadados |
| `solid` | `#1B1B1F` | `#FFFFFF` | Superfície de conteúdo (editor/leitura) |
| `layer` / `layer-2` | `rgba(255,255,255,.035)` / `.06` | `rgba(255,255,255,.5)` / `.72` | Sidebar, barras, abas |
| `card` | `rgba(255,255,255,.05)` | `rgba(255,255,255,.64)` | Cartões, campos, chips |
| `flyout` | `rgba(40,40,46,.9)` | `rgba(252,252,253,.94)` | Overlays, menus, diálogos (+ blur) |
| `stroke` / `stroke-2` | `rgba(255,255,255,.075)` / `.14` | `rgba(0,0,0,.07)` / `.14` | Divisores / bordas de controle |
| `danger` | `#FF99A4` | `#C42B1C` | Erro, excluir |
| `warning` | `#FCE100` | `#9D5D00` | Aviso, link ambíguo |
| `success` | `#6CCB5F` | `#0F7B0F` | Salvo, sucesso |

- **Mica:** no app real, `DWMWA_SYSTEMBACKDROP_TYPE = Mica` + `DWMWA_USE_IMMERSIVE_DARK_MODE` conforme tema. A sidebar e as barras usam camadas translúcidas sobre o Mica; a área de conteúdo usa `solid` para legibilidade. Fallback (Mica indisponível): fundo sólido `#1F1F23` (escuro) / `#F3F3F3` (claro).
- **Tokens de sintaxe:** em escuro, chaves `#7CC7FF`, strings `#9FE3A8`, palavras-chave `#D7A6FF`, números `#FFCF8A`, comentários `rgba(255,255,255,.38)`; em claro, `#005FB8`, `#0F7B0F`, `#7A3EB1`, `#A15C00`, `rgba(0,0,0,.42)`. Fundo de código inline/bloco: `rgba(0,0,0,.28)` (escuro) / `rgba(0,0,0,.045)` (claro).
- **Tipografia:** UI em Segoe UI Variable Text; títulos Display; mono Cascadia Code → Cascadia Mono → Consolas. Rampa: Caption 12/16 · Body 14/20 · Body Strong 14/20 semibold · Subtitle 16/22 semibold · Title 20/26 semibold · Title Large 28/36 semibold · Display 40/48 semibold. Leitura: 16/27 (configurável 14–22 px); editor: 14/22 mono (configurável 12–20 px).
- **Geometria:** grid de 4 px; espaçamentos 4/8/12/16/24/32; raios: 4 px controles e abas, 8 px cartões, flyouts, diálogos e blocos de código; janela arredondada pelo DWM (8 px). Alturas: barra de título 48, abas 36, itens de árvore 28, barra de status 28, controles 32.
- **Elevação:** sombras só em overlays e na janela: flyout `0 8px 24px rgba(0,0,0,.24)` (claro: `.16`); diálogo `0 32px 80px rgba(0,0,0,.45)` (claro: `.22`). Nada de sombra em linhas de árvore, abas ou cartões.
- **Movimento:** 150 ms `ease-out` para hover/foco; 200 ms para flyouts; 250 ms para diálogos; sem animações de layout. Com movimento reduzido, durações viram 1 ms.
- **Ícones:** Fluent System Icons (Regular, 20 px; 16 px em barras) via `@fluentui/react-icons` no app; o protótipo usa SVG inline equivalentes.
- **Estados de controle:** hover clareia/escurece superfície em ~6%; pressed reduz para ~4%; disabled usa `text` a 36% e sem hover; seleção em árvore/abas usa `accent-soft` (14% escuro / 9% claro) + barra/realce de acento.

### 5.18 Comandos da paleta (v1.0)

| Categoria | Comando | Atalho | Habilitado quando |
| --- | --- | --- | --- |
| Arquivo | Abrir arquivo… | — | Sempre (diálogo nativo, múltipla seleção) |
| Arquivo | Abrir pasta… | — | Sempre |
| Arquivo | Nova nota | `Ctrl+N` | Modo pasta |
| Arquivo | Nova pasta | — | Modo pasta |
| Arquivo | Salvar agora | `Ctrl+S` | Documento editável aberto |
| Arquivo | Renomear arquivo atual | `F2` | Arquivo em modo pasta |
| Arquivo | Mover arquivo atual… | — | Arquivo em modo pasta |
| Arquivo | Excluir arquivo atual… | — | Arquivo em modo pasta |
| Arquivo | Copiar caminho | — | Documento aberto |
| Arquivo | Copiar caminho relativo | — | Documento em modo pasta |
| Arquivo | Revelar no Explorer | — | Documento aberto |
| Abas | Fechar aba | `Ctrl+W` | Há aba ativa |
| Abas | Reabrir aba fechada | `Ctrl+Shift+T` | Pilha de abas fechadas não vazia |
| Abas | Fechar outras abas | — | Há mais de uma aba |
| Abas | Fechar todas as abas | — | Há abas |
| Visualização | Alternar leitura/edição | `Ctrl+E` | Documento de texto ativo |
| Visualização | Visualização dividida | `Ctrl+Shift+V` | Documento de texto ativo |
| Visualização | Mostrar/Ocultar painel esquerdo | `Ctrl+\` | Modo pasta |
| Visualização | Mostrar/Ocultar painel direito | `Ctrl+Shift+\` | Modo pasta |
| Visualização | Alternar tema (Claro → Escuro → Sistema) | — | Sempre |
| Visualização | Aumentar zoom / Diminuir zoom / Redefinir zoom | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Sempre |
| Navegação | Ir para arquivo… | `Ctrl+O` | Sempre |
| Navegação | Buscar na pasta | `Ctrl+Shift+F` | Modo pasta |
| Navegação | Buscar no arquivo | `Ctrl+F` | Documento de texto ativo |
| Navegação | Voltar / Avançar | `Alt+←` / `Alt+→` | Histórico disponível |
| Preferências | Configurações | `Ctrl+,` | Sempre |
| Preferências | Abrir pasta de dados do app | — | Sempre |
| Preferências | Sobre o Tomo | — | Sempre |

Rótulos dinâmicos refletem o estado (ex.: "Mostrar painel direito" ↔ "Ocultar painel direito"). Comandos de formatação inline (negrito etc.) são atalhos do editor, não entram na paleta na v1.0.

---

## 6. Markdown, wikilinks e índice

### 6.1 Pipeline de renderização e extração

- **Parser canônico:** `unified` + `remark-parse` (micromark) no frontend/worker. Plugins fixados por versão exata no `package.json`:
  - `remark-gfm` (tabelas, listas de tarefa, riscado, autolinks, notas de rodapé);
  - `remark-frontmatter` (YAML) + parser `yaml` em modo seguro (sem tags customizadas);
  - extensão micromark inline **wikilink** (nó mdast `wikilink` com `target`, `anchor`, `alias`, `rawTarget`, posição); não reconhece `[[` imediatamente precedido de `!` (embeds ficam literais na v1.0); respeita escape `\[[`;
  - extensão micromark inline **tag** (nó mdast `tag`), com as regras da seção 6.8;
  - `remark-rehype` com `allowDangerousHtml: false`; nós `html` do mdast são convertidos em **texto literal** por plugin próprio (HTML bruto aparece como está escrito, escapado);
  - `rehype-slug` (ids `h-<slug>`, com sufixo `-1`, `-2` em duplicatas) e plugin próprio que copia `position.start.line` do mdast para `data-source-line` em cada elemento de bloco; `data-source-line-end` não é necessário;
  - `rehype-highlight` (subconjunto de linguagens da seção 5.5), classes `hljs-*` estilizadas pelos tokens da seção 5.17;
  - saída para React via `hast-util-to-jsx-runtime` (componentes customizados para `a`, `img`, `input[type=checkbox]`, `code`, `table`). **Nunca** `dangerouslySetInnerHTML`; `rehype-sanitize` com allowlist roda antes da conversão como defesa em profundidade.
- **Uma única árvore, dois usos:** a mesma árvore mdast (mais o frontmatter) alimenta (a) o HTML da leitura/dividido e (b) a extração de metadados para o índice: headings, wikilinks, tags, aliases (v1.1), linhas de texto legível e contagem de palavras. O worker de índice usa exatamente a mesma função de parse do renderer (módulo `frontend/src/markdown/`), garantindo que preview e índice nunca discordem.
- **Texto legível (`searchLines`):** para cada linha do documento, o texto visível sem marcação — parágrafos e headings sem `#`/`**`, wikilinks substituídos pelo rótulo (ou alvo), URLs de links Markdown pelo texto, código sem cercas. Mantém **a mesma numeração de linhas** do arquivo. É a base da busca na pasta e da contagem de palavras. O HTML renderizado não é usado para busca.
- **Resolução de imagens:** `src` relativo é resolvido contra a pasta da nota e reescrito para a URL do protocolo local (9.8); `file:`, caminhos absolutos e traversal são bloqueados; `https?://` vira placeholder bloqueado (5.6).
- **Links Markdown comuns:** `[texto](nota.md)` relativo para `.md` dentro da raiz abre a nota (âncora suportada); `[texto](sub/pasta)` não abre a pasta na árvore: é apenas ignorado com um toast na v1.0; URLs externas abrem no navegador; esquemas não permitidos (`javascript:`, `vbscript:`, `data:`) são removidos.
- **Versionamento de gramática:** constante `INDEX_SCHEMA_VERSION` (inteiro) no módulo de parse. Qualquer mudança na gramática ou na forma do índice incrementa a constante e invalida todo o cache.

### 6.2 Sintaxe suportada por fase

| Recurso | v1.0 | v1.1 | Observação |
| --- | --- | --- | --- |
| CommonMark (headings ATX/setext, listas, citações, código, links, imagens) | Sim | Sim | Base |
| GFM: tabelas, tarefas, riscado, autolinks, notas de rodapé | Sim | Sim | `remark-gfm` |
| Frontmatter YAML | Sim (propriedades + tags/aliases) | Sim | YAML inválido não bloqueia |
| Wikilinks `[[...]]` | Sim | Sim | 6.3 |
| Tags `#tag` | Sim | Sim | 6.8 |
| HTML bruto | Texto literal | Texto literal | Nunca renderizado/executado |
| Callouts `> [!note]` | Não (citação comum) | Sim | Título + ícone por tipo |
| Matemática `$...$` / `$$...$$` | Não | Sim (KaTeX) | |
| `==destaque==` | Não | Sim | |
| Embeds `![[...]]` | Não (literal) | Sim | 10.1 |
| Links de bloco `^id` / `[[Nota#^id]]` | Não | Sim | 10.1 |
| Mermaid | Não (bloco de código) | Sim, sob demanda | Clique para renderizar |
| MDX / JS em Markdown | Nunca | Nunca | Fora de escopo |
| HTML remoto (imagens) | Bloqueado | Bloqueado por padrão, preferência global | 10.1 |

### 6.3 Sintaxe dos wikilinks

```
[[alvo]]                      [[alvo|rótulo]]
[[alvo#âncora]]               [[alvo#âncora|rótulo]]
[[#âncora]]                   [[#âncora|rótulo]]        (mesmo arquivo)
[[pasta/alvo]]                [[./alvo]]   [[../alvo]]
```

- Delimitadores `[[` e `]]`; sem aninhamento; sem quebra de linha; alvo máximo de 512 caracteres; o primeiro `#` não escapado separa o alvo da âncora; o primeiro `|` não escapado (fora de tabela) separa a âncora/rótulo; `\|` é aceito como separador de rótulo dentro de tabelas GFM e removido ao renderizar (o editor insere `\|` automaticamente ao completar wikilink com rótulo dentro de tabela). Rótulo vazio equivale a sem rótulo. Espaços nas extremidades de alvo, âncora e rótulo são removidos.
- **Rótulo exibido:** o alias, se presente; senão o alvo como escrito, sem a extensão `.md` final. A âncora não aparece no texto (fica no tooltip junto com o caminho resolvido).
- `[[alvo]]` **não** reconhece: `![[...]]` (v1.0), ocorrências dentro de código inline/cercado, nem `\[[...]]` escapado (este vira texto literal `[[...]]` sem a barra).
- Extensão `.md` no alvo é opcional e ignorada na resolução (`[[Nota.md]]` ≡ `[[Nota]]`). Caminhos usam `/`; `\` no alvo é normalizado para `/`.
- Em modo arquivo único, wikilinks não são interpretados na leitura (texto literal) e não são clicáveis; o editor os destaca em estilo neutro com tooltip "Abra a pasta para ativar wikilinks".

### 6.4 Algoritmo de resolução

Entrada: `rawTarget`, `anchor`, `linkingRelPath`, snapshot do índice. Normalização: Unicode **NFC** dos dois lados; comparação **case-insensitive** (Windows); acentos são significativos (não há dobra de diacríticos). O alvo é limpo de extensão `.md/.markdown/.mdown` final antes de comparar.

1. **Alvo vazio:** destino é o próprio arquivo que linka (link de âncora). Vai direto ao passo 6.
2. **Alvo com caminho** (contém `/` ou começa com `./` ou `../`):
   - `./` ou `../`: juntar com a pasta do arquivo que linka e normalizar; se escapar da raiz → status `outside`.
   - Caso contrário: casar contra o **caminho relativo à raiz sem extensão** de cada nota (case-insensitive). Se nenhum casar, tentar de novo como caminho relativo à pasta do arquivo que linka; se escapar da raiz → `outside`.
   - Resultado: 0 candidatos → `unresolved`; 1 → `resolved`; >1 (possível por diferenças de caixa/NFC) → `ambiguous`.
3. **Alvo só com nome** (sem `/`): candidatos = notas cujo **basename sem extensão** é igual ao alvo (case-insensitive). *(v1.1: aliases de frontmatter também concorrem.)*
   - 0 → `unresolved`.
   - 1 → `resolved`.
   - >1 → se exatamente **um** candidato estiver na mesma pasta do arquivo que linka, ele vence; caso contrário → `ambiguous` com todos os candidatos (ordenados por caminho relativo). Não há desempate por "caminho mais curto" nem alfabético.
4. **Status:** `resolved` (com `resolvedRelPath`), `unresolved`, `ambiguous` (com `candidates[]`), `outside`.
5. **Âncora (passo 6):** com o arquivo resolvido, casar `anchor` (normalizada: trim, espaços internos colapsados, case-insensitive, NFC) contra o texto dos headings do destino (sem `#` finais) ou contra o slug do heading. Vários headings com o mesmo texto → primeiro. Não encontrada → o link continua `resolved` com `anchorMissing: true` (abre o topo do arquivo; tooltip "Título não encontrado"); não vira não resolvido e não cria arquivo.
6. **Re-resolução:** o worker re-resolve todos os links após cada mudança estrutural do índice (arquivo adicionado/removido/renomeado) e para o arquivo alterado. Links nunca guardam o destino resolvido como verdade: `resolvedRelPath` é derivado.
7. **Ambiguidade na UI:** seletor com todos os candidatos (caminho relativo completo). A escolha vale só para aquela navegação; no editor, a ação "Qualificar link" reescreve o alvo para o caminho relativo à raiz sem ambiguidade (sem extensão). Em backlinks, links ambíguos contam como menção potencial para cada candidato com selo "ambíguo".

Exemplos: `[[Ideias]]` a partir de `Roteiro do app.md` → `Ideias.md` se for o único; `[[Referências/Design Fluent]]` → por caminho; `[[Design Fluent|o guia]]` → resolve e exibe "o guia"; `[[#Atalhos]]` → heading do próprio arquivo; com `a/Nota.md` e `b/Nota.md`, `[[Nota]]` a partir da raiz é ambíguo; a partir de `a/Outra.md` resolve para `a/Nota.md` (mesma pasta).

### 6.5 Links não resolvidos e criação de notas

- **Aparência:** editor com sublinhado tracejado apagado; leitura com a mesma distinção e tooltip "Criar '<alvo>'". Ambíguos usam cor de aviso e "Escolher destino". `outside` tem tooltip "Fora da pasta aberta — não é possível criar".
- **Clique** (leitura) ou **`Ctrl+clique`/`Ctrl+Enter`** (editor) em link `unresolved`:
  - `files.unresolvedLinkAction = sameFolder` (padrão): cria ao lado da nota atual;
  - `root`: cria na raiz;
  - `ask`: popover com "Criar ao lado da nota" / "Criar na raiz" (padrão da nota em destaque).
- **Nome e caminho criados:**
  - Alvo só com nome → `<alvo>.md` na pasta escolhida, preservando a caixa digitada.
  - Alvo com caminho relativo (`./x`, `../x`) → resolvido contra a pasta da nota atual; alvo com caminho sem prefixo (`sub/x`) → relativo à **raiz**; diretórios intermediários são criados. Qualquer resultado que escape da raiz é bloqueado (`outside`).
  - Caracteres inválidos para nome de arquivo no Windows, nomes reservados, alvo vazio ou terminado em espaço/ponto → criação bloqueada com toast "Não é possível criar '<alvo>': nome inválido no Windows." O usuário edita o link.
  - Se o arquivo passar a existir (corrida), ele é apenas aberto.
- **Conteúdo:** arquivo novo nasce vazio (0 bytes); abre em modo edição, cursor na linha 0, foco no editor. Sem toast de sucesso (a nova aba é o feedback). O índice é atualizado de forma incremental; o link passa a resolvido e o backlink aparece na nota criada.
- Nunca cria a partir de link `ambiguous` ou `outside`. Em modo arquivo único, links não são clicáveis (6.3).
- "Nova nota" (`Ctrl+N`, botão `+`, botões da árvore): cria `Nota sem título.md` na pasta do arquivo ativo (ou na pasta selecionada na árvore, ou na raiz), desambiguando com sufixo ` 2`, ` 3`…; cria o arquivo imediatamente e o abre em edição com o cursor no início do editor. Renomear é feito com `F2` (não há renomear inline no título da aba). Pastas usam `Nova pasta` e entram em renomear inline.

### 6.6 Navegação e histórico

- **Alvos de navegação:** wikilink clicado/comandado, link Markdown local, item de backlink, resultado de busca, item de outline (mesmo arquivo), abas/quick switcher/árvore. Cada navegação para `(relPath, linha/âncora)` empurra `{relPath, line, anchor?, scrollTop, viewMode}` no histórico do workspace (máx. 50; entradas de arquivos inexistentes são descartadas ao usar).
- **Abrir destino:** se já existe aba para o arquivo, apenas ativa essa aba e posiciona; senão abre nova aba à direita da ativa com o último modo de visualização usado no workspace (padrão `edit`). `Ctrl+Enter` em resultado de busca abre em `edit`; o restante segue o modo atual.
- **Posicionamento:** em edição, cursor na linha e coluna do link/ocorrência e linha centralizada; em leitura, rola até o bloco `data-source-line` mais próximo (para linha) ou até o heading `#âncora` (com foco visual breve). Em dividido, ambos.
- `Alt+←` / `Alt+→` e botões laterais do mouse percorrem o histórico sem empurrar novas entradas; a posição de rolagem/cursor atual é salva na entrada antes de sair. Voltar para uma aba que foi fechada reabre o arquivo.
- O histórico persiste na sessão da pasta (seção 4.4), não entre execuções do app.

### 6.7 Renomear/mover e reescrita de links (refactor)

**Gatilhos:** renomear arquivo/pasta (`F2`), "Mover para…" (arquivo), ambos pelo app. Exclusão não reescreve nada (links viram não resolvidos). Renomear/mover por fora do app **não** reescreve links (o índice apenas atualiza caminhos; links antigos viram não resolvidos).

**Sequência:**

1. **Flush:** salvar (flush) todos os documentos abertos da raiz que estejam dirty. Se algum falhar/conflitar, abortar a operação com banner; nada é renomeado.
2. **Renomear no disco:** `os.Rename` (arquivo ou diretório) via Go. Nomes validados como em 5.11. Renomeação só de caixa no Windows é feita em dois passos (tmp) e **não** gera reescrita (resolução é case-insensitive). Trocar a extensão para fora da família Markdown (ex.: `.md` → `.txt`) é permitido com aviso prévio de que links para o arquivo deixarão de funcionar; para dentro da família (`md`→`markdown`), links continuam.
3. **Plano de reescrita (worker):** o índice aplica o mapa `oldRel → newRel` (para pasta: prefixo) e, para cada link de cada nota indexada cujo destino resolvido foi afetado, calcula o novo alvo preservando o **estilo** do link original:
   - **só nome:** mantém só nome **se** o novo basename continuar sendo único entre todas as notas (continua resolvendo para o destino); caso contrário, promove para caminho relativo à raiz sem extensão;
   - **relativo à raiz:** novo caminho relativo à raiz sem extensão;
   - **relativo (`./`/`../`):** novo caminho relativo à pasta da nota que linka, mantendo o prefixo `./` quando o original o usava (ou quando o resultado for só o basename);
   - **âncora e rótulo:** preservados exatamente como escritos (incluindo `\|` em tabelas);
   - links `ambiguous`, `unresolved` e `outside` não são tocados; links de/para arquivos fora do índice não são garantidos.
   - Só os intervalos do **alvo** são substituídos no texto original (posições do mdast), preservando o resto byte a byte (EOL, espaçamento, frontmatter).
4. **Aplicação:**
   - Notas **não abertas**: Go grava o novo conteúdo atomicamente, somente se o hash atual do arquivo for igual ao hash sobre o qual o plano foi calculado; caso contrário, marca como "ignorado" (conflito).
   - Notas **abertas** (dirty ou limpas): o frontend aplica uma transação do CodeMirror (preservando undo); buffers limpos ficam dirty e seguem o autosave normal; buffers dirty continuam dirty. O autosave usa a detecção de conflito da seção 7.3, então alterações externas nunca são sobrescritas.
   - Escritas do refactor são registradas na supressão de eco do watcher (7.4).
5. **Estado após:** abas, histórico, pastas expandidas e MRU têm caminhos remapeados; índice atualiza (remove antigo, adiciona novo, re-resolve); worker emite resumo: toast "N links atualizados em M arquivos" quando N > 0; se houve ignorados, banner de aviso com a lista (até 5 nomes + contagem) e instrução de revisar. Erros de escrita seguem o banner "Erro ao salvar".
6. **Pastas:** renomear uma pasta dentro do mesmo pai reescreve apenas links **qualificados por caminho** que apontam para arquivos dentro dela; links só por nome continuam válidos (basename não mudou) e não são alterados. Mover pastas e arrastar-e-soltar com refactor completo ficam para a v1.2; "Mover para…" na v1.0 é apenas para arquivos.
7. **Desfazer:** não há desfazer automático do refactor na v1.0 (renomear de volta executa nova reescrita, que pode não restaurar links promovidos de nome para caminho). A v1.1 adiciona "Desfazer" no toast, revertendo renomeação + reescritas em bloco.
8. **Limites:** arquivos ignorados/pastas ocultas nunca são lidos nem reescritos; notas abertas em aba fora dos limites do índice (ex.: > 2 MB) entram no plano por serem conhecidas (parse sob demanda), mas notas não abertas e não indexadas não.

---

### 6.8 Tags

- **Inline:** `#` no início do texto ou precedido de espaço/pontuação (nunca colado a letra, número ou `#`); corpo formado por letras Unicode, dígitos, `_`, `-` e `/` (segmentos de hierarquia não vazios, sem `/` no final); precisa conter ao menos uma letra. `#123` não é tag. `# Título` não é tag (espaço). `https://x/#parte` não é tag (`#` precedido de `/`). `\#tag` escapado não é tag.
- **Exclusões:** código inline e blocos cercados nunca geram tags (a extensão micromark só atua em texto).
- **Frontmatter:** chave `tags` (lista ou string única; itens com ou sem `#` inicial; mesma gramática de caracteres). Outras chaves não viram tags na v1.0. `aliases` é lido e exibido nas propriedades, mas só participa da resolução na v1.1.
- **Identidade:** normalizada (NFC + minúsculas) para agrupamento; exibição usa a grafia da primeira ocorrência em ordem de índice. Contagem de notas únicas; para tags-pai na árvore, a contagem agrega descendentes (`#decisões` inclui `#decisões/arquitetura`).
- **Ordenação:** alfabética pt-BR, case-insensitive; tags sem hierarquia e árvores hierárquicas na mesma lista.
- **Busca:** `tag:#decisões/arquitetura` casa notas com a tag exata (para folhas) e, para um prefixo como `tag:#decisões`, inclui as descendentes. Clique em tag inline/na leitura/propriedades abre o painel Busca com esse filtro. Contagem no painel Tags atualiza a cada mudança do índice.
- Tags em links Markdown, URLs ou atributos HTML não são reconhecidas (HTML é texto literal; `#` em URL não é precedido de espaço).

### 6.9 Segurança da renderização e do WebView

- **Sem execução de HTML/JS de notas:** HTML bruto vira texto; a árvore hast é convertida em elementos React conhecidos via `hast-util-to-jsx-runtime`; `rehype-sanitize` com allowlist roda antes (defesa em profundidade). Não existe `dangerouslySetInnerHTML` no código de renderização. Atributos como `onclick`, `onerror`, `style` e `srcdoc` nunca passam.
- **URLs:** componentes customizados de `a` só aceitam `http:`, `https:` e `mailto:` (abrem via `Browser.OpenURL` do Wails, após allowlist) e caminhos relativos/âncoras locais. `javascript:`, `vbscript:`, `data:` e `file:` são descartados (o texto permanece, sem link). Imagens aceitam apenas caminho relativo local resolvido pelo protocolo local e `https:` (como placeholder bloqueado até clique).
- **Protocolo local de assets (9.8):** handler no backend, não acesso direto do WebView ao disco. Requisitos: apenas extensões de imagem da lista (5.4/4.5); caminho resolvido contra a raiz ativa registrada (não aceita raiz arbitrária vinda do frontend); rejeita `..`, caminhos absolutos, UNC, ADS (`arquivo.png:stream`), dispositivos (`CON`, `NUL`), symlinks/junctions que resolvam para fora da raiz; `Content-Type` forçado pela extensão, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`; nunca serve `.md`, `.txt`, configs ou logs. SVG é servido como `image/svg+xml` e usado somente em `<img>`/fundo CSS (contexto de imagem, sem scripts); `Content-Security-Policy: default-src 'none'` na resposta do asset.
- **SVG em aba de imagem:** exibido em `<img>` com `src` do protocolo local, nunca inline nem em `<object>/<iframe>`.
- **CSP do documento do app:** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' tomo-local: data:; font-src 'self'; connect-src 'self' ipc: http://ipc.localhost; frame-src 'none'; object-src 'none'; base-uri 'none'` (ajustar `connect-src` ao IPC do Wails v3; sem `unsafe-eval`). Sem scripts remotos, sem fontes remotas, sem CDN.
- **Navegação:** o WebView nunca navega para fora da origem do app; tentativas de navegação são canceladas e URLs externas (allowlist) abertas no navegador do sistema. DevTools desabilitado em builds de release (habilitável só em build de desenvolvimento).
- **IPC/bindings:** serviços expostos apenas com os métodos listados em 9.4; toda entrada (caminhos, nomes, conteúdos) é validada e confinada à raiz ativa. O frontend nunca recebe um handle de sistema de arquivos genérico.
- **YAML:** schema seguro do pacote `yaml` (sem funções, sem tags customizadas, limite de tamanho/aliases para evitar billion laughs).
- **Conteúdo remoto:** nenhuma requisição na inicialização; imagens externas só por clique; v1.1 ganha preferência global desligada por padrão. Links externos só por ação do usuário.
- **Dependências:** versões fixadas (lockfiles), `npm audit` + `govulncheck` no CI, revisão de licenças embutida em "Sobre".
- **Privacidade:** logs nunca incluem conteúdo de notas nem o texto digitado; apenas caminhos relativos, códigos de erro e tempos.
- **Mermaid (v1.1):** `securityLevel: 'strict'`, renderização isolada, sem links clicáveis por padrão.

### 6.10 Modelo do índice

O índice vive no Web Worker (`frontend/src/indexer/`), em memória, e é uma função pura de `{arquivos, conteúdos, INDEX_SCHEMA_VERSION}`.

```ts
type IndexEntry = {
  relPath: string;            // canônico, com extensão original
  kind: 'md' | 'txt';
  basename: string;           // com extensão
  dir: string;                // "" para raiz
  mtimeMs: number;
  size: number;
  status: 'ok' | 'skipped-too-large' | 'invalid-utf8';
  headings: { depth: 1|2|3|4|5|6; text: string; normalized: string; slug: string; line: number }[];
  links: { target: string; anchor?: string; alias?: string; form: 'name'|'root'|'relative';
           line: number; column: number; endColumn: number;   // posição do ALVO no texto (para refactor)
           status: 'resolved'|'unresolved'|'ambiguous'|'outside';
           resolvedRel?: string; anchorMissing?: boolean; candidates?: string[] }[];
  tags: { name: string; normalized: string; line: number }[];
  aliases: string[];          // frontmatter (exibição na v1.0; resolução na v1.1)
  searchLines: string[];      // texto legível, alinhado às linhas do arquivo
  wordCount: number;
  frontmatterValid: boolean;
};
```

- **Estruturas derivadas:** `fileList` (para quick switcher e contagens), `byBasename: Map<normalized, relPath[]>`, `byPath: Map<normRelWithoutExt, relPath>`, `backlinks: Map<targetRel, {sourceRel, linkIndex}[]>`, `tags: Map<normTag, {display, relPaths:Set}>`, `entries: Map<relPath, IndexEntry>`.
- **Operações expostas pelo worker:** `reset()`, `setGeneration(n)`, `applyCandidates(batch)`, `applyContents(batch)`, `remove(relPaths[])`, `resolveAll()`, `queryQuickSwitcher(query)`, `queryBacklinks(relPath)`, `queryOutline(relPath)`, `queryTags()`, `search(query, opts)`, `getRenamePlan({from,to})`, `applyRenameToIndex({from,to})`, `exportCache()` / `importCache(snapshot)`.
- **Snapshots para a UI:** o worker não envia o índice inteiro a cada mudança; envia `index:status` (contadores/progresso/versão) e resultados de consultas incrementais (backlinks/outline/tags do arquivo ativo, contagem de tags). A UI mantém apenas o necessário para renderizar.
- **Custo:** resolução completa é O(total de links); com 10.000 notas e ~50.000 links leva poucos milissegundos em JS, então é refeita a cada mudança estrutural (arquivo adicionado/removido/renomeado) e para o arquivo modificado quando só o conteúdo muda.

### 6.11 Indexação, cache e invalidação

**Abertura de workspace (ordem):**

1. Go resolve a raiz, inicia o **watcher** e enfileira eventos até o scan terminar (para não perder mudanças durante a varredura).
2. Go varre a árvore em busca de `.md/.markdown/.mdown/.txt` (regras de 6.12), limitado ao teto de índice, e envia `index:candidates` em lotes de até 500 (`relPath, mtimeMs, size, kind`).
3. Worker pede o cache ao Go (`CacheService.Load(rootKey)`), valida `schemaVersion === INDEX_SCHEMA_VERSION` e a raiz; entradas com mesmo `mtimeMs` e `size` são aceitas sem reler o arquivo. As demais (e arquivos novos) entram na fila de leitura.
4. Go lê os arquivos pendentes em lotes (até 32 arquivos ou 1 MB por lote) e envia `index:content` (`relPath, content`). O worker faz parse, resolve links e emite os resultados incrementais. A UI mostra "Indexando X de Y notas…".
5. Ao estabilizar (2 s sem mudanças), o worker exporta o cache e o Go grava `%APPDATA%\Tomo\index\<rootHash>.json` atomicamente.

**Watcher e mudanças externas:**

- Go usa `fsnotify` (ReadDirectoryChangesW no Windows) de forma recursiva, registrando cada diretório visitado (respeitando ignores); junta eventos por caminho numa janela de coalescência de 200 ms e re-verifica o estado no disco (`stat`/leitura do diretório) para normalizar saves atômicos e renomeações em `added` / `modified` / `removed` (caminhos relativos).
- Emite `fs:changed {generation, added[], modified[], removed[]}`. Para `added/modified` de arquivo de texto dentro dos limites: Go lê e envia o conteúdo ao worker; `removed`: worker remove do índice; `resolveAll()` roda para mudanças estruturais. Mudanças em arquivos de texto não indexados (acima do teto, > 2 MB) apenas atualizam a árvore/sessão.
- Eventos de diretório novo são expandidos (varredura do diretório adicionado). Diretórios removidos geram `removed` para seus arquivos conhecidos.
- **Supressão de eco:** toda escrita feita pelo app (autosave, refactor, lixeira) registra `{relPath, hash, expiresAt = agora + 3 s}`. Evento do watcher para o mesmo caminho com hash atual igual ao registrado é descartado. Hash diferente ou expirado segue o fluxo normal (pode ser o caso de um conflito real).
- Watcher é reiniciado a cada troca de workspace; `generation` invalida mensagens atrasadas de gerações anteriores.

**Cache:**

- Arquivo JSON por raiz: `{ schemaVersion, rootKey, savedAt, entries: IndexEntry[] }`, somente para arquivos com `size ≤ 256 KB`; arquivos maiores são indexados em memória a cada abertura (sem cache).
- Escrita atômica (tmp + rename) com debounce de 2 s após estabilização e flush no fechamento/troca de workspace. Falha de escrita de cache é logada e ignorada. Cache nunca é escrito dentro da raiz do usuário.
- Invalidação: `schemaVersion`, `mtimeMs`/`size` diferentes, entrada corrompida (entrada é descartada, não o arquivo inteiro necessariamente), raiz diferente. Um cache ilegível é sobrescrito na próxima gravação.
- O cache é opcional: apagá-lo só aumenta o tempo de abertura; nunca altera conteúdo de notas.

### 6.12 Escopo e limites de indexação

| Regra | Valor |
| --- | --- |
| Diretórios ignorados (em qualquer profundidade, inclusive para árvore e refactor) | Nome iniciado por `.` (inclui `.git`, `.obsidian`, `.trash`) e `node_modules`. A raiz em si pode ser um diretório oculto — a regra vale só para descendentes. |
| Links simbólicos, junctions e outros pontos de reparse | Não são percorridos nem exibidos como pasta; arquivos symlink para dentro da raiz são tratados como arquivo comum, desde que o alvo real permaneça dentro da raiz. |
| Extensões indexadas | `.md`, `.markdown`, `.mdown` (notas) e `.txt` (texto). |
| Teto de índice por raiz | **10.000 arquivos de texto**, em ordem de varredura determinística (caminhamento em profundidade com nomes ordenados por `localeCompare('pt-BR', {numeric:true, sensitivity:'base'})`). Excedentes aparecem na árvore, mas ficam fora de links, backlinks, tags, quick switcher e busca. Aviso "Índice parcial" (5.14). |
| Tamanho para indexar conteúdo | ≤ 2 MB **e** ≤ 20.000 linhas (mesmo limite flexível de abertura). Acima disso o arquivo aparece na árvore e pode ser aberto (regras de arquivo grande), mas não entra no índice. |
| UTF-8 inválido | Entrada `status: 'invalid-utf8'`; não participa de links/tags/busca; pode ser aberto somente leitura. |
| Pai seguro (sondagem implícita da CLI) | > 2.000 arquivos suportados ou > 1.000 diretórios → modo arquivo único (4.2). |
| Varredura de pasta adicionada pelo watcher | Mesmos limites; se o teto de índice já foi atingido, novos arquivos não são indexados (avisados no contador). |

- A árvore não depende do índice: é carregada por diretório sob demanda e mostra todos os arquivos suportados (4.5) mesmo quando não indexados. Listas longas (árvore, resultados de busca, quick switcher) DEVEM ser virtualizadas.
- Ordem de varredura do índice: caminhamento em profundidade com nomes ordenados por `localeCompare('pt-BR', {numeric:true, sensitivity:'base'})`; os primeiros 10.000 arquivos de texto são indexados, de forma determinística entre execuções.

### 6.13 Busca na pasta (implementação v1.0)

- Linear scan no worker sobre `searchLines` de todas as entradas `ok` (notas e TXT), com divisão em fatias cooperativas (a cada ~5 ms de trabalho, devolve o controle ao event loop para manter a UI fluida e poder cancelar).
- **Casamento:** padrão literal (padrão case-insensitive via NFC + minúsculas; acentos significativos), palavra inteira (fronteiras Unicode) ou expressão regular JavaScript (flags `i` opcional, `u`; sem `g` compartilhado entre linhas). Em modo regex, operadores não são interpretados e a consulta inteira é a expressão.
- **Operadores (fora de regex):** `tag:#nome` → notas com a tag (prefixo inclui descendentes); `path:trecho` → caminho relativo contém o trecho (case-insensitive, `/` normalizado); `"frase exata"` → termo literal; termos livres são combinados com AND. Sintaxe inválida de operador (ex.: `tag:` sem valor) é tratada como texto literal.
- **Resultados:** agrupados por arquivo em ordem de caminho; até 500 matches no total; cada match guarda `{relPath, line, text, ranges[]}` com trecho contextual de até 160 caracteres (início ajustado para não cortar o match; reticências quando truncado). O worker envia resultados em lotes de 50 e um resumo final (`totalMatches`, `totalFiles`, `truncated`, `elapsedMs`).
- **Ordenação dentro do arquivo:** por linha; a mesma linha com múltiplos matches gera um único resultado com vários intervalos destacados.
- **Atualização:** opera sobre o último estado indexado (após autosave + índice, tipicamente ≤ 1,5 s após parar de digitar). O worker mantém a última consulta e a reexecuta quando o índice muda; a UI só aceita resultados da consulta de maior `generation`.
- **Desempenho alvo:** primeira página de resultados ≤ 300 ms para 5.000 arquivos típicos (≤ 50 MB de texto legível).
- Consulta vazia mostra dica; 1 caractere (fora de regex) mostra "Digite ao menos 2 caracteres"; regex inválida mostra erro inline.

---

## 7. Arquivos: leitura, escrita e conflitos

### 7.1 Codificação, EOL e BOM

- **Entrada suportada na v1.0:** UTF-8 válido, com ou sem BOM. `ReadDocument` retorna `{content, hasBOM, eol, mixedEol, mtimeMs, size, hash, validUtf8, lineCount, readOnly}`.
  - `content` é o texto **normalizado para LF**, sem BOM, pronto para o CodeMirror.
  - `eol` é `crlf` se o primeiro terminador do arquivo for `\r\n`; senão `lf`. `mixedEol = true` quando há mais de um estilo; CR solitário é tratado como LF. Arquivos só-CR são normalizados para LF ao salvar.
  - `hasBOM`: BOM UTF-8 (`EF BB BF`) é removido do buffer e regravado no salvamento.
  - Arquivo com bytes NUL nos primeiros 8 KB é tratado como binário: não abre no editor (toast "Não é um documento de texto suportado"); mesmo que a extensão seja suportada, é recusado como binário.
- **UTF-8 inválido** (incluindo UTF-16 sem conversão): `validUtf8=false`, conteúdo de exibição com bytes inválidos substituídos por `U+FFFD`, aberto somente leitura com o banner de codificação não suportada (5.14). `SaveDocument` recusa (`ENCODING`).
- **Round-trip:** carregar e salvar sem edições DEVE reproduzir os mesmos bytes (salvo arquivos com EOL misto/CR, normalizados para o EOL dominante). Não adicionar nem remover newline final automaticamente. Não reformatar Markdown, frontmatter ou espaços.
- **Salvamento:** conteúdo do buffer (LF) → juntar linhas com `eol` → UTF-8 → prefixar BOM se `hasBOM` → gravar.
- A codificação e o EOL atuais aparecem em tooltip na barra de status ("UTF-8 · CRLF"); o seletor de codificação fica para a v1.1 (10.1).

### 7.2 Autosave e escrita atômica

**Estados por documento:** `clean` → `dirty` (buffer ≠ disco) → `saving` → `clean` | `dirty` (houve edição durante o salvamento) | `conflict` | `saveError` | `readOnly` | `removed`.

- **Disparadores:** digitação (debounce configurável, padrão 800 ms, faixa 300–5000 ms); perda de foco da janela; troca de aba; fechamento de aba; fechamento da janela; `Ctrl+S` (flush imediato); antes de renomear/mover (6.7). Com `editor.autosave=false`, só `Ctrl+S` e os diálogos de fechamento salvam.
- **Single-flight:** no máximo um salvamento em andamento por documento. Edições durante o `saving` continuam no buffer e agendam outro salvamento ao terminar. O resultado de um salvamento só é aplicado se o documento ainda existir e a aba não tiver sido fechada/recarregada.
- **Pré-condição de conflito:** antes de gravar, o Go relê o arquivo e compara o **hash SHA-256 do disco** com o `baseHash` do documento (seção 7.3). Divergência → `CONFLICT`, nenhuma escrita. Arquivo ausente → `REMOVED`. Sem permissão/atributo somente leitura → `READ_ONLY`.
- **Escrita atômica (Windows):**
  1. Serializar bytes (7.1) e confirmar que o hash do buffer difere do `baseHash` (nada a fazer → clean).
  2. Criar temporário **no mesmo diretório** do destino: `.tomo-tmp-<12 hex>.tmp` (atributo oculto), gravar tudo, `Sync()`, fechar.
  3. Substituir o destino atomicamente: `ReplaceFileW` quando o destino existe (preserva ACL, atributos e criação); `MoveFileExW(MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)` quando não existe. Em erro, remover o temporário; o original permanece intacto.
  4. Atualizar `baseHash/mtime/size`, registrar supressão de eco (7.4) e notificar o frontend (`saveState: clean`).
- **Exceção ao princípio "nada na pasta do usuário":** o temporário `.tomo-tmp-*.tmp` existe só durante a gravação (milissegundos), é oculto, ignorado pela árvore/watcher e removido ao final ou em erro. Temporários órfãos (mesmo padrão, com mais de 24 h) são removidos ao abrir o workspace. Nenhum outro arquivo auxiliar é criado na raiz.
- **Falhas:** erro de disco/permissão/lock retorna `saveError` com mensagem do SO traduzida; o buffer permanece intacto e dirty; a barra de status mostra "Erro ao salvar" e o banner oferece "Tentar novamente" / "Copiar conteúdo".
- **Fechamento de aba/janela:** com autosave ligado, dispara flush de todos os dirty. Salvamentos bem-sucedidos liberam o fechamento; conflito pendente **interrompe** o fechamento e foca o banner correspondente; erro de escrita pergunta "Descartar alterações não salvas?" (Descartar e fechar / Cancelar) antes de fechar. Com autosave desligado, aba/janela com dirty pergunta "Salvar / Descartar / Cancelar". Fechar a janela com documento em composição IME aguarda o `compositionend`.
- **Sem "untitled":** toda aba tem arquivo em disco; "Nova nota" cria o arquivo na hora (6.5). Não há recuperação de buffers não salvos após crash (além do último salvamento bem-sucedido).

### 7.3 Conflitos e alterações externas

- **Base de sincronização:** cada documento aberto guarda `{baseHash, mtimeMs, size}` do último conteúdo lido ou gravado pelo app. O hash é a verdade; `mtime/size` servem apenas como atalho de índice.
- **Detecção no salvamento:** disco ausente → `REMOVED`; hash do disco igual a `baseHash` → grava; hash do disco igual ao hash do buffer → apenas atualiza a base (clean); caso contrário → `CONFLICT`.
- **"Manter minhas alterações" (resolver conflito):** antes de sobrescrever, o Go grava uma cópia da versão do disco em `%APPDATA%\Tomo\backups\conflicts\<AAAAMMDD-HHMMSS>-<nome>`, depois grava o buffer atomicamente e limpa o conflito. Toast informa o backup ("Versão externa preservada em backup"). Backups são podados (mantém os 100 mais recentes / 30 dias).
- **"Recarregar do disco":** pede confirmação ("Descartar suas alterações e recarregar do disco?"); relê o arquivo, substitui o conteúdo do editor via transação de reset (limpa undo/redo do documento), zera dirty e conflito. Se o arquivo sumiu, mostra o estado "removido externamente".
- **Auto-recarregamento silencioso:** documento **clean** cujo arquivo muda por fora é recarregado automaticamente (preserva aba, modo, cursor dentro dos limites e rolagem aproximada; se houver composição IME em andamento, adia até o `compositionend`). O preview em dividido acompanha.
- **Documento dirty alterado por fora:** o autosave é pausado e o banner de conflito aparece imediatamente (não espera o próximo salvamento). Se o disco voltar a ser igual à base (ex.: editor externo desfez), o banner some e o autosave é retomado.
- **Removido externamente:** banner próprio (5.14); buffer preservado; "Salvar novamente" recria o arquivo no mesmo caminho (se a pasta existir) e "Fechar aba" descarta. Documento clean removido também mostra o banner (não fecha a aba sozinho). Um rename externo chega como `removed` + `added`; a aba não segue o arquivo.
- **Ordem:** eventos do watcher são processados em fila por documento; um salvamento em andamento tem prioridade e seu resultado é comparado com o estado do buffer no momento em que a resposta chega. Nunca há dois escritores do mesmo arquivo dentro do app (single-flight por caminho, incluindo refactor).

### 7.4 Reação a eventos do watcher (documentos abertos)

- O watcher (6.11) entrega `fs:changed` com caminhos relativos após coalescência de 200 ms. O tratamento é: ignorar caminhos com supressão de eco válida; para cada caminho afetado, se houver aba aberta, comparar o hash atual do disco com a base do documento e aplicar 7.3.
- Arquivos fechados: apenas atualizam índice, árvore, sessão de pastas expandidas (pastas novas aparecem) e resultados de busca/quick switcher.
- Se um diretório expandido for removido por fora, a árvore remove o nó; abas de arquivos afetados seguem 7.3 ("removido externamente").
- Eventos de uma geração anterior do workspace (após troca de raiz) são descartados.
- Watcher não observa `%APPDATA%` nem arquivos temporários `.tomo-tmp-*`.

### 7.5 Limites de arquivo (resumo)

| Contexto | Limite flexível | Limite rígido |
| --- | --- | --- |
| Abrir para leitura/edição | > 2 MB **ou** > 20.000 linhas → abre somente leitura com "Abrir mesmo assim" | > 20 MB **ou** > 200.000 linhas → não abre no editor; modal "Abrir no app padrão" |
| Indexar (links, tags, busca) | ≤ 2 MB **e** ≤ 20.000 linhas | Acima: fora do índice (mas visível e abrível) |
| Cache de índice | arquivos ≤ 256 KB | Acima: indexado em memória a cada abertura |
| Busca na pasta | 2 MB por arquivo; 500 matches; 10.000 arquivos indexados | — |
| Linhas do editor | Sem limite próprio além do limite rígido; virtualização do CM6 | — |

### 7.6 Operações de arquivo (criar, renomear, mover, excluir)

| Operação | Regras |
| --- | --- |
| **Criar nota** | Nome `Nota sem título.md` (ou `<alvo>.md` por wikilink), na pasta calculada; criação exclusiva (`O_CREATE|O_EXCL`), nunca sobrescreve; colisão em "Nova nota" ganha sufixo ` 2`, ` 3`…; abre em edição com foco no editor. |
| **Criar pasta** | `Nova pasta` (sufixo numérico em colisão), cria e entra em renomear inline. |
| **Renomear arquivo/pasta** | Validação de 5.11; pipeline de refactor (6.7). Pastas: reescreve links qualificados por caminho. |
| **Mover arquivo** | "Mover para…" escolhe pasta dentro da raiz; mesmo pipeline do rename, com `oldRel→newRel`; pastas não são movidas na v1.0. |
| **Excluir** | Move para a Lixeira do Windows via `IFileOperation`/`SHFileOperationW` com `FOF_ALLOWUNDO` (sem UI do shell, sem exclusão permanente). Fecha abas dos arquivos afetados (após flush; conflito pendente cancela a exclusão), remove do índice/sessão/expansões; links que apontavam para eles viram não resolvidos. Falha → banner "Não foi possível mover para a Lixeira: <motivo>". |
| **Revelar no Explorer** | `explorer.exe /select,<caminho>` para arquivo; abre a pasta para diretório. |
| **Abrir no app padrão** | `ShellExecuteEx` com verbo padrão do Windows (usado em banners de arquivo grande/codificação/imagem). |
| **Confinamento** | Toda operação valida que o caminho resolvido (incluindo reparse points) permanece dentro da raiz ativa; qualquer tentativa de escapar retorna `OUTSIDE_ROOT`. |

---

## 8. CLI e ciclo de vida

### 8.1 Sintaxe

```
tomo [opções] [caminhos…]
```

| Opção | v1.0 | Descrição |
| --- | --- | --- |
| `-h`, `--help` | Sim | Imprime ajuda no console e encerra (código 0). Nunca abre janela. |
| `-v`, `--version` | Sim | Imprime `tomo <semver> (<commit>, <data>) <SO>/<arch>` e encerra (0). Nunca abre janela. |
| `--` | Sim | Fim das opções; os argumentos seguintes são sempre caminhos (permite arquivos começando com `-`). |
| `-n`, `--new-window` | Reservado (v1.1) | Abre nova janela. Na v1.0 é erro de uso. |
| `-w`, `--wait` | Reservado (v1.1) | Aguarda o fechamento da aba para retornar. Na v1.0 é erro de uso. |

- **Caminhos:** zero ou mais arquivos e/ou pastas. `.` é a pasta atual. Caminhos relativos são resolvidos contra o diretório de trabalho do chamador (no encaminhamento, o `cwd` enviado pela segunda instância). `~` no início é expandido para o perfil do usuário. Aspas e espaços seguem as regras do shell (o app recebe `argv` já separado). Globs (`*.md`) não são expandidos pelo app (o shell cuida); no PowerShell, usar `(Get-ChildItem *.md).FullName` ou passar a pasta.
- **Sem `-` (stdin)** e sem pipe na v1.0: a entrada é sempre um caminho existente.
- Opção desconhecida ou `-n`/`-w` na v1.0: mensagem "Opção inválida: <arg>" + resumo de uso no stderr (se houver console) e saída 2, sem abrir janela.
- A v1.0 aceita opções apenas **antes** do primeiro caminho; um argumento iniciado por `-` depois de um caminho só é tratado como caminho após `--` (regra simples e previsível).

### 8.2 Exemplos de comportamento

| Comando | Efeito |
| --- | --- |
| `tomo` | Restaura a última sessão; sem sessão → Boas-vindas. |
| `tomo "Reunião — 18 dez.md"` | Abre o arquivo; raiz = pasta pai (modo pasta) ou modo arquivo único se a pai for insegura (4.2). |
| `tomo .` | Abre a pasta atual como raiz (modo pasta). |
| `tomo .\caderno` | Abre/troca para a pasta `caderno`. |
| `tomo a.md b.md` | Mesma raiz: abre as duas abas (primeira ativa). Raízes diferentes: vence o grupo do primeiro argumento; o outro é avisado e ignorado (4.2). |
| `tomo .\caderno .\solto.md` | Vence o grupo da pasta explícita `caderno`; `solto.md`, se estiver fora dela, é ignorado com aviso. |
| `tomo --help` | Ajuda no console; código 0. |
| `tomo --version` | Versão no console; código 0. |
| `tomo -- -começa-com-hifen.md` | Abre o arquivo `-comeca-com-hifen.md` no diretório atual. |

### 8.3 Single-instance e encaminhamento de argumentos

- Usar o `SingleInstance` nativo do **Wails v3**: no Windows, a primeira instância mantém um lock/named pipe por usuário e sessão; uma segunda instância envia `args` + `cwd` ao primário pelo canal do Wails e encerra com código 0 **sem criar janela nem inicializar o WebView**. (Validar em spike: tempo de vida < 300 ms, sem flash de janela.)
- O lock DEVE ser adquirido antes da criação de janela e de recursos pesados; a segunda instância só parseia argumentos e delega.
- **Entrega ao frontend:**
  - Primeira instância com argumentos: os caminhos entram no **bootstrap** (`AppService.Bootstrap()` devolve `pendingOpens`, config, janela e sessão). Nada é enviado por evento antes de o frontend existir.
  - Instância primária já em execução: o callback recebe `{args, cwd}`, normaliza em `OpenRequest` (lista de caminhos absolutos) e enfileira. Se o frontend já estiver pronto, emite `cli:open {opens[], requestId}`; se ainda estiver inicializando, o pedido fica em `pendingOpens` e sai no bootstrap. Vários pedidos são processados em ordem FIFO.
  - O frontend aplica as regras da seção 4.2/4.3 e responde com o resultado (abas abertas/ignoradas) apenas para log.
- **Foco da janela:** ao receber um pedido, o primário restaura (se minimizado), mostra e foca a janela antes de aplicar a navegação. Se o Windows bloquear o foco em primeiro plano, a janela pisca na barra de tarefas (limitação do SO, aceitável).
- Pedidos encaminhados que contenham caminhos inválidos/não suportados não mudam o workspace atual; geram toast (5.14). `--help`/`--version` na segunda instância são tratados localmente e **não** são encaminhados.
- `--wait` (v1.1) não usa o forwarding fire-and-forget do Wails: exigirá um canal IPC próprio (named pipe) em que o primário responde "aba fechada" e um shim de console no Windows (`tomo.com`/console subsystem) para o shell poder aguardar (10.1).

### 8.4 Windows: console, ajuda e versão sem janela

- O `tomo.exe` é um binário de subsistema GUI (`windowsgui`). Para `--help`, `--version` e erros de uso, o processo DEVE tentar `AttachConsole(ATTACH_PARENT_PROCESS)`; se conseguir, reabre `CONOUT$` em stdout/stderr e imprime normalmente. Se não conseguir (ex.: Executar do Windows), não imprime e não abre janela; apenas encerra com o código adequado.
- `--help` e `--version` **nunca** inicializam Wails, WebView, lock de instância ou watcher; são tratados antes de tudo.
- Quando `tomo arquivo.md` é executado de um terminal, o shell retorna assim que o processo primário exibe a janela ou o secundário entrega os argumentos — não há espera pelo fechamento (isso é o `--wait`, v1.1).
- Ajuda (`--help`) em pt-BR com: uso, opções, exemplos (tabela 8.2), comportamento de instância única e uma linha sobre `--wait`/`--new-window` "planejados para versões futuras".

### 8.5 Sequência de inicialização e encerramento

**Inicialização (primária):**

1. Parse dos argumentos (apenas stdlib; sem Wails). `--help`/`--version`/erro de uso → 8.4 e fim.
2. Aquisição do lock de instância única e detecção de primário/secundário. Secundário → encaminha e sai (0 ou 1 se o canal falhar).
3. Primário: carrega `config.json` e `sessions.json` (tolerante a falhas); resolve a janela (dimensões salvas validadas contra os monitores atuais).
4. Cria a aplicação Wails, registra serviços (9.4) e o callback de single-instance; calcula o bootstrap (args + sessão + pedidos pendentes).
5. Cria a janela **oculta** com Mica/tema do sistema; o backend registra o handler do protocolo local e os assets embutidos.
6. Frontend carrega, chama `Bootstrap`, hidrata stores, restaura workspace/abas (lendo documentos) e sinaliza `Ready()`. A janela é exibida e focada ao receber `Ready()` (fallback de 1500 ms se o frontend não sinalizar, para nunca ficar invisível).
7. Após `Ready`: inicia indexação (candidatos → cache → conteúdo), watcher já ativo desde a resolução do workspace, e processa pedidos de `cli:open` que cheguem depois.
8. Erros fatais antes da janela (ex.: não conseguiu criar a janela) são logados; se houver console anexado, impressos; código 1.

**Encerramento:**

1. Usuário fecha a janela (ou menu Sair). O fechamento é interceptado (`OnBeforeClose` do Wails v3): a UI executa o flush de autosave (7.2).
2. Conflito/erro pendente cancela o fechamento e foca o banner; caso contrário, salva sessão (flush), config e cache, para o watcher e encerra com código 0.
3. Segunda instância nunca tem estado para salvar (só encaminha e sai).

### 8.6 Associações de arquivo e integração com o Windows

- O instalador (NSIS, por usuário) registra ProgIDs e capacidades para `.md`, `.markdown`, `.mdown` e `.txt` (papel "Editor", ícone do Tomo, comando `"<caminho>\tomo.exe" "%1"`), via `fileAssociations` do build do Wails v3 + ajustes do instalador. **Não** força o padrão silenciosamente: no Windows 11 o usuário escolhe em Configurações → Aplicativos → Aplicativos padrão; o app oferece "Escolher apps padrão do Windows" em Configurações → Arquivos.
- Também registra "Abrir com Tomo" (contexto do Explorer) se o instalador conseguir de forma limpa; caso contrário fica para v1.1.
- Build portátil (zip) não escreve no Registro; funciona via `tomo arquivo.md` e "Abrir com… → Escolher outro app".
- Desinstalar remove ProgIDs, chaves e atalhos; preserva `%APPDATA%\Tomo`.
- Abrir por associação (duplo clique no Explorer) chega como `tomo.exe "<arquivo>"`, caindo no fluxo normal de instância única.

### 8.7 Empacotamento e distribuição (v1.0)

- **Artefatos:** `tomo-<versão>-windows-amd64-portable.zip` (`tomo.exe`, `LICENÇA`, `AVISOS-DE-TERCEIROS.txt`) e `tomo-<versão>-windows-amd64-setup.exe` (NSIS x64, instalação por usuário em `%LOCALAPPDATA%\Programs\Tomo`).
- Instalador: atalho no Menu Iniciar, opção (marcada por padrão) "Adicionar ao PATH do usuário" para o comando `tomo`, associações de 8.6, desinstalador. Sem serviço, sem tarefas agendadas, sem admin.
- Frontend sempre embutido (`embed.FS`); build de produção via `wails3 build` com flags de versão (`-ldflags "-X main.version=… -X main.commit=… -X main.buildDate=…"`).
- Informações de build visíveis em Configurações → Sobre.
- **Assinatura de código:** fora da v1.0 (o SmartScreen pode exibir aviso no primeiro download); documentar. Atualização automática fora da v1.x (ADR-10).
- WebView2: detectar ausência na inicialização; mensagem com botão para baixar o Evergreen Bootstrapper da Microsoft. Instalador pode incluir verificação prévia.

### 8.8 Códigos de saída e mensagens

| Código | Quando |
| --- | --- |
| `0` | `--help`/`--version`; encaminhamento bem-sucedido a instância existente; encerramento normal da instância primária. |
| `1` | Falha ao encaminhar para a instância existente (canal indisponível) ou erro fatal antes de exibir a janela. Mensagem no stderr se houver console. |
| `2` | Erro de uso (opção desconhecida, `-n`/`-w` na v1.0, opções após caminhos sem `--`). Mensagem + uso no stderr se houver console. |

- Problemas com caminhos (inexistente, não suportado, pasta inválida) **não** geram código de erro: a instância primária permanece aberta (Boas-vindas/banner ou toast) e a secundária já retornou 0. Exceção: falha de encaminhamento (código 1).
- Logs técnicos em `%APPDATA%\Tomo\logs\tomo.log` (rotação 1 MB × 2), em inglês, sem conteúdo de notas; nível info por padrão, debug via variável de ambiente `TOMO_LOG_LEVEL=debug`.

---

## 9. Arquitetura técnica

### 9.1 Visão de componentes

```
┌──────────────────────────── WebView2 (frontend) ─────────────────────────────┐
│ React 18 + TypeScript + Fluent UI v9                                         │
│   shell · abas · árvore · painéis · overlays · leitura · configurações       │
│ CodeMirror 6 (editor da aba ativa; extensões Markdown/wikilink/tag/busca)    │
│ Web Worker "core"                                                            │
│   parser unified/remark/rehype → hast · índice · resolução de links ·        │
│   busca · plano de rename · cache (export/import)                            │
│ Zustand stores + serviços TS (wrappers dos bindings + eventos)               │
└───────────────────────────────┬──────────────────────────────────────────────┘
        bindings Wails (request/response)        eventos (Go → frontend)
┌───────────────────────────────┴──────────────────────────────────────────────┐
│ Processo Go — tomo.exe                                                       │
│ services/  AppService · WorkspaceService · DocumentService · SessionService ·│
│            ConfigService · CacheService                                      │
│ internal/workspace (regras de abertura, caminhos, locks, geração)            │
│ internal/documents (leitura, encoding, hash, save atômico, conflito)         │
│ internal/watcher (fsnotify, coalescência, supressão de eco)                  │
│ internal/config · internal/sessions · internal/indexcache                    │
│ internal/security (handler de assets locais)                                 │
│ internal/platform/windows (console, Lixeira, Shell, registro/associação)     │
└───────────────────────────────┬──────────────────────────────────────────────┘
        os / fsnotify / Win32           %APPDATA%\Tomo (config, sessões, cache)
┌───────────────────────────────┴──────────────────────────────────────────────┐
│ Sistema de arquivos do usuário (raiz ativa do workspace)                     │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Princípios de fronteira:** Go é dono absoluto de caminhos, I/O, watcher, janela e regras de abertura; o frontend nunca recebe acesso genérico ao disco. O worker "core" é dono absoluto de Markdown, índice, busca e planejamento de refactor; a thread principal é dona da UI e do editor. Nenhuma regra de Markdown é duplicada em Go.

### 9.2 Estrutura de repositório sugerida

```
tomo/
├─ main.go                      # entrada: parse CLI, console, single-instance, Wails
├─ go.mod · go.sum
├─ Taskfile.yml
├─ build/                       # config.yml, appicon.png, windows/ (ícone, manifest, NSIS)
├─ internal/
│  ├─ cli/                      # args.go, help.go, usage.go
│  ├─ workspace/                # normalize.go, openrules.go, probe.go, manager.go, session.go
│  ├─ documents/                # read.go, save.go, encoding.go, conflict.go, locks.go
│  ├─ watcher/                  # watcher.go, coalesce.go, echo.go
│  ├─ config/                   # config.go (schema, defaults, validação)
│  ├─ sessions/                 # sessions.go (schema, atomicidade)
│  ├─ indexcache/               # cache.go
│  ├─ security/                 # asset_handler.go, pathguard.go
│  └─ platform/windows/         # console.go, recycle.go, shell.go, associations.go
├─ services/                    # wrappers Wails: app.go, workspace.go, document.go,
│                               # session.go, config.go, cache.go, events.go, types.go
├─ frontend/
│  ├─ index.html · vite.config.ts · tsconfig.json · package.json · package-lock.json
│  └─ src/
│     ├─ main.tsx · App.tsx
│     ├─ app/                   # bootstrap, shell, rotas de tela, command registry, shortcuts
│     ├─ components/            # TitleBar, Tabs, FileTree, Sidebar, SearchPanel, TagsPanel,
│     │                         # Outline, Backlinks, QuickSwitcher, CommandPalette, InfoBars,
│     │                         # Toasts, SettingsDialog, ImageViewer, EmptyStates
│     ├─ editor/                # CodeMirror host, extensões, highlight, wikilink, autocomplete, busca
│     ├─ markdown/              # processor.ts, remark-wikilink.ts, remark-tag.ts, rehype-*.ts,
│     │                         # toJsx.tsx, extract.ts, search-lines.ts (compartilhado com worker)
│     ├─ indexer/               # worker.ts, protocol.ts, index.ts, resolve.ts, quick-switch.ts,
│     │                         # search.ts, rename-plan.ts, cache.ts
│     ├─ stores/                # workspace, tabs, documents, ui, index, settings, toasts
│     ├─ services/              # bindings/ (gerado), events.ts, api.ts, errors.ts
│     ├─ i18n/pt-BR.ts
│     └─ styles/                # tokens.css, base.css, titlebar.css, sidebar.css, editor.css,
│                               # reading.css, overlays.css
├─ testdata/links/              # fixtures de wikilinks compartilhadas (TS + Go)
└─ docs/                        # imagens e notas; SPEC.md e prototipo.html na raiz
```

### 9.3 Processos, threads e ownership

| Componente | Executa em | Ownership / regra |
| --- | --- | --- |
| UI React, CM6, overlays | Thread principal do WebView | Nunca faz I/O direto nem parse de documento inteiro. |
| Worker "core" | Web Worker dedicado | Único dono de `IndexEntry[]`, índices derivados, parser unified, busca e plano de refactor. Chamadas serializadas; `generation` descarta trabalho obsoleto. |
| Render da leitura | Worker → thread principal | O worker produz `hast` (JSON) via `render`; a thread principal só converte hast → React (`hast-util-to-jsx-runtime`). Editor e leitura nunca parseiam Markdown no thread principal em produção. |
| Serviços Go | Goroutines do dispatcher do Wails | Validação de entrada e confinamento à raiz em todo método. |
| `workspace.Manager` | Mutex de workspace | Serializa troca de raiz, rename/move/trash e abertura; leituras podem rodar em paralelo. |
| `documents.Manager` | Mutex por caminho (keyed) | Single-flight de salvamento por documento; escritas (autosave, refactor, force save) serializadas por caminho. |
| Watcher | Goroutine por geração | Coalescência e supressão de eco; emissão via fila de eventos do Wails (thread-safe). |
| Eventos → frontend | Fila FIFO | Eventos de geração antiga são descartados no frontend. |

- O worker é criado uma vez e reiniciado (ou resetado por `generation`) a cada troca de workspace.
- Nenhum código de UI depende de ordem de chegada entre respostas de bindings e eventos: todo resultado carrega `generation`/`rootKey` (ou token equivalente) e é descartado se obsoleto.

### 9.4 Serviços Go e contratos

Convenções: caminhos relativos usam `/`; `rootKey` é a chave canônica em minúsculas/NFC (também usada no cache). Métodos retornam `Result<T> = {ok:true, value:T} | {ok:false, error:{code, message, path?}}`; `code` ∈ `NOT_FOUND · OUTSIDE_ROOT · CONFLICT · REMOVED · READ_ONLY · ENCODING · BINARY · INVALID_NAME · INVALID_ARGS · TOO_LARGE · PERMISSION · IO · CANCELLED · PARTIAL`. Erros inesperados são logados com stack e viram `IO` com mensagem genérica. Bindings TypeScript são gerados pelo Wails (`wails3 generate bindings`); a UI só acessa via `frontend/src/services/api.ts`.

**AppService**

| Método | Retorno | Descrição |
| --- | --- | --- |
| `Bootstrap()` | `{version, config, sessions, pendingOpens: OpenPlan[], paths}` | Chamado uma vez no boot do frontend; inclui pedidos CLI acumulados antes do `Ready`. |
| `Ready()` | `void` | Frontend pronto; o Go exibe/foca a janela. |
| `CompleteClose(token, allow: boolean)` | `void` | Resposta ao evento `app:closeRequested`; `allow=true` libera o fechamento. |
| `OpenAppDataFolder()` / `OpenLogsFolder()` | `Result<void>` | Abre no Explorer. |
| `OpenDefaultAppsSettings()` | `Result<void>` | Abre `ms-settings:defaultapps`. |
| `OpenExternal(url)` | `Result<void>` | Allowlist `http/https/mailto`; usado por links e ajuda. |
| `GetBuildInfo()` | `{version, commit, buildDate, webview2, license}` | Para "Sobre". |

**WorkspaceService**

| Método | Retorno | Descrição |
| --- | --- | --- |
| `PlanOpen(paths: string[], cwd: string)` | `OpenPlan` | Normaliza e agrupa caminhos (4.2): `{groups:[{mode, rootAbs, rootKey, files[], fromDir}], winner, ignored, warnings}`. Não altera estado. |
| `OpenWorkspace(rootAbs, mode)` | `Result<WorkspaceInfo>` | Para watcher anterior, valida raiz, inicia watcher, incrementa `generation`, registra raiz ativa para o handler de assets. Retorna `{rootKey, rootAbs, name, mode, generation}`. |
| `CloseWorkspace()` | `Result<void>` | Para watcher, limpa raiz ativa, incrementa geração. |
| `ListDirectory(relDir)` | `Result<{entries: TreeEntry[], truncated}>` | Leitura preguiçosa da árvore; `TreeEntry = {name, relPath, kind:'dir'|'note'|'txt'|'image', hasChildren?}`; ignora pastas ocultas/`node_modules`; valida confinamento. |
| `GetIndexCandidates(cursor, limit)` | `Result<{items: {relPath, kind, mtimeMs, size}[], nextCursor?}>` | Até `limit` (máx. 500) candidatos dentro dos limites de 6.12, ordem determinística. |
| `ReadForIndex(relPaths[])` | `Result<{relPath, content, size, mtimeMs}[]>` | Lê conteúdo de arquivos de texto (≤ 2 MB, ≤ 20k linhas, UTF-8 válido) em lote; usado pelo worker para indexar/reindexar. Respeita a geração ativa. |
| `CreateNote(dirRel, name?)` | `Result<{relPath}>` | Cria nota exclusiva (`O_EXCL`) com desambiguação; 0 bytes; registra no watcher (eco suprimido). |
| `CreateFolder(dirRel, name?)` | `Result<{relPath}>` | Cria pasta com desambiguação. |
| `RenameEntry(fromRel, toRel)` | `Result<{fromRel, toRel, kind}>` | Rename puro no disco (arquivo/pasta), com validação de nome e confinamento. O refactor é orquestrado pelo frontend (6.7). |
| `MoveFile(fromRel, destDirRel)` | `Result<{newRel}>` | Move arquivo para outra pasta da raiz (rename puro). |
| `TrashEntries(relPaths[])` | `Result<{trashed: string[], failed: {relPath, message}[]}>` | Move para a Lixeira do Windows; retorna por item. |
| `RevealInExplorer(relPath)` | `Result<void>` | Abre o Explorer com seleção. |
| `OpenWithDefault(relPath)` | `Result<void>` | `ShellExecuteEx` no app padrão. |
| `PickFiles()` / `PickFolder()` | `Result<string[]>` / `Result<string\|null>` | Diálogos nativos (janela pai = janela principal); retornam caminhos absolutos (o frontend aplica `PlanOpen` com esses caminhos absolutos, sem `cwd`). |
| `ReadDocument(relPath)` | `Result<DocSnapshot>` | Para abrir aba e para reação a watcher: lê do disco (7.1); aplica limites rígidos (`TOO_LARGE`/`BINARY`). |
| `SaveDocument(relPath, content, baseHash)` | `Result<SaveOutcome>` | Autosave/Ctrl+S com detecção de conflito (7.2/7.3). `SaveOutcome = {status:'saved', hash, mtimeMs, size} | {status:'conflict', diskHash, diskMtimeMs} | {status:'removed'} | …erro`. |
| `ForceSaveDocument(relPath, content, diskHash)` | `Result<SaveOutcome>` | "Manter minhas alterações": faz backup do disco, grava o buffer; se o disco mudou de novo desde `diskHash` → `conflict`. |
| `WriteRefactoredDocument(relPath, content, expectedHash)` | `Result<SaveOutcome>` | Escrita do refactor para arquivo fechado: só grava se o hash atual for `expectedHash`; senão `conflict` (ignorado). Registra eco. |

**SessionService / ConfigService / CacheService**

| Método | Retorno | Descrição |
| --- | --- | --- |
| `SessionService.SaveSessions(state)` / `LoadSessions()` | `Result<void>` / `Result<Sessions>` | Frontend faz debounce (500 ms) e envia o documento completo; Go valida esquema e grava atomicamente. |
| `ConfigService.UpdateConfig(patch)` / `GetConfig()` | `Result<Config>` | Go valida tipos/faixas (5.12) e grava atomicamente; devolve a config completa aplicada. |
| `CacheService.LoadIndexCache(rootKey)` | `Result<{exists, json?}>` | Lê o JSON opaco (limite 64 MB; acima → `TOO_LARGE`). |
| `CacheService.SaveIndexCache(rootKey, json)` | `Result<void>` | Grava atomicamente; `rootKey` precisa ser a raiz ativa. |
| `CacheService.DeleteIndexCache(rootKey)` | `Result<void>` | Remove cache (usado em troca de schema). |

- Métodos de documento não dependem implicitamente da raiz ativa: para evitar corrida em troca de workspace, todos incluem `rootKey` explícito como primeiro parâmetro, e o Go rejeita a chamada se não for a raiz ativa. (As tabelas acima omitem o parâmetro por brevidade; a assinatura real inclui `rootKey`.)
- `SaveOutcome` nunca lança para conflitos/remoções esperados: são resultados tipados. Exceções só para bugs.

### 9.5 Eventos Go → frontend

| Evento | Payload | Quando |
| --- | --- | --- |
| `fs:changed` | `{generation, added: string[], modified: string[], removed: string[]}` | Após coalescência de 200 ms do watcher; caminhos relativos, já filtrados por ignores e supressão de eco. |
| `cli:open` | `{requestId, plan: OpenPlan}` | Pedido encaminhado por outra instância após o frontend estar pronto (`Ready`). Pedidos anteriores vão em `Bootstrap().pendingOpens`. |
| `app:closeRequested` | `{token}` | Usuário tentou fechar a janela; o frontend faz flush do autosave e responde `CompleteClose(token, allow)`; sem resposta em 10 s o Go cancela o fechamento e mostra aviso. |
| `app:themeChanged` | `{theme: 'light'\|'dark'}` | Tema do Windows mudou (para quem preferir reagir via evento em vez de `prefers-color-scheme`). |
| `app:windowState` | `{maximized: boolean, focused: boolean}` | Para ícone de maximizar/restaurar e estados visuais. |

- Emissores no Go usam a API de eventos do Wails v3; no frontend, um único `events.ts` registra listeners e distribui para as stores (nunca listeners espalhados por componentes).
- Eventos são sempre idempotentes e trazem `generation`/`token`; o frontend ignora os obsoletos.

---

### 9.6 Estado do frontend

- **Zustand**, uma store por domínio, sem persistência automática (persistência é explícita via serviços):
  - `workspaceStore`: `{phase: 'booting'|'welcome'|'workspace', mode, rootKey?, rootAbs?, name?, generation, viewModeDefault}`.
  - `tabsStore`: `tabs: TabMeta[]`, `activeTabId`, `closedStack` (até 10). `TabMeta = {id, kind:'note'|'txt'|'image', relPath?|absPath?, title, viewMode, dirty, saveState, banner?, readOnly?}`.
  - `documentsStore` (metadados reativos): por aba, `dirty`, `saveState`, `conflict?`, `version` (incrementa a cada mudança de buffer, para preview/word count).
  - `uiStore`: `sidebar{visible,width,panel}`, `rightPanel{visible,width,panel}`, `overlay: null|'quick'|'palette'`, `settingsOpen`, `settingsSection`, `zoom`.
  - `indexStore`: `{total, indexed, status:'idle'|'indexing'|'ready'|'partial', tags, backlinks, outline}`; resultados de consultas do worker para a aba ativa.
  - `settingsStore`: espelho da `Config` aplicada (tema, fontes, autosave…).
  - `toastsStore`: fila de até 3 toasts; `infoBars` derivados de documentos/abas (conflito, removido, somente leitura, grande).
- **Buffers e EditorState ficam fora do Zustand** (`frontend/src/documents/registry.ts`): `Map<tabId, {text, baseHash, baseMtimeMs, baseSize, eol, hasBOM, validUtf8, readOnly, reason, editorState?, previewVersion}>`. Componentes reativos assinam via `useSyncExternalStore` seletores estreitos; texto completo nunca é copiado para o estado global a cada tecla. O `EditorState` do CM6 é preservado por aba enquanto ela estiver aberta.
- **Regras:** componentes não chamam bindings diretamente (sempre `services/api.ts`); nenhum listener de evento fora de `services/events.ts`; toda resposta/evento é carimbado com `generation` e descartado se obsoleto.
- **Fluxo de dados típico (digitar):** CM6 atualiza `registry` → marca dirty no `tabsStore`/`documentsStore` → agenda autosave → render do preview (worker `render`) para a aba em dividido/leitura → autosave chama `api.saveDocument` → resultado atualiza `saveState` e o `tabsStore`.

### 9.7 Protocolo do worker "core"

- Comunicação por `postMessage` com `{kind:'req', id, generation, type, payload}` → `{kind:'res', id, ok, value|error}` e mensagens espontâneas `{kind:'evt', generation, type, payload}`. O worker nunca acessa Wails, DOM ou disco; o coordenador (`frontend/src/indexer/coordinator.ts`, na thread principal) faz a ponte com `api.ts`.
- **Tipos de requisição:** `init {generation}`, `importCache {json}`, `ingestCandidates {items}` (→ `needsContent[]`), `ingestContents {items}`, `removeFiles {relPaths[]}`, `exportCache`, `render {relPath, text}` (→ `{hast, frontmatter, meta}` com wikilinks anotados com status/candidatos), `queryQuickSwitcher {query}`, `queryBacklinks {relPath}`, `queryOutline {relPath}`, `queryTags`, `search {query, options}`, `cancelSearch`, `planRename {fromRel, toRel}`, `applyRenameToIndex {fromRel, toRel}`.
- **Eventos do worker:** `status {indexed, total, phase}`, `backlinksChanged`, `tagsChanged`, `outlineChanged`, `searchChunk {requestId, groups, done}`, `cacheDirty`.
- **Sequência de abertura (coordenador):**
  1. `init`; carrega cache via `CacheService.LoadIndexCache` (ignora se schema inválido) e envia `importCache`; recebe `needsContent` (inclui arquivos novos e entradas inválidas).
  2. Busca candidatos paginados (`GetIndexCandidates`) até o fim; envia `ingestCandidates`; o worker devolve os `needsContent` adicionais.
  3. Lê conteúdo em lotes (`ReadForIndex`, até 32 caminhos ou 1 MB) e envia `ingestContents`, repetindo até esvaziar; o worker emite `status` e atualizações de consultas.
  4. `cacheDirty` → debounce de 2 s → `exportCache` → `CacheService.SaveIndexCache` (se `size ≤ 64 MB`).
- **Eventos `fs:changed`:** o coordenador descarta geração antiga; para `added`/`modified` elegíveis chama `ReadForIndex` e envia `ingestContents` (itens fora dos limites entram como `skipped`), para `removed` envia `removeFiles`. O worker re-resolve e emite as atualizações.
- **Render:** pedidos têm `requestId` por aba; respostas de versões antigas do texto são descartadas (mantém-se apenas a última). No máximo 1 render em voo por aba; renders de abas em segundo plano são cancelados/omitidos.
- **Rename:** o coordenador pede `planRename` ao worker (que devolve os novos conteúdos por arquivo), aplica conforme 6.7 (abertos via transação; fechados via `WriteRefactoredDocument`) e então envia `applyRenameToIndex`.
- **Falha do worker:** `worker.onerror`/`messageerror` → log, toast "O índice foi reiniciado.", recriação do worker e reindexação a partir do cache; buffers e abas não são afetados.

### 9.8 Protocolo de assets locais

- O frontend nunca usa `file://` nem caminhos absolutos em `img.src`. Imagens locais são servidas por um **esquema customizado** `tomo-local://` registrado no Wails v3 (ou rota equivalente no asset handler, conforme o suporte da v3.2; o formato fica encapsulado em `frontend/src/services/assets.ts`). Exemplo: `tomo-local://asset/<rootKey>/<relPathCodificadoPorSegmento>?rev=<hash-curto-ou-mtime>`.
- **Handler Go (`internal/security/asset_handler`):**
  - aceita apenas `GET`/`HEAD` e apenas o host `asset`;
  - usa a **raiz ativa registrada pelo `workspace.Manager`** (nunca uma raiz vinda da URL); se `rootKey` não for a raiz ativa → 404;
  - extensões permitidas: `.png .jpg .jpeg .gif .webp .svg`; qualquer outra → 404;
  - decodifica segmento a segmento, rejeita `..`, `.`, segmentos vazios, `\`, `:`, nomes reservados, ADS, UNC, dispositivos e caracteres de controle; rejeita segmentos em diretórios ignorados (6.12);
  - resolve o caminho real (`EvalSymlinks`/`GetFinalPathNameByHandle`) e confirma que está dentro do caminho real da raiz; se não → 404;
  - tamanho máximo 32 MB (acima → 413); `Content-Type` fixado pela extensão (`image/png`, `image/jpeg`, `image/gif`, `image/webp`, `image/svg+xml`), `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-cache`, `Content-Security-Policy: default-src 'none'`, `ETag` fraco por mtime+tamanho; `rev` na URL é só cache-buster (a validação é sempre no disco);
  - nunca lista diretórios, nunca serve `.md`, `.txt`, logs ou configs; erros são 404 genéricos (sem vazar caminhos).
- **No render:** `img src` relativo é resolvido contra a pasta da nota e codificado (`encodeURIComponent` por segmento); resultado fora da raiz ou em pasta ignorada → placeholder de imagem quebrada. `rev` vem de um hash curto do conteúdo quando disponível (worker/index) ou do `mtimeMs` da imagem, para invalidar cache ao trocar o arquivo.
- O handler é registrado antes do carregamento do frontend; a raiz ativa é definida em `OpenWorkspace`.

### 9.9 `config.json`

```jsonc
{
  "version": 1,
  "interface": { "language": "pt-BR" },
  "appearance": {
    "theme": "system",             // "light" | "dark" | "system"
    "readingWidth": 720,           // 720 | 900 | "full"
    "readingFontSize": 16,         // 14..22
    "editorFontSize": 14,          // 12..20
    "uiZoom": 100                  // 80..200
  },
  "editor": {
    "autosave": true,
    "autosaveDelayMs": 800,        // 300..5000
    "tabSize": 2,                  // 2 | 4 | "tab"
    "lineWrap": true,
    "lineNumbers": false,
    "vimMode": false,
    "spellcheck": false
  },
  "files": {
    "unresolvedLinkAction": "sameFolder", // "sameFolder" | "root" | "ask"
    "restoreSession": true,
    "confirmDelete": true
  },
  "recent": {
    "folders": [{ "path": "C:\\Users\\Davi\\caderno", "openedAt": 1798233600000 }],
    "files":   [{ "path": "C:\\Users\\Davi\\caderno\\Roteiro do app.md", "openedAt": 1798233600000 }]
  },
  "ui": { "lastSettingsSection": "appearance" }
}
```

- Escrita atômica; carga tolerante: campos ausentes/inválidos usam o padrão (com log); JSON ilegível é renomeado para `config.corrupto-<timestamp>.json` e os padrões são usados. Versão futura > suportada → usa padrões em memória e não sobrescreve até o usuário agir (não ocorre na v1.0).
- `recent.folders` e `recent.files`: máximo 10 cada, ordenados por `openedAt` decrescente, sem duplicatas (case-insensitive no Windows); itens inexistentes são removidos ao abrir a lista de recentes. `UpdateConfig` valida faixas e tipos; nunca grava caminhos de notas em lugar nenhum além de `recent`/`sessions`.
- `uiZoom` aplica zoom do WebView e é sincronizado com `Ctrl+=`/`Ctrl+-`/`Ctrl+0`.

### 9.10 `sessions.json`

- Esquema e exemplo em 4.7. Regras adicionais: chaves de pasta em `rootKey` (minúsculas, NFC, `/`), com `displayPath` guardando o caminho original; máximo de 50 sessões de pasta (LRU por `lastOpenedAt`); abas por sessão limitadas a 200 (excedente descartado com log); posições de cursor/rolagem saneadas contra o tamanho do arquivo ao restaurar; histórico de navegação com até 50 entradas.
- Escrita atômica, debounce de 500 ms no frontend, flush no fechamento e antes de trocar de workspace.

### 9.11 Cache de índice

- Caminho: `%APPDATA%\Tomo\index\<sha1(rootKey)>.json`; conteúdo `{schemaVersion, rootKey, savedAt, entries: IndexEntry[]}` (entradas conforme 6.10, somente arquivos ≤ 256 KB). Tamanho máximo aceito 64 MB; acima disso o cache daquela raiz é descartado (não gravado) e loga aviso.
- Escrita atômica; erros de escrita/leitura nunca propagam para a UI (apenas log; silencioso). Invalidação em 6.11.

### 9.12 Erros, logs e recuperação

- **Logs:** `log/slog` com handler de arquivo rotativo (`logs/tomo.log`, 1 MB × 2); formato texto `ts nível componente op mensagem chave=valor`; nunca conteúdo de notas ou texto digitado; `TOMO_LOG_LEVEL=debug` para diagnóstico. Logs de UI (erros de worker, rejeições de binding) chegam ao Go via `AppService`/`console` e são gravados no mesmo arquivo.
- **Fronteiras de erro:** (a) Go — `recover` por método de serviço vira `Result` com código `IO` + log; (b) worker — recriado automaticamente (9.7); (c) React — Error Boundary por região (shell, painel, overlay) com cartão "Algo deu errado nesta área" + "Recarregar interface" (nunca perde buffers: antes de recarregar, faz flush do autosave; se falhar, oferece copiar conteúdo); (d) WebView — tela de erro fatal apenas se o bundle não carregar (log + botão Fechar).
- **Mensagens de UI:** `services/errors.ts` mapeia códigos para textos pt-BR; detalhes técnicos só no log. Nenhum `alert`/`confirm` nativo do WebView.
- **Recuperação:** config/sessões/cache corrompidos são isolados sem bloquear a abertura; temporários órfãos removidos; arquivos com lock de outro processo mostram erro de escrita acionável.

### 9.13 Requisitos não funcionais e orçamentos de desempenho

Máquina de referência: Windows 11 x64, SSD, 16 GB RAM, 4 núcleos, WebView2 atual. Metas p95 salvo indicação; medidas com script de benchmark (pasta gerada com 1.000 / 5.000 / 10.000 notas típicas de ~2 KB).

| ID | Requisito | Meta |
| --- | --- | --- |
| RNF-01 | Janela visível com primeiro paint | ≤ 1,2 s (cold start com sessão típica) |
| RNF-02 | Interativo (UI responde a comandos) | ≤ 1,5 s |
| RNF-03 | Índice após interativo | 1.000 notas ≤ 1,5 s · 5.000 ≤ 5 s · 10.000 ≤ 10 s, sem bloquear UI (aquecido com cache: ≤ 40% disso) |
| RNF-04 | Latência de digitação | ≤ 16 ms por tecla em nota de 20.000 linhas (CM6 + extensões) |
| RNF-05 | Abrir nota típica até editor pintado | ≤ 500 ms (2 MB ≤ 1,2 s) |
| RNF-06 | Render da leitura (nota típica) | ≤ 150 ms por atualização no dividido (debounce 120 ms) |
| RNF-07 | Quick switcher | ≤ 50 ms por tecla com 10.000 arquivos |
| RNF-08 | Busca na pasta | 1ª página ≤ 300 ms com 5.000 arquivos (~50 MB de texto legível) |
| RNF-09 | Outline/backlinks/tags | ≤ 50 ms para atualizar o painel após mudança |
| RNF-10 | Autosave | Escrita concluída ≤ 1,2 s após parar de digitar (debounce 800 ms + I/O) |
| RNF-11 | Troca de workspace | Nova UI interativa ≤ 300 ms; indexação assíncrona |
| RNF-12 | Memória | ≤ 350 MB com 1.000 notas · ≤ 600 MB com 10.000 notas (working set privado, incluindo WebView2) |
| RNF-13 | Tamanho do portable | `tomo.exe` ≤ 25 MB |
| RNF-14 | Bundle inicial | ≤ 1,5 MB gzip (Fluent UI tree-shaken, CM6, unified, highlight subset; overlays/configurações em chunks lazy) |
| RNF-15 | Rede | Zero requisições automáticas (AC-24) |
| RNF-16 | Confiabilidade | Nenhuma perda/corrupção de dados em testes de falha de escrita; escrita atômica comprovada por testes |

- Virtualização obrigatória para árvore, resultados de busca e quick switcher acima de ~200 itens; `content-visibility`/paginação podem ser usados no painel de busca.
- Code splitting obrigatório: editor (CM6 + linguagens), overlays, diálogo de configurações, visualizador de imagem.
- Medição contínua: `npm run bench:index` (worker isolado com fixtures) e script Go de benchmark de indexação/I/O; resultados anexados a cada release.

---

### 9.14 Segurança (regras de implementação)

- **Path guard único** (`internal/security/pathguard.go`) usado por todo método que recebe caminho relativo: normaliza (NFC, `/`, sem `.`/`..`), junta com a raiz ativa, resolve o caminho real e confirma que permanece dentro do caminho real da raiz; rejeita ADS (`:`), nomes reservados, dispositivos, UNC e diretórios ignorados quando a operação é de leitura de índice/árvore. Nenhum outro pacote monta caminhos manualmente a partir de entrada do frontend. Testes de fuzz obrigatórios.
- **Raiz ativa:** `workspace.Manager` é a única fonte; `rootKey` recebido em chamadas é validado contra a raiz ativa. Trocar de raiz invalida gerações antigas (eventos e respostas atrasadas descartadas).
- **Bindings:** somente os métodos de 9.4 são expostos; nenhum método aceita comando, URL de arquivo ou caminho absoluto para leitura/escrita (exceções: `PlanOpen`, `OpenWorkspace`, `Pick*` e abertura de pastas/arquivos pelo usuário, sempre validados).
- **Sem shell:** nenhuma operação usa `cmd /c` ou `powershell`; `ShellExecuteEx`, `IFileOperation` e APIs Win32 são chamadas direto via `golang.org/x/sys/windows`/COM. `RevealInExplorer` usa `exec.Command("explorer.exe", "/select,", caminho)` com argumentos separados (sem interpolação).
- **WebView2 (produção):** DevTools desabilitado; navegação fora da origem bloqueada; permissões de mídia/geolocalização negadas; downloads não iniciados pelo app são bloqueados (links externos vão para o navegador do sistema via `Browser.OpenURL`); CSP da 6.9; `window.open` desabilitado (interceptado); Zoom só pelos controles do app.
- **Renderer:** conforme 6.9 — HTML bruto literal, hast→React, sanitize, allowlist de URLs, protocolo local restrito. Testes de regressão de XSS fazem parte do CI (AC-15/AC-16).
- **Dependências:** lockfiles commitados; Renovate/Dependabot manual; `govulncheck ./...` e `npm audit --omit=dev` no CI (falham em vulnerabilidades altas/críticas); licenças verificadas antes de adicionar pacote novo.
- **Segredos:** nenhum segredo na v1.0. Se no futuro houver assinatura/updater, chaves ficam fora do repositório.

### 9.15 Estratégia de testes

**Spikes obrigatórios (antes de escrever funcionalidades; timebox de 2–3 dias cada):**

- **Spike 0 — Wails v3.2 no Windows 11 real:** (1) single-instance encaminhando args + `cwd` sem janela/flash e saindo rápido, com caminhos com espaços/Unicode; (2) intercepção de fechamento com flush assíncrono simulado (permitir/cancelar) por botão, Alt+F4 e barra de tarefas; (3) barra de título customizada com Mica claro/escuro, arrasto, duplo clique, bordas de redimensionamento, cantos arredondados e Snap Layouts (fallback: barra nativa); (4) esquema `tomo-local://` servindo PNG/SVG sob a CSP; (5) arrastar-e-soltar de caminhos; (6) `AttachConsole` para `--help`/`--version` a partir de cmd, PowerShell e Windows Terminal (e ausência de janela a partir do Executar); (7) CodeMirror 6 + Web Worker + IME pt-BR dentro do WebView2. Falha crítica tem plano B registrado (lock próprio via named pipe; asset handler por rota do Wails; barra nativa).
- **Spike 1 — Editor:** extensão Lezer/micromark para wikilink/tag, decorações que reagem ao índice, autocomplete assíncrono, `Ctrl+clique` e IME com composição em pt-BR. Serve de base para o editor da v1.0 e para o Live Preview da v1.1.

**Automatizados:**

| Camada | Ferramenta | Cobertura mínima |
| --- | --- | --- |
| Go unitário | `go test` com `t.TempDir()` | `cli` (parsing, opções após caminhos, `--`), `workspace` (normalização, nomes reservados, `PlanOpen` com grupos, sondagem do pai seguro, regras de arquivo único), `documents` (round-trip UTF-8/BOM/EOL/misto, limite flexível/rígido, máquina de conflito, escrita atômica com injeção de falha, órfãos), `watcher` (coalescência, supressão de eco), `indexcache`, `config`, `sessions`, `security` (path guard). |
| Go integração (tag `integration`, Windows) | `go test -tags integration` | Lixeira (arquivo/pasta, com restauração conferida), `RevealInExplorer` (smoke), ACL somente leitura, bloqueio de arquivo por outro processo. |
| TS unitário | Vitest | `markdown` (snapshots de hast; GFM; frontmatter; gramática wikilink: `\|` em tabela, escape, `![[` literal, código; tags; HTML bruto literal; URLs perigosas removidas), `indexer` (tabela de resolução com caixa/NFC/ambiguidade/mesma pasta/âncoras/caminho fora; plano de rename por estilo, colisões, âncoras, rótulos, pasta; busca com operadores; `searchLines` alinhadas às linhas; quick switcher), `rename-plan`, cache. Fixtures compartilhadas em `testdata/links/`. |
| TS componentes | Vitest + Testing Library | Abas (dirty, MRU, fechar/reabrir), árvore (teclado, renomear, menu), overlays (foco preso, navegação, retorno de foco), configurações (validação), banners/toasts. |
| E2E de UI | Playwright (Chromium) contra `frontend` com `api.ts` em modo simulado (FS em memória) | Fluxos: abrir pasta, editar + autosave, conflito (evento simulado), wikilink criar/abrir, renomear com refactor, quick switcher, paleta, busca, configurações, troca de tema. |
| Fuzz / propriedades | `go test -fuzz` (PathGuard, normalização) + fast-check (resolução: todo link `resolved` aponta para arquivo existente; rename preserva âncora/rótulo; `searchLines(render(x))` tem o mesmo número de linhas que `x`) | Invariantes do índice e do refactor. |
| Externo/real | Manual (Apêndice B) | WebView2 real, IME, single-instance, Lixeira, associações, desempenho percebido. WinAppDriver fica para depois (opcional). |

- Cobertura de linhas alvo ≥ 80% em `internal/workspace`, `internal/documents`, `frontend/src/markdown` e `frontend/src/indexer` (medida no CI; não bloqueia UI). Bugs corrigidos viram teste de regressão.
- Toda lógica de UI passa por `services/api.ts` para permitir o modo simulado no E2E.

### 9.16 Build, lint e CI

- **Toolchain fixado:** Go 1.27.x, Wails CLI v3.2.x (instalada via `go install …@v3.2.0`), Node 24 LTS (`.nvmrc` + `engines`), npm com lockfile v3. Versões de pacotes npm fixadas (sem `^` em dependências críticas: CodeMirror, unified/remark/rehype, Fluent UI, React).
- **Scripts npm:** `dev`, `build` (`tsc --noEmit && vite build`), `typecheck`, `lint` (ESLint flat + Prettier check), `test` (Vitest run), `test:e2e`, `bench:index`.
- **Go:** `go vet ./...`, `golangci-lint run` (config no repo; errcheck, govet, staticcheck, revive mínimo), `go test ./...`.
- **Pipeline (GitHub Actions, `windows-latest`):** checkout → setup-go 1.27 → setup-node 24 → cache npm/Go → instalar Wails CLI fixada → `go test ./...` → `npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → `npm run build` → `wails3 generate bindings` (verificar diff vazio) → `wails3 build` → `govulncheck ./...` → `npm audit --omit=dev --audit-level=high` → upload do portable como artefato. Assinatura e instalador NSIS completo ficam no pipeline de release (manual/disparado por tag).
- **Versionamento:** SemVer (`vMAJOR.MINOR.PATCH`), changelog por release; `main` sempre verde; releases com tag `v*` geram portable zip + instalador + SHA-256 dos artefatos.
- **Checklist de release:** Apêndice B (itens marcados com ★) + benchmarks das RNFs anexados + conferir avisos de terceiros.

---

## 10. Roadmap detalhado pós-v1.0

### 10.1 v1.1 — Edição viva e fluxo avançado

**Live Preview (CodeMirror 6)**
- Nova preferência `editor.mode`: `source` (v1.0) | `livePreview` (beta, opt-in no início da v1.1; passa a padrão após estabilização). Alternável pela paleta e pela barra de status.
- Etapa A: fora da linha ativa (ou da seleção), esconder marcadores (`**`, `*`, `` ` ``, `#`, `[[]]`) e aplicar estilo de heading/ênfase/código/wikilink; a linha ativa mostra a fonte crua. `Esc` em uma linha renderizada revela a fonte sem sair do modo.
- Etapa B: widgets inline para caixas de tarefa (clicáveis, geram transação no documento), imagens locais (redimensionadas à coluna) e réguas horizontais.
- Fora do Live Preview (permanecem em fonte no editor, renderizados na leitura): tabelas, callouts, blocos de código, matemática, Mermaid e embeds. Não interceptar composição IME; linha em composição fica sempre em fonte.
- Critério de saída do beta: nenhum bug conhecido de cursor/IME em pt-BR; testes de decoração com seleção múltipla e undo.

**Conteúdo Markdown**
- Embeds `![[Nota]]`, `![[Nota#Título]]`, `![[Nota#^id]]`, `![[imagem.png]]` e `![[imagem.png|300]]` (largura em px): renderizados somente leitura na leitura (e como bloco no preview), com rótulo do arquivo de origem; profundidade máxima 3; ciclo detectado vira placeholder "Embed circular"; embeds contam como link/backlink.
- IDs de bloco `^id` (letras, dígitos, hífen; no fim do bloco, precedido de espaço) e links `[[Nota#^id]]`/`[[#^id]]`; autocomplete de headings após `#` e de blocos após `#^`.
- Callouts `> [!note]`, `[!info]`, `[!tip]`, `[!warning]`, `[!danger]`, `[!quote]` (título opcional após `]`, ícone e cor por tipo); matemática com KaTeX (`remark-math` + `rehype-katex`, CSS de fontes embutido); `==destaque==`; Mermaid em bloco de código com carregamento dinâmico sob clique e `securityLevel: 'strict'`.
- Scroll sync no modo dividido (mapeamento por `data-source-line` com histerese) e âncoras de heading no editor.

**CLI, janelas e plataforma**
- `--wait`: canal IPC próprio (named pipe) com resposta "aba fechada"; shim de console no Windows (`tomo.com` ou `tomo.cmd`, decidido em spike) para o shell aguardar; funciona com `git commit`, `$EDITOR` e similares; `--wait` com arquivo já aberto aguarda o fechamento da aba.
- `--new-window`, múltiplas janelas: uma janela pode ter um workspace de pasta; pedidos encaminhados vão para a janela cuja raiz casa, senão para a janela em foco, senão criam nova; sessão de janela persiste por workspace.
- `arquivo.md:linha` (e `:linha:coluna`) abre na linha.
- Suporte experimental a macOS (WKWebView): build, atalhos com `Cmd`, protocolo de assets, single-instance; sem promessa de paridade visual.

**Arquivos, edição e navegação**
- Seletor de codificação (UTF-8, UTF-8 BOM, UTF-16 LE/BE, Windows-1252, ISO-8859-1) com reabertura e regravação preservando o encoding escolhido; detecção automática apenas de BOM UTF-16.
- "Salvar como…" (diálogo nativo; arquivo fora da raiz → abre a nova raiz ou mantém avulso, conforme regras de 4.2/4.3).
- Renomear/mover com "Desfazer" no toast (reverte FS + reescritas em bloco enquanto os arquivos não mudaram desde a operação).
- Arrastar-e-soltar na árvore para mover arquivos/pastas com refactor completo; "Mover para…" para pastas.
- Aliases de frontmatter participam da resolução de wikilinks, backlinks e quick switcher; menções não vinculadas (texto que cita o nome sem link) na aba Backlinks.
- Atalhos remapeáveis (editor de keybindings na seção Atalhos; persistido em `config.json`, conflitos destacados); `editor.mode`; preferência de imagens remotas (bloqueadas por padrão).
- Desempenho: opcionalmente SQLite FTS5 se a busca linear não cumprir RNF-08 com 10.000 notas; cache de índice comprimido se necessário.

### 10.2 v1.2 — Alcance

- **Grafo global e local:** simulação de forças (pré-processada no worker), nós por nota coloridos por tag/pasta, arestas dirigidas, destaque de vizinhos, clique abre a nota, filtros por tag/pasta, busca no grafo, links não resolvidos como nós tracejados (clique cria). Grafo local (vizinhança de profundidade N) no painel direito. Renderização em canvas/WebGL se > 2.000 nós.
- **Busca avançada:** FTS5 (se adotado) com ranking BM25, operadores `path:`, `tag:`, `"frase"`, `-exclusão`, `OR`; resultados com trechos; substituição da busca linear mantendo o mesmo contrato de UI.
- **Pastas:** mover pastas com refactor completo, arrastar-e-soltar com cálculo de destino, desfazer; renomear mantendo histórico.
- **Leitura e exportação:** temas de leitura (Padrão, Serifado, Compacto), fonte de leitura customizada, exportar HTML autocontido e PDF via impressão do WebView; copiar como HTML/Markdown.
- **Formatos:** leitura de `.rst`, `.adoc` e `.html` (renderização segura, sanitizada); spike de `.docx` (mammoth) e `.pdf` (pdf.js) somente leitura.
- **Histórico local opcional (opt-in):** snapshots em `%APPDATA%\Tomo\history` (fora da pasta do usuário), retenção configurável; nunca sincroniza.
- **Linux experimental** (WebKitGTK), atrás de flag de build.

### 10.3 Ideias futuras (sem compromisso)

- Snippets e templates de nota; "nota diária" como comando que apenas cria/abre `AAAA-MM-DD.md` na pasta escolhida (sem conceito de cofre).
- Captura rápida por atalho global; janela "sempre no topo" (mini editor); suporte a múltiplos monitores com restauração fina.
- CSS de leitura customizado (snippets), exportação para outros formatos, impressão direta.
- Plugins: **não** fazem parte da visão atual; se um dia existirem, com sandbox e API mínima, sem marketplace na v1.x.

---

## 11. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| --- | --- | --- | --- | --- |
| R1 | Wails v3 recente (v3.2.0 de dez/2026) com APIs instáveis ou bugs de WebView | Média | Alto | Versão fixada; Spike 0 antes de codar; smoke test no exe real; camada `platform/windows` isolada; fallback documentado (lock próprio, rota de asset alternativa, barra nativa). |
| R2 | Single-instance/forwarding ou console não se comportarem como esperado no Windows | Média | Alto | Spike 0 itens 1 e 6; plano B de lock via named pipe; testes com cmd, PowerShell, Windows Terminal e Explorer. |
| R3 | Barra de título customizada quebrar Snap Layouts/redimensionamento/Mica | Média | Médio | Spike 0 item 3; fallback para barra nativa com abas logo abaixo, preservando o restante da UI. |
| R4 | Live Preview com bugs de IME/cursor | Alta | Médio | Adiado para v1.1; entregas em etapas A/B; linha em composição sempre crua; flag para voltar ao modo fonte; CM6 já usado pelo Obsidian. |
| R5 | Divergência entre parser de leitura, índice e editor | Média | Alto | Uma única implementação de parse (worker) para leitura/índice; fixtures compartilhadas; testes de propriedades; editor Lezer só para decoração. |
| R6 | Lentidão em pastas grandes (watcher, índice, UI) | Média | Alto | Tetos (10k arquivos, 2 MB); cache; worker; virtualização; orçamentos RNF; benchmarks com 1k/5k/10k notas. |
| R7 | Loop de watcher / reescritas em cascata / renomeações atômicas | Média | Alto | Coalescência 200 ms + re-verificação no disco; supressão de eco por hash (3 s); single-flight por caminho; lock de workspace para refactor. |
| R8 | Perda ou corrupção de dados | Baixa | Crítico | Escrita atômica com fsync + replace; conflito por hash; backup da versão externa; flush no fechamento; testes de injeção de falha; nunca excluir permanentemente. |
| R9 | XSS via Markdown/HTML/SVG ou traversal no protocolo local | Baixa | Crítico | HTML literal; hast→React; sanitize; CSP; path guard; protocolo restrito; testes de regressão e fuzz (AC-15/16). |
| R10 | Problemas de caminho no Windows (caixa, NFC, nomes reservados, caminhos longos, locks) | Alta | Médio | Módulo único de normalização/validação; testes de tabela; caminhos longos via prefixo `\\?\` nas APIs Win32 quando necessário; mensagens claras para lock/permissão. |
| R11 | Escopo grande para um desenvolvedor solo | Alta | Alto | Cortes explícitos da v1.0 (sem Live Preview, sem grafo, sem multi-janela); fases com critérios de aceitação; Fluent UI e Wails reduzem o código de UI e de shell a escrever. |
| R12 | Tamanho do bundle (Fluent UI + CM6 + unified + highlight) | Média | Baixo | Imports diretos/tree-shaking; code splitting (editor, overlays, configurações); subconjunto de linguagens; orçamento RNF-14 no CI. |
| R13 | WebView2 ausente/desatualizado | Baixa | Médio | Detecção na inicialização + orientação de instalação; instalador verifica pré-requisito; versão mínima documentada. |
| R14 | SmartScreen/antivírus por binário sem assinatura | Alta | Baixo | Documentar; adquirir certificado antes de distribuição ampla; builds reproduzíveis e artefatos com hash. |

---

## 12. Decisões em aberto

| ID | Decisão | Padrão atual (se nada mudar) | Prazo |
| --- | --- | --- | --- |
| D-01 | Nome definitivo e marca (o nome "Tomo" é provisório; verificar marca, domínio e disponibilidade de pacote) | "Tomo" até a release pública | Antes de distribuição pública |
| D-02 | Licença do projeto | Sugestão: MIT (com avisos de terceiros) | Antes de publicar o repositório |
| D-03 | Identificador do produto (bundle id / AppUserModelID) | `app.tomo.desktop` provisório | Antes do instalador |
| D-04 | Assinatura de código (Authenticode) | Adiada; documentar aviso do SmartScreen | Antes de distribuição ampla |
| D-05 | Mecanismo do `--wait` no Windows | Named pipe + shim de console (`tomo.com` ou `tomo.cmd`), definido em spike | v1.1 |
| D-06 | Teto de índice (10.000 arquivos) e eventual migração para FTS5 | 10.000 em memória; reavaliar com dados de beta | v1.2 |
| D-07 | Fonte padrão de leitura (Segoe UI Variable vs opção serifada) | Segoe UI Variable; temas na v1.2 | Validar em beta |
| D-08 | Imagens remotas | Bloqueadas; preferência global na v1.1 | v1.1 |
| D-09 | Mover pastas: refactor + undo | v1.2 (renomear pasta já reescreve links qualificados na v1.0) | v1.2 |
| D-10 | Alvos macOS/Linux | macOS experimental na v1.1; Linux experimental na v1.2 | Reavaliar em 2027 |
| D-11 | Mermaid: peso no bundle vs carregamento dinâmico | Dynamic import sob clique | v1.1 |
| D-12 | Biblioteca de ícones | `@fluentui/react-icons` com imports por ícone (tree-shaken) | Implementação da v1.0 |

---

## Apêndice A — Referências

Acessadas em 25/12/2026. Fatos de versão são pontuais e devem ser reconferidos antes de atualizar dependências.

**Stack e runtime**
- Wails v3 — documentação: <https://v3.wails.io/> · status/roadmap: <https://wails.io/status/> · release v3.2.0: <https://github.com/wailsapp/wails/releases/tag/v3.2.0> · guia de instância única: <https://v3.wails.io/guides/single-instance/>
- Tauri v2 — documentação: <https://v2.tauri.app/> · plugin single-instance: <https://v2.tauri.app/plugin/single-instance/> · crates.io: <https://crates.io/crates/tauri>
- Neutralinojs — release v6.11.0: <https://github.com/neutralinojs/neutralinojs/releases/tag/v6.11.0> · single-instance (issue #901): <https://github.com/neutralinojs/neutralinojs/issues/901>
- Benchmark externo Tauri vs Wails (dez/2026, não é fonte oficial): <https://dawloom.com/blog/tauri-vs-electron-vs-wpf-benchmark/>

**Editor, Markdown e ferramentas**
- CodeMirror 6: <https://codemirror.net/docs/> · Lezer: <https://lezer.codemirror.net/>
- unified: <https://unifiedjs.com/> · remark: <https://remark.js.org/> · micromark: <https://github.com/micromark/micromark>
- KaTeX: <https://katex.org/docs/options> · Mermaid (segurança): <https://mermaid.js.org/config/usage.html>
- Fluent 2 Design System: <https://fluent2.microsoft.design/> · Fluent UI React v9: <https://react.fluentui.dev/>

**Windows**
- Mica: <https://learn.microsoft.com/windows/apps/design/style/mica> · Fluent Design (Windows Apps): <https://learn.microsoft.com/windows/apps/design/>
- `AttachConsole`: <https://learn.microsoft.com/windows/console/attachconsole> · `ReplaceFileW`: <https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-replacefilew> · `MoveFileExW`: <https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-movefileexw>
- Lixeira (`IFileOperation`/`SHFileOperation`): <https://learn.microsoft.com/windows/win32/api/shobjidl_core/nn-shobjidl_core-ifileoperation>
- Padrões de aplicativo e associações de arquivo: <https://learn.microsoft.com/windows/apps/develop/launch/handle-file-activations>

**Produto e referências de UX**
- Obsidian Help (wikilinks, propriedades, Live Preview): <https://help.obsidian.md/>
- Foam — wikilinks e modelo de workspace: <https://docs.foam.md/features/wikilinks>
- Zettlr — método Zettelkasten e links: <https://docs.zettlr.com/en/advanced/zkn-method>
- VS Code — CLI e single-instance: <https://code.visualstudio.com/docs/configure/command-line>
- Zed — CLI: <https://zed.dev/docs/reference/cli>

**Segurança**
- OWASP XSS Prevention Cheat Sheet: <https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html>
- Content Security Policy (MDN): <https://developer.mozilla.org/docs/Web/HTTP/Guides/CSP>

---

## Apêndice B — Checklist manual de aceite (v1.0)

Itens ★ são bloqueantes de release e devem ser executados no `tomo.exe` real (WebView2), não apenas no `vite dev`.

**CLI e ciclo de vida**
- [ ] ★ `tomo --help` e `tomo --version` em cmd, PowerShell e Windows Terminal: saída correta, código 0, sem janela; a partir do Executar: nenhuma janela.
- [ ] ★ Opção inválida e `-n`/`-w` na v1.0: mensagem no console e código 2, sem janela.
- [ ] ★ `tomo arquivo.md` com o app fechado: janela com a aba ativa; arquivo na pasta do usuário (pai inseguro) abre em modo arquivo único com faixa "Abrir pasta da nota".
- [ ] ★ Com o app aberto, `tomo outro.md` na mesma raiz: aba aberta/ativada, janela focada, nenhum segundo processo permanece.
- [ ] ★ `tomo .\outra-pasta` com workspace ativo: sessão anterior salva, raiz trocada, sessão de destino restaurada.
- [ ] Caminhos com espaços, acentos, emoji, hífen inicial com `--`, `.`, múltiplos arquivos e grupos com pasta explícita (avisos corretos).
- [ ] Segunda instância durante a inicialização da primeira: pedido entregue após o boot, sem perder nem duplicar abas.
- [ ] Abrir por associação (duplo clique em `.md`) e por "Abrir com" (instalador).
- [ ] ★ Fechar janela com dirty: flush conclui; conflito pendente interrompe o fechamento e foca o banner (AC-20).
- [ ] Fechar aba dirty com autosave desligado: diálogo Salvar/Descartar/Cancelar; Cancelar mantém tudo.
- [ ] Matar o processo repetidamente durante gravação (teste de estresse): nenhum arquivo corrompido; temporários órfãos removidos na próxima abertura.

**Workspace e arquivos**
- [ ] ★ Abrir/editar/fechar em pasta versionada e conferir `git status`: nenhum metadado persistente criado; temporário `.tomo-tmp-*` some.
- [ ] Árvore oculta `.git`, `.obsidian`, `node_modules` e qualquer pasta iniciada por `.`; não segue junctions; raiz oculta funciona.
- [ ] Árvore: expandir/colapsar persiste, revelar ativo, teclado completo, renomear inline com validação (nomes reservados, caracteres proibidos, colisão, ponto/espaço final).
- [ ] Nova nota/pasta com desambiguação; criar por link não resolvido nas três configurações; nome inválido bloqueado com toast.
- [ ] Mover para… dentro da raiz; excluir arquivo/pasta pede confirmação, vai para a Lixeira e pode ser restaurado pelo Windows; abas fecham; links viram não resolvidos.
- [ ] Imagem abre em aba somente leitura (PNG com transparência, SVG sem scripts, zoom); arquivo de tipo não suportado é avisado e não abre.
- [ ] Arquivo > 2 MB ou > 20.000 linhas: somente leitura + "Abrir mesmo assim"; > 20 MB ou > 200.000 linhas: modal sem aba.
- [ ] Arquivo UTF-16/Windows-1252/binário: banner de codificação/binário; nunca grava por cima.
- [ ] CRLF, LF, BOM UTF-8 e ausência de newline final preservados; EOL misto normalizado para o dominante ao salvar.
- [ ] Pasta com > 10.000 arquivos de texto: índice parcial avisado; árvore e abertura continuam funcionando.

**Edição, leitura e conflitos**
- [ ] ★ Autosave ≤ 1,2 s após parar de digitar; indicador da barra de status correto; `Ctrl+S` imediato; nada é salvo sem edição.
- [ ] ★ Conflito externo em aba dirty: banner surge sem esperar salvar; "Recarregar" confirma descarte; "Manter minhas alterações" cria backup da versão externa e grava; autosave fica pausado até resolver.
- [ ] Aba clean alterada por fora recarrega sozinha preservando aba/modo; aba clean removida por fora mostra banner "removido".
- [ ] IME pt-BR (acentos, cedilha, composição) sem perda ou cursor pulando, em edição e no dividido.
- [ ] Leitura: GFM completo, frontmatter como propriedades (válido e inválido), código com rótulo/copiar, tarefas, imagem local e quebrada, imagem remota bloqueada até clique, wikilinks resolvidos/não resolvidos/ambíguos, tags clicáveis.
- [ ] Nota maliciosa (`<script>`, `<img onerror>`, `[x](javascript:...)`, SVG com script): nada executa; links inertes; imagem externa não carrega (AC-15/16).
- [ ] Dividido: preview acompanha digitação sem travar; divisor arrastável; modo por aba persiste na sessão; `Ctrl+E`/`Ctrl+Shift+V` coerentes com 5.6/5.13.
- [ ] Busca/substituição no arquivo com contador e undo único no "Substituir tudo"; formatação `Ctrl+B/I/K/Shift+K`; modo Vim liga/desliga; TXT sem recursos Markdown.

**Wikilinks, índice e navegação**
- [ ] ★ `[[Ideias]]` (nome único), `[[sub/Nota]]`, `[[./Nota]]`, `[[../Nota]]`, `[[Nota|rótulo]]`, `[[Nota#Título]]`, `[[#Título]]`, `[[Nota.md]]`; mesma pasta vence; `a/Nota` + `b/Nota` na raiz abre o seletor (AC-08/AC-09).
- [ ] "Qualificar link" no seletor reescreve o alvo e o link passa a resolver; em leitura apenas navega.
- [ ] ★ Clicar em link não resolvido cria a nota conforme configuração (ao lado/raiz/perguntar), com diretórios intermediários e bloqueio fora da raiz; backlink aparece em ≤ 1 s (AC-10).
- [ ] ★ Renomear arquivo reescreve links nos três estilos, preserva rótulo/âncora/`\|` em tabela, atualiza abas/histórico/expandidos; notas abertas sujas são atualizadas no buffer; conflitos de escrita são listados no banner (AC-11).
- [ ] Renomear pasta reescreve só links qualificados por caminho; renomear só a caixa não reescreve; trocar `.md` → `.txt` avisa.
- [ ] Renomear por fora do app não reescreve links (viram não resolvidos); watcher atualiza índice.
- [ ] Backlinks: grupos por arquivo, até 3 trechos, clique abre na linha, selo "ambíguo", vazio explicativo; atualiza após salvar.
- [ ] Outline segue cursor/rolagem e rola ao clicar; Tags lista hierarquia/contagens e filtra a busca; tags em código não contam.
- [ ] Busca: operadores `tag:`, `path:`, `"frase"`; Aa/palavra inteira/regex; regex inválida; > 500 resultados avisa; clique e `Ctrl+Enter`; atualização incremental.
- [ ] Quick switcher e paleta: teclado completo, foco preso, Esc, foco retorna; com 10.000 arquivos, ≤ 50 ms por tecla.
- [ ] Caminhos com diferença só de caixa e Unicode NFC/NFD resolvem de forma consistente.

**UI, acessibilidade e desempenho**
- [ ] ★ Tema Claro/Escuro/Sistema acompanha o Windows ao vivo; Mica + fallback; janela restaurada no monitor correto; Snap Layouts e redimensionamento.
- [ ] Painéis redimensionam/colapsam, larguras persistem, layout em 960×640 e em monitores grandes.
- [ ] Teclado alcança todos os controles; foco visível; menus/overlays fecham com Esc; Narrator anuncia árvore, abas, banners e busca.
- [ ] Zoom 80–200%, `prefers-reduced-motion` e Contraste alto utilizáveis.
- [ ] Sessão com arquivos ausentes restaura o resto com aviso agregado; sessão corrompida não impede abrir.
- [ ] ★ RNF-01 a RNF-12 medidos e registrados com 1.000/5.000/10.000 notas; nenhuma requisição de rede na inicialização/abertura/leitura sem imagens remotas (AC-24).
- [ ] ★ Troca de workspace repetida e rápida não mistura eventos/índice de gerações diferentes.

**Build e distribuição**
- [ ] ★ `wails3 build` limpo em máquina limpa (WebView2 presente); portable e instalador gerados; versão/commit/data no Sobre.
- [ ] Instalar/desinstalar: PATH do usuário, atalho no Menu Iniciar, ProgIDs/associações removidos; `%APPDATA%\Tomo` preservado.
- [ ] Sem DevTools/CSP desabilitada em produção; `govulncheck` e `npm audit` sem achados altos/críticos.


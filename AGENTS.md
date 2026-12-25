# AGENTS.md

Guia para agentes de código (e para qualquer pessoa) que trabalham no repositório do **Tomo**. O objetivo é curto: dizer o que ler, o que não quebrar e como o trabalho entra na `main`.

## Leia primeiro

1. **[SPEC.md](SPEC.md)** — fonte da verdade de produto, UX e arquitetura. Em conflito entre código e SPEC, a SPEC ganha (ou a SPEC é atualizada de propósito, via PR).
2. **[README.md](README.md)** — visão geral, estado do projeto e fluxo de desenvolvimento.
3. **Issues do repositório** — o trabalho planejado. Cada issue é um épico, uma história ou uma tarefa, e traz critérios de aceite e referências à SPEC.

## Estado atual do repositório

- **Existe:** `SPEC.md` (v1.1), `prototipo.html`, `README.md`, `AGENTS.md`, `docs/`, `testdata/`, `go.mod` (`go 1.26.12`, com `ignore frontend/node_modules`), `cmd/tomo-server/`, `services/` (puro Go), `internal/` (`brand`, `cli`, `platform`, `security`, `theme`, `transport/http`), `frontend/` (Vite 8 + React 18 + TS + Zustand + Radix UI + Lucide + Vitest + Playwright + tokens `--tomo-*` / tema `tomo`), `Taskfile.yml`, `.golangci.yml`, `.github/workflows/ci.yml` e `.github/PULL_REQUEST_TEMPLATE.md`.
- **Ainda não existe:** `cmd/tomo/`, `internal/transport/wails/`, `build/` (Etapa 2 — porte Wails v3.2), `internal/workspace/`, `internal/documents/`, `internal/watcher/`, `internal/config/`, `internal/sessions/`, `internal/indexcache/`, temas `fluent`/`gtk`/`qt`, CodeMirror 6 e Web Worker Markdown/índice (próximas histórias da Etapa 1).
- **Comandos reais (SPEC §9.16, também disponíveis no `Taskfile.yml`):**
  - Go: `go vet ./...`, `go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0 run`, `go test -race -count=1 ./...` (Linux) / `go test -count=1 ./...` (Windows), `go build ./cmd/tomo-server`, `go build -tags embed_frontend -o bin/tomo-server ./cmd/tomo-server`, `go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...`.
  - Frontend (em `frontend/`): `npm run dev`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run bench:index`, `TOMO_SERVER_BIN=../bin/tomo-server npm run test:e2e`, `npm audit --omit=dev --audit-level=high`.
- `prototipo.html` é referência visual e de interação inicial na **variante Fluent** (arquivo único, offline, sem dependências). Ele não é o aplicativo e não deve ser usado como base de código do frontend.

## Regras que não podem ser quebradas

1. **O arquivo é a fonte da verdade, sem cofre** (P1, P2, ADR-08). A pasta aberta é o workspace implícito; não crie tela de workspace nem use as palavras "cofre"/"vault" na UI. Nenhuma configuração, cache, índice, log ou metadado é gravado na pasta do usuário: tudo isso vive em `<appDataDir>` / `<appCacheDir>` conforme convenção do SO (Windows `%APPDATA%\Tomo`, Linux XDG, macOS `Application Support`). A única escrita na pasta aberta é o conteúdo do documento que o usuário criou ou editou (e o temporário atômico `.tomo-tmp-*.tmp`, removido em seguida).
2. **Go não parseia Markdown** (ADR-05, §9.1). A gramática canônica é uma só: `unified`/`remark`/`rehype` no Web Worker "core" do frontend. O Go cuida de caminhos, I/O, watcher, temas do sistema, regras de abertura e cache opaco do índice. O editor (Lezer/CM6) serve apenas para decoração e nunca é fonte de dados para índice, leitura ou busca.
3. **Renderização segura** (§6.9, AC-15, AC-16). HTML bruto em Markdown é exibido como texto literal. O hast vira React via `hast-util-to-jsx-runtime` — **nunca** `dangerouslySetInnerHTML`, `eval` ou injeção de script. Links `javascript:`/`data:` são descartados; imagens remotas não carregam sozinhas (placeholder "Carregar" até o clique); SVG não executa scripts. A CSP e as regras de segurança da §9.14 valem para produção e desenvolvimento (tanto no `tomo-server` quanto no Wails).
4. **Fronteira de I/O e transporte único** (ADR-11, §9.3, §9.4). O frontend nunca acessa o disco diretamente e nunca chama `fetch` ou bindings Wails dentro de componentes — tudo passa por `services/api.ts` → `BackendTransport` (`httpTransport` na Etapa 1; `wailsTransport` na Etapa 2). No Go, `services/` e `internal/` (fora de `internal/transport/wails`) são **puros e não importam Wails nem `net/http`**. Todo método de documento/workspace recebe `rootKey` explícito como primeiro parâmetro, e o Go rejeita chamadas para raiz inativa. Todo caminho vindo do frontend passa pelo `PathGuard`. Imagens locais usam o mesmo `http.Handler` (`asset_handler.go`) em `/assets/` (E1) e `tomo-local://` (E2) — nunca `file://` ou caminho absoluto em `img.src`.
5. **Nunca perder trabalho** (§7, P8). Escrita atômica multiplataforma (`ReplaceFileW`/`MoveFileExW` no Windows; `Sync` + `os.Rename` + sync do diretório pai no Linux/macOS) com verificação de hash antes de sobrescrever; preserve EOL e BOM; UTF-8 apenas na v1.0 (arquivo inválido/UTF-16 vira somente leitura). Conflito externo nunca sobrescreve em silêncio: pausa o autosave, mostra o banner e guarda a versão externa em backup. Autosave com debounce de 800 ms (300–5000). Exclusão vai para a Lixeira do sistema; nunca exclusão permanente silenciosa.
6. **Local-first e silencioso** (P3, AC-24, AC-25). Nenhuma chamada de rede externa, telemetria, conta, login, CDN, fonte remota ou script de terceiros em runtime. No modo servidor local (`tomo-server`), o bind é estrito em `127.0.0.1` com token efêmero de 256 bits e validação de `Host`/`Origin` (proibido `0.0.0.0` ou CORS `*`). Fontes são locais/do sistema, sem CDN. Conteúdo remoto só carrega por ação explícita do usuário.
7. **Wikilink ambíguo nunca é resolvido em silêncio** (AC-09, §6.4). Resolução é NFC + case-insensitive em todas as plataformas (no Linux, arquivos que diferem apenas por caixa viram candidatos múltiplos → `ambiguous`); candidato único vence, caso contrário o status é `ambiguous` e a UI abre o seletor. "Não resolvido" só cria nota conforme a configuração (`sameFolder` por padrão) e nomes inválidos ou não portáveis bloqueiam a criação.
8. **Limites conhecidos** (§6.12, §7.5, AC-18, AC-19). Arquivo: somente leitura acima de 2 MB **ou** 20.000 linhas; acima de 20 MB **ou** 200.000 linhas só abre externo. Índice: no máximo 10.000 arquivos de texto, cada um com até 2 MB e 20.000 linhas; o cache só persiste arquivos com até 256 KB. Pastas iniciadas por `.`, `node_modules` e links simbólicos/junctions ficam fora da árvore, do índice e do refactor.
9. **Versões fixadas** (ADR-02, §9.16). Go 1.27.x (meta do scaffold); Wails CLI e `go.mod` em `v3.2.x` exato (isolado na Etapa 2); Node 24 LTS; dependências críticas do npm sem `^` (CodeMirror, unified/remark/rehype, primitivas headless, ícones, React). Atualização de versão é mudança deliberada, com reteste no `tomo-server` e no executável desktop real.
10. **Idioma** (§2.3, §5.16). Código e identificadores em inglês. UI, mensagens ao usuário, documentação, issues, PRs e commits (assunto) em pt-BR. Textos de UI ficam em `frontend/src/i18n/pt-BR.ts`, não espalhados em componentes.
11. **Acessibilidade e teclado** (§5.15, P4). Toda ação frequente tem atalho e comando na paleta. Nunca remova foco visível, navegação por teclado ou rótulos acessíveis sem substituto equivalente.
12. **Sistema multi-tema sobre tokens semânticos (`--tomo-*`)** (ADR-03, §5.17, AC-26). Componentes usam apenas primitivas headless e variáveis CSS `--tomo-*` — nunca hexadecimais hardcoded nem dependência de Fluent UI React v9 ou estilos exclusivos de um SO. O estilo padrão é `tomo`, e os estilos `auto`, `fluent`, `gtk` e `qt` devem permanecer funcionais com claro/escuro e guarda de contraste WCAG AA (≥ 4,5:1).
13. **Comprovações visuais em relatórios de desenvolvimento.** Sempre inclua comprovações visuais reais (screenshots, comparações de temas/estados ou gravações quando útil) em relatórios de desenvolvimento, walkthroughs e PRs sempre que houver criação ou alteração de UI, layout, temas (`tomo`/`fluent`/`gtk`/`qt`, claro/escuro), editor, renderização Markdown, overlays ou estados visuais — capturadas contra o app real (`tomo-server` no navegador na Etapa 1; executável Wails na Etapa 2), nunca apenas relatos em texto. **Especificamente para o Antigravity:** embuta as comprovações visuais diretamente em Markdown (`![descrição](/caminho/absoluto/para/imagem.png)`) nos artefatos/relatórios de desenvolvimento (copiando ou salvando as imagens no diretório de artefatos da conversa antes de embutir, e usando carrossel `carousel` ao comparar múltiplos temas ou estados).

## Fluxo de trabalho: branch + PR

A `main` é protegida por ruleset: **sem push direto, sem force-push, sem apagar a branch, PR obrigatório e histórico linear** (apenas squash ou rebase). Não tente contornar; nem o dono do repositório tem bypass.

1. Pegue uma issue de tarefa (ou uma história, se for o caso) no milestone atual e **atribua-a a você** para evitar trabalho duplicado.
2. Crie a branch a partir da `main` atualizada: `feat/<issue>-<resumo>`, `fix/<issue>-<resumo>`, `docs/<resumo>`, `test/<resumo>`, `chore/<resumo>` ou `spike/<resumo>`. Ex.: `feat/42-editor-cm6`.
3. Commits em [Conventional Commits](https://www.conventionalcommits.org/): tipo em inglês (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `spike`), escopo opcional e assunto em pt-BR no imperativo. Ex.: `feat(editor): adiciona autosave com debounce`.
4. Um PR por foco. Não misture refactor amplo com funcionalidade. Preencha o template, referencie a issue com `Closes #N` (fecha ao fazer merge) ou `Refs #N` e descreva como testou.
5. PRs pequenos e verdes. Merge por **squash** ou **rebase**; merge commit é bloqueado pelo histórico linear. A branch é apagada após o merge (configuração do repositório).
6. Nunca commite segredos, binários de build, `node_modules`, `frontend/dist`, logs ou arquivos gerados. Eles já estão no `.gitignore`.

O pipeline de CI da §9.16 (`.github/workflows/ci.yml`, matriz `ubuntu-latest` + `windows-latest`) é obrigatório em todos os PRs.

## Issues: épicos, histórias e tarefas

O trabalho é acompanhado em três níveis, ligados pela **hierarquia nativa de sub-issues** do GitHub:

| Nível | Label | Identificador | Quando fecha |
| --- | --- | --- | --- |
| **Épico** | `epic` | `E1`…`E11` | Todas as histórias filhas concluídas e os critérios de aceite aplicáveis verificados |
| **História** | `story` | `US-xx` | Todas as tarefas filhas concluídas **e** os critérios de aceite da história verificados |
| **Tarefa** | `task` | — | Código + testes da tarefa entregues, DoD abaixo atendida |

- **Milestones:** `v1.0 — Fundação` (E1–E8, com Etapa 1 `tomo-server` + navegador e Etapa 2 porte Wails), `v1.1 — Edição viva` (E9–E10) e `v1.2 — Alcance` (E11). Epics, histórias e tarefas ficam no milestone da sua fase.
- **Labels:** `epic`, `story`, `task`, `spike` e áreas (`area/core`, `area/files`, `area/editor`, `area/markdown`, `area/index`, `area/ui`, `area/cli`, `area/quality`).
- **Ordem de ataque:** na v1.0, construir primeiro o **núcleo completo na Etapa 1** (Go core + `tomo-server` HTTP/SSE + frontend multi-tema no navegador, testável em Linux e Windows) e encerrar a v1.0 com a **Etapa 2** (Spike de porte Wails + adaptador `internal/transport/wails`/`cmd/tomo` + empacotamento desktop).
- **Todas as histórias nascem sem tarefas pré-criadas** para manter o backlog enxuto: crie as tarefas (sub-issues da história) ao iniciar cada história.
- **Ao terminar uma tarefa:** marque os checkboxes do corpo quando o critério for realmente verificável, feche a issue pelo PR (`Closes #N`) e verifique se a história mãe já pode ser fechada.
- **Lacuna ou contradição na SPEC:** não decida em silêncio. Abra uma issue (label `question` ou `task` em `area/quality`) ou proponha um PR de documentação atualizando `SPEC.md` — e, se a mudança for visual ou de interação, ajuste `prototipo.html` e as issues afetadas no mesmo PR ou em issues ligadas.
- **Mudança de escopo:** atualize primeiro a SPEC e as issues (histórias/tarefas) e só depois o código, para o backlog não divergir da realidade.

## Definição de pronto (DoD)

Uma tarefa ou história só está pronta quando:

- Os critérios de aceite da issue estão atendidos e, quando citam um `AC-xx` da SPEC (§3.5), o comportamento foi verificado por teste ou manualmente (Apêndice B).
- Há testes automatizados na camada certa: Go (`go test`, tabelas, fuzz para caminhos/normalização/temas, testes de contrato HTTP/SSE), Vitest/fast-check (resolução de links, refactor, índice, contraste), Playwright contra `tomo-server` real para fluxos de UI e, quando aplicável, benchmark (`npm run bench:index`).
- Os checks passam sem warnings novos: `go vet ./...`, `golangci-lint run`, `go test ./...`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `go build ./cmd/tomo-server`, `npm run test:e2e`, `govulncheck ./...`, `npm audit --omit=dev --audit-level=high` e o CI está verde.
- Mudanças da **Etapa 1** passaram por smoke test no `tomo-server` real no navegador; mudanças da **Etapa 2** que tocam Wails, janela, CLI, single-instance, titlebar/Mica, integração GTK/Qt, diálogos nativos ou watcher desktop passaram por **smoke test no executável Wails real** — `vite dev` não basta (R1–R3).
- Nada de rede externa (servidor local restrito a `127.0.0.1` autenticado), nada gravado na pasta do usuário e nenhum `dangerouslySetInnerHTML` foram introduzidos (AC-05, AC-24, AC-25, §6.9, §9.14).
- Acessibilidade e tokens semânticos de tema (`tomo`/`fluent`/`gtk`/`qt`) preservados: foco visível, navegação por teclado, rótulos e contraste WCAG AA (AC-26).
- Comprovações visuais reais incluídas no relatório de desenvolvimento/PR quando houver mudança visual ou de UI (no Antigravity, embutidas em Markdown a partir do diretório de artefatos da conversa).
- Documentação atualizada: `README.md`, `AGENTS.md`, `SPEC.md` ou textos de UI quando o comportamento mudar; checklist do Apêndice B (itens ★) conferido quando o PR fizer parte de um marco de release.

## Mapa rápido da SPEC

| Você precisa de… | Leia |
| --- | --- |
| Visão, princípios, glossário | §1 |
| Stack, ADRs (`ADR-01`…`ADR-11`), alternativas, premissas | §2 |
| Escopo v1.0 (Etapas 1 e 2), v1.1/v1.2 e critérios `AC-01`…`AC-26` | §3 |
| Regras de abertura, pasta vs. arquivo único, sessão, tipos de arquivo, `<appDataDir>` | §4 |
| Layout, abas, árvore, painéis, editor, leitura, status, quick switcher, paleta, busca, menus, configurações, atalhos, erros, acessibilidade, textos, **sistema multi-tema**, comandos | §5 |
| Pipeline Markdown, sintaxe, wikilinks, resolução, criação, histórico, rename/refactor, tags, segurança, índice, cache, limites, busca | §6 |
| Codificação/EOL/BOM, autosave, escrita atômica multiplataforma, conflitos, watcher, limites, operações de arquivo | §7 |
| CLI (`tomo-server` e `tomo`), exemplos, single-instance, console, boot/shutdown, associações, empacotamento, códigos de saída | §8 |
| Componentes, estrutura de repositório, ownership, contratos Go, `EventBus`/SSE/Wails, stores, worker, assets locais, `config.json`, `sessions.json`, cache, logs, RNFs, segurança (`tomo-server` + Wails), testes, CI | §9 |
| Roadmap pós-v1.0 | §10 |
| Riscos (`R1`…`R16`) e decisões em aberto (`D-01`…`D-13`) | §11 e §12 |
| Checklist manual de aceite (E1/E2) | Apêndice B |

## Armadilhas conhecidas

- **Paridade HTTP vs Wails (R15).** Nunca adicione regra de negócio em `internal/transport/http` ou `internal/transport/wails`, nem chame `fetch`/Wails fora de `BackendTransport`.
- **Segurança do `tomo-server` (R9).** Bind estrito em `127.0.0.1`, token efêmero de 256 bits, checagem de `Host` e `Origin`, zero CORS `*` e nunca registrar o token em log.
- **Wails v3 é recente (Etapa 2).** Recursos nativos precisam de smoke test no executável real (Windows WebView2 e Linux WebKitGTK): single-instance, `AttachConsole` no Windows, titlebar/Mica/Snap Layouts ou decorações GTK/Qt, arrastar-e-soltar, `tomo-local://`. Falha crítica tem plano B registrado na SPEC.
- **Caminhos cross-platform (R10).** NFC no índice e nas comparações; FS case-sensitive no Linux vs case-insensitive no Windows/macOS; nomes reservados do Windows (`CON`, `NUL`, `COM1`…), ponto/espaço no final e caminhos longos (`\\?\`). Use o módulo único de normalização/validação (`PathGuard`).
- **Contraste em temas GTK/Qt (R16).** Cores lidas do ambiente do usuário podem ter baixo contraste ou formato inválido; sanitize sempre no Go (`internal/theme`) e faça fallback automático para a paleta embutida se não atingir WCAG AA.
- **Watcher (R7).** Coalescência de 200 ms, supressão de eco por hash (3 s) e single-flight por caminho; no Linux, trate limite de `inotify` (`max_user_watches`) com aviso amigável.
- **Worker "core".** Toda resposta e evento carrega `generation`/`rootKey`; resultado obsoleto é descartado. O worker é reiniciado a cada troca de workspace.
- **CM6 + IME pt-BR.** Não intercepte composição; nunca crie transação durante composição. Live Preview só na v1.1, em etapas (A/B), com a linha em composição sempre em fonte crua.
- **`data-source-line`** é o contrato entre leitura, outline, busca e preview dividido. Não o remova ao mexer no render.
- **Dados em `<appDataDir>` / `<appCacheDir>`.** Windows `%APPDATA%\Tomo` e `%LOCALAPPDATA%\Tomo\cache`; Linux `$XDG_CONFIG_HOME/tomo` e `$XDG_CACHE_HOME/tomo`; macOS `~/Library/Application Support/Tomo` e `~/Library/Caches/Tomo`. Nunca na pasta do usuário.

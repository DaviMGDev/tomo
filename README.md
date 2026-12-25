<div align="center">

# Tomo

**Markdown sem cofre.**

Um editor e leitor de Markdown local-first e multiplataforma (Linux, Windows e macOS). Abre pastas comuns — sem cofre, sem banco escondido, sem conta. Seus arquivos continuam sendo só arquivos.

[Especificação](SPEC.md) · [Protótipo visual](prototipo.html) · [Issues](../../issues) · [Desenvolvimento](#desenvolvimento)

</div>

![Tela de edição do Tomo no tema escuro](docs/preview-edicao.jpg)

> **Estado do projeto:** especificação (v1.1), protótipo visual inicial e **fundação técnica da Etapa 1 (`US-02`)** concluídos (`cmd/tomo-server`, `services/`, `internal/`, `frontend/`, Playwright E2E e CI multiplataforma). O trabalho seguinte está organizado nas [issues](../../issues).

## O que é o Tomo

O Tomo é um editor e leitor de documentos de texto com foco em Markdown. A experiência lembra a do Obsidian (árvore de arquivos, abas, leitura renderizada, wikilinks, backlinks, outline, quick switcher e paleta de comandos), mas o modelo de dados é o do sistema de arquivos: **o arquivo é a fonte da verdade**.

Não existe "cofre" nem workspace nomeado: a pasta que você abre é o workspace. O Tomo não grava configuração, cache nem metadado dentro dela — preferências, sessões, logs e cache ficam em `<appDataDir>` / `<appCacheDir>` conforme a convenção de cada sistema operacional (Windows `%APPDATA%\Tomo`, Linux XDG, macOS `Application Support`). Para o Tomo, uma pasta é só uma pasta.

A arquitetura da v1.0 é dividida em duas etapas que compartilham o mesmo código:

1. **Etapa 1 — Servidor Go local + navegador (`tomo-server`):** backend Go modular escutando estritamente em `127.0.0.1` (autenticado por token efêmero) + frontend React/TypeScript/CodeMirror 6 rodando em qualquer navegador moderno. Facilita testes reais ponta a ponta em Linux (inclusive VM headless) e Windows.
2. **Etapa 2 — Porte desktop 100% para Wails (`tomo`):** empacota exatamente o mesmo núcleo Go, handler de assets e frontend dentro de um binário desktop nativo com Wails v3.2, `SingleInstance`, diálogos nativos, associações de arquivo e integração visual com o SO.

```bash
# Etapa 1 — servidor local no navegador (Windows, Linux, macOS)
tomo-server --no-open ./caderno

# Etapa 2 — CLI desktop (Wails)
tomo "Reunião — 18 dez.md"   # abre o arquivo
tomo ./caderno                # abre a pasta
tomo                          # retoma a última sessão
```

No modo desktop, se já houver uma janela aberta, os caminhos são entregues a ela — sem segundo processo e sem segunda janela.

## Estado atual

| Entrega | Situação |
| --- | --- |
| [Especificação de produto e arquitetura](SPEC.md) | ✅ v1.1 escrita (multiplataforma, web-first → Wails, multi-tema) |
| [Protótipo visual](prototipo.html) | ✅ 10 telas na variante inicial Fluent (claro e escuro) |
| Aplicativo v1.0 | 🚧 em desenvolvimento (`US-02` Etapa 1 concluída; próximas histórias no backlog) |
| v1.1 — edição viva e fluxo avançado | 📋 histórias mapeadas (inclui desktop macOS e `--wait` multiplataforma) |
| v1.2 — alcance | 📋 histórias mapeadas |

## Princípios

- **Arquivos primeiro.** Markdown e TXT comuns, em pastas comuns. Nenhum formato proprietário.
- **Sem cofre.** A pasta aberta é o workspace implícito. A UI nunca usa as palavras "cofre" ou "vault".
- **Local-first e silencioso.** Nenhuma telemetria, conta ou tráfego de rede externo na v1.0; no modo servidor local, tudo fica em `127.0.0.1` autenticado; conteúdo remoto só carrega por ação explícita.
- **Teclado primeiro.** Toda ação frequente tem atalho e aparece na paleta de comandos.
- **CLI é cidadã de primeira classe.** `tomo-server ./caderno` (web) e `tomo arquivo.md` / `tomo pasta` (desktop) são o caminho mais curto para abrir algo.
- **Multiplataforma e adaptável ao ambiente.** Funciona em Linux, Windows e macOS, com **design próprio (`tomo`)** como padrão e temas adaptáveis para **Fluent (Windows 11)**, **GTK (Adwaita)** e **Qt (Breeze)** via tokens CSS semânticos.
- **Nunca perder trabalho.** Escrita atômica multiplataforma, autosave, detecção de conflito externo e nenhuma sobrescrita silenciosa.

## Protótipo visual

O [`prototipo.html`](prototipo.html) é um documento único, offline, sem dependências externas: CSS, JavaScript e SVG embutidos e apenas fontes do sistema. Abra-o em qualquer navegador moderno (Edge, Chrome, Firefox) para navegar pelas telas.

- **Barra superior ou teclas `1`–`9` e `0`:** alternam entre Boas-vindas, Edição, Leitura, Dividido, Busca, Quick switcher, Paleta, Configurações, Grafo (prévia da v1.2) e Estados de erro.
- **`←` / `→`:** percorrem as telas na ordem.
- **Claro / Escuro:** alternam o tema; o diálogo de Configurações acompanha.
- **Atalho por URL:** `prototipo.html#read,light` abre direto na Leitura em tema claro (ids: `welcome`, `edit`, `read`, `split`, `search`, `quick`, `palette`, `settings`, `graph`, `states`).

O protótipo é uma referência visual e de interação inicial na **variante Fluent** — não é o aplicativo nem está conectado a um backend. No app real, o tema padrão será o design próprio **Tomo**, acompanhado pelas opções **Automático (SO)**, **Fluent**, **GTK** e **Qt**. As decisões finais de layout, tokens e textos vêm da [especificação](SPEC.md).

![Tela de leitura do Tomo no tema claro](docs/preview-leitura.jpg)

## Escopo

**v1.0 — Fundação (em duas etapas)**

- **Etapa 1 — Núcleo multiplataforma (`tomo-server` + navegador):**
  - Servidor Go local em `127.0.0.1` (token efêmero de sessão, validação de `Host`/`Origin`, RPC HTTP JSON, SSE e `/assets/`).
  - Pasta e arquivo único, seletor de pasta web (`BrowseDirectory`), abas, árvore de arquivos, operações de arquivo (criar, renomear, mover, excluir para a Lixeira do sistema) e visualizador de imagens.
  - Editor CodeMirror 6 em modo fonte, com realce de Markdown, wikilinks e tags, formatação, busca no arquivo e modo Vim opcional.
  - Leitura renderizada a partir do buffer (CommonMark + GFM), visualização dividida, frontmatter como cartão de propriedades e destaque de código.
  - Wikilinks `[[Nota]]`, `[[Nota|rótulo]]`, `[[Nota#Título]]` e `[[#Título]]`, com resolução explícita de ambiguidades, criação de notas e reescrita de links ao renomear ou mover.
  - Quick switcher (`Ctrl+O`), paleta de comandos (`Ctrl+P`), busca na pasta (`Ctrl+Shift+F`), outline, backlinks, tags e índice incremental em Web Worker.
  - Sistema multi-tema sobre primitivas headless + tokens CSS (`tomo` padrão, `auto`, `fluent`, `gtk`, `qt` + Claro/Escuro/Sistema + adaptação segura às cores do SO).
  - Autosave com escrita atômica, detecção de conflito externo, sessão por raiz e configurações.
- **Etapa 2 — Porte Desktop 100% para Wails (Windows e Linux):**
  - Reaproveita integralmente `internal/`, `services/`, `asset_handler` e `frontend/dist` com o adaptador `internal/transport/wails` / `wailsTransport`.
  - Janela desktop, `SingleInstance`, encaminhamento de argumentos CLI, diálogos nativos, Mica no Windows 11, integração GTK/Qt no Linux, esquema `tomo-local://`, associações de arquivo e empacotamento (`.zip`/NSIS no Windows e `.tar.gz` no Linux).

**v1.1 — Edição viva e fluxo avançado:** Live Preview no CodeMirror, embeds, links de bloco, callouts, KaTeX, Mermaid, `--wait` multiplataforma, múltiplas janelas, seletor de codificação, atalhos remapeáveis e desktop macOS empacotado.

**v1.2 — Alcance:** grafo global e local, busca FTS5, renomear/mover pastas com refactor, exportação HTML/PDF, temas de leitura, leitura de outros formatos e pacotes Linux avançados (Flatpak/AppImage).

**Fora de escopo:** cofres, sync/nuvem, contas, colaboração, servidor remoto/multiusuário, marketplace de plugins, mobile, IA e edição de formatos binários.

## Stack e arquitetura

| Camada | Escolha |
| --- | --- |
| Núcleo backend | Go modular (`internal/` + `services/` puros, sem dependência de transporte) |
| Transporte Etapa 1 | `cmd/tomo-server` — HTTP JSON + SSE em `127.0.0.1` (token efêmero + `Host`/`Origin`) |
| Transporte Etapa 2 | `cmd/tomo` — Wails v3.2.x (versão fixada, isolado na camada desktop) |
| Interface | React 18 + TypeScript + Vite 8 + primitivas headless + CSS tokens (`tomo`/`fluent`/`gtk`/`qt`) + Zustand |
| Editor | CodeMirror 6 (Lezer para decoração) |
| Markdown | unified / remark / rehype em Web Worker dedicado (gramática canônica única) |
| Testes | Go testing + fuzz, Vitest, fast-check, Playwright (contra `tomo-server` real) |
| Dados do app | `<appDataDir>` / `<appCacheDir>` conforme SO (Windows `%APPDATA%\Tomo`, Linux XDG, macOS `Application Support`) |

A fronteira é simples: **Go é dono de caminhos, I/O, watcher, temas do sistema e regras de abertura; o worker "core" é dono de Markdown, índice, busca e planos de refactor; a UI nunca faz I/O, não chama `fetch` ou Wails diretamente (tudo passa por `BackendTransport`) nem faz parse de documento inteiro.** O Go não parseia Markdown, para não haver duas gramáticas divergindo.

Os detalhes — contratos de serviços, protocolo do worker, sistema de temas, segurança do servidor local, limites e orçamentos de desempenho — estão na [especificação](SPEC.md) (§5–§9).

## Desenvolvimento

A branch `main` é protegida: não aceita push direto, force-push nem exclusão. Todo trabalho entra por **branch + pull request**, com histórico linear (squash ou rebase).

1. Pegue uma issue (tarefa) no milestone atual.
2. Crie a branch a partir da `main`: `feat/<issue>-<resumo>`, `fix/<issue>-<resumo>`, `docs/…`, `test/…`, `chore/…` ou `spike/…`.
3. Use [Conventional Commits](https://www.conventionalcommits.org/) com o assunto em português: `feat(editor): adiciona autosave com debounce`.
4. Abra o PR preenchendo o template e referencie a issue (`Closes #N`).
5. Aguarde os checks e faça squash ou rebase.

O trabalho é organizado em três níveis de issues, ligados pela hierarquia de sub-issues do GitHub:

| Nível | Label | O que é |
| --- | --- | --- |
| **Épico** (`E1`…`E11`) | `epic` | Uma área grande de entrega; agrupa histórias e só fecha quando elas terminam |
| **História** (`US-xx`) | `story` | Uma capacidade entregável do ponto de vista de quem usa, com critérios de aceite |
| **Tarefa** | `task` | Unidade de trabalho pequena e verificável, com definição de pronto |

Labels de área (`area/*`) e `spike` ajudam a filtrar; os milestones separam as fases (`v1.0 — Fundação`, `v1.1 — Edição viva`, `v1.2 — Alcance`). Todas as histórias nascem sem tarefas pré-criadas para manter o backlog enxuto: as tarefas (sub-issues) são criadas ao iniciar cada história.

### Comandos principais (Etapa 1)

Os atalhos também estão reunidos no [`Taskfile.yml`](Taskfile.yml) (ex.: `task check`). Sem `task`, execute diretamente:

```bash
# Backend Go (checks e testes)
go vet ./...
go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0 run
go test -race -count=1 ./...   # no Windows: go test -count=1 ./...
go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...

# Frontend (a partir de frontend/)
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm audit --omit=dev --audit-level=high

# Build final com frontend embutido (a partir da raiz, após npm run build)
go build -tags embed_frontend -o bin/tomo-server ./cmd/tomo-server

# E2E Playwright contra o tomo-server real (na primeira vez: npx playwright install chromium)
cd frontend
TOMO_SERVER_BIN=../bin/tomo-server npm run test:e2e
# PowerShell (Windows): $env:TOMO_SERVER_BIN='..\bin\tomo-server.exe'; npm run test:e2e
```

Para executar o servidor local com o frontend embutido:

```bash
./bin/tomo-server --no-open
```

As regras detalhadas para agentes de código e pessoas contribuidoras estão em [`AGENTS.md`](AGENTS.md).

## Estrutura do repositório

```
.
├─ cmd/tomo-server/         # Etapa 1: binário HTTP/SSE local (127.0.0.1)
├─ internal/
│  ├─ brand/                # constantes da marca e identificadores
│  ├─ cli/                  # parser puro pt-BR do tomo-server
│  ├─ platform/             # diretórios XDG/AppData/macOS e abertura no navegador
│  ├─ security/             # PathGuard e asset_handler.go único (/assets/ e tomo-local://)
│  ├─ theme/                # detecção GTK/Qt/SO e guarda de contraste WCAG AA
│  └─ transport/http/       # bind loopback, token/CSRF, Host/Origin, RPC e SSE
├─ services/                # núcleo Go puro (AppService, EventBus, Result[T])
├─ frontend/                # Vite 8 + React 18 + TS + Zustand + Radix UI + Lucide
│  ├─ e2e/                  # Playwright E2E contra tomo-server real
│  ├─ embed_{dev,prod}.go   # embutimento de frontend/dist via -tags embed_frontend
│  └─ src/                  # services/, stores/, components/, styles/themes/tomo.css, i18n/
├─ testdata/                # fixtures compartilhadas (Go + TS)
├─ docs/                    # imagens de prévia do protótipo
├─ Taskfile.yml             # automação local multiplataforma
├─ .golangci.yml            # regras golangci-lint v2
├─ .github/                 # CI multiplataforma (ubuntu + windows) e template de PR
├─ SPEC.md                  # especificação de produto e arquitetura (fonte da verdade)
├─ prototipo.html           # protótipo visual inicial (variante Fluent), offline e autocontido
├─ README.md
└─ AGENTS.md                # guia para agentes de código e contribuidores
```

Na sequência da v1.0 entrarão os demais pacotes da SPEC §9.2 (`internal/workspace`, `internal/documents`, `internal/watcher`, `internal/config`, `internal/sessions`, `internal/indexcache`, CodeMirror 6, Web Worker Markdown/índice, temas `fluent`/`gtk`/`qt`) e, na Etapa 2, `cmd/tomo/`, `internal/transport/wails/` e `build/`.

## Licença

Ainda não definida — é a decisão aberta `D-02` da [especificação](SPEC.md) (sugestão registrada: MIT). Até que uma licença seja adicionada, o código e os documentos permanecem sem licença de uso.

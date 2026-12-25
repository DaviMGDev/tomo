<div align="center">

# Tomo

**Markdown sem cofre.**

Um editor e leitor de Markdown local-first para Windows 11. Abre pastas comuns — sem cofre, sem banco escondido, sem conta. Seus arquivos continuam sendo só arquivos.

[Especificação](SPEC.md) · [Protótipo visual](prototipo.html) · [Issues](../../issues) · [Desenvolvimento](#desenvolvimento)

</div>

![Tela de edição do Tomo no tema escuro](docs/preview-edicao.jpg)

> **Estado do projeto:** especificação e protótipo visual concluídos; a implementação do aplicativo ainda **não começou**. O trabalho está organizado nas [issues](../../issues) — épicos, histórias e tarefas — e começa pelo épico de fundação.

## O que é o Tomo

O Tomo é um editor e leitor de documentos de texto para desktop, com foco em Markdown. A experiência lembra a do Obsidian (árvore de arquivos, abas, leitura renderizada, wikilinks, backlinks, outline, quick switcher e paleta de comandos), mas o modelo de dados é o do sistema de arquivos: **o arquivo é a fonte da verdade**.

Não existe "cofre" nem workspace nomeado: a pasta que você abre é o workspace. O Tomo não grava configuração, cache nem metadado dentro dela — preferências, sessões e índice ficam em `%APPDATA%\Tomo`. Para o Tomo, uma pasta é só uma pasta.

O app também é chamado pela linha de comando:

```powershell
tomo "Reunião — 18 dez.md"   # abre o arquivo
tomo .\caderno                # abre a pasta
tomo                          # retoma a última sessão
```

Se já houver uma janela aberta, os caminhos são entregues a ela — sem segundo processo e sem segunda janela.

## Estado atual

| Entrega | Situação |
| --- | --- |
| [Especificação de produto e arquitetura](SPEC.md) | ✅ v1.0 escrita |
| [Protótipo visual](prototipo.html) | ✅ 10 telas, temas claro e escuro |
| Aplicativo v1.0 | 🚧 planejado nas issues (milestone `v1.0 — Fundação`) |
| v1.1 — edição viva e fluxo avançado | 📋 histórias mapeadas |
| v1.2 — alcance | 📋 histórias mapeadas |

## Princípios

- **Arquivos primeiro.** Markdown e TXT comuns, em pastas comuns. Nenhum formato proprietário.
- **Sem cofre.** A pasta aberta é o workspace implícito. A UI nunca usa as palavras "cofre" ou "vault".
- **Local-first e silencioso.** Nenhuma telemetria, conta ou chamada de rede automática na v1.0; conteúdo remoto só carrega por ação explícita.
- **Teclado primeiro.** Toda ação frequente tem atalho e aparece na paleta de comandos.
- **CLI é cidadã de primeira classe.** `tomo arquivo.md` e `tomo pasta` são o caminho mais curto para abrir algo.
- **Nativo no Windows, portável por dentro.** Fluent 2, Mica, Segoe UI Variable e integração com Explorer e Lixeira.
- **Nunca perder trabalho.** Escrita atômica, autosave, detecção de conflito externo e nenhuma sobrescrita silenciosa.

## Protótipo visual

O [`prototipo.html`](prototipo.html) é um documento único, offline, sem dependências externas: CSS, JavaScript e SVG embutidos e apenas fontes do sistema. Abra-o em qualquer navegador moderno (Edge, Chrome, Firefox) para navegar pelas telas.

- **Barra superior ou teclas `1`–`9` e `0`:** alternam entre Boas-vindas, Edição, Leitura, Dividido, Busca, Quick switcher, Paleta, Configurações, Grafo (prévia da v1.2) e Estados de erro.
- **`←` / `→`:** percorrem as telas na ordem.
- **Claro / Escuro:** alternam o tema; o diálogo de Configurações acompanha.
- **Atalho por URL:** `prototipo.html#read,light` abre direto na Leitura em tema claro (ids: `welcome`, `edit`, `read`, `split`, `search`, `quick`, `palette`, `settings`, `graph`, `states`).

O protótipo é uma referência visual e de interação — não é o aplicativo e não está conectado a um backend. As decisões de layout, tokens e textos vêm da [especificação](SPEC.md).

![Tela de leitura do Tomo no tema claro](docs/preview-leitura.jpg)

## Escopo

**v1.0 — Fundação (primeira versão distribuível)**

- Pasta e arquivo único, janela única, abas, árvore de arquivos, operações de arquivo (criar, renomear, mover, excluir para a Lixeira) e visualizador de imagens.
- Editor CodeMirror 6 em modo fonte, com realce de Markdown, wikilinks e tags, formatação, busca no arquivo e modo Vim opcional.
- Leitura renderizada a partir do buffer (CommonMark + GFM), visualização dividida, frontmatter como cartão de propriedades e destaque de código.
- Wikilinks `[[Nota]]`, `[[Nota|rótulo]]`, `[[Nota#Título]]` e `[[#Título]]`, com resolução explícita de ambiguidades, criação de notas e reescrita de links ao renomear ou mover.
- Quick switcher (`Ctrl+O`), paleta de comandos (`Ctrl+P`), busca na pasta (`Ctrl+Shift+F`), outline, backlinks, tags e índice incremental em Web Worker.
- Autosave com escrita atômica, detecção de conflito externo, sessão por raiz, configurações e CLI com single-instance.

**v1.1 — Edição viva e fluxo avançado:** Live Preview no CodeMirror, embeds, links de bloco, callouts, KaTeX, Mermaid, `--wait`, múltiplas janelas, seletor de codificação e atalhos remapeáveis.

**v1.2 — Alcance:** grafo global e local, busca FTS5, renomear/mover pastas com refactor, exportação HTML/PDF, temas de leitura e leitura de outros formatos.

**Fora de escopo:** cofres, sync/nuvem, contas, colaboração, marketplace de plugins, mobile, IA e edição de formatos binários.

## Stack e arquitetura

| Camada | Escolha |
| --- | --- |
| Runtime desktop | Go 1.27 + Wails v3.2.x (versão fixada) |
| Interface | React 18 + TypeScript + Vite 8 + Fluent UI React v9 + Zustand |
| Editor | CodeMirror 6 (Lezer para decoração) |
| Markdown | unified / remark / rehype em Web Worker dedicado (gramática canônica única) |
| Testes | Go testing + fuzz, Vitest, fast-check, Playwright |
| Dados do app | `%APPDATA%\Tomo` — `config.json`, `sessions.json`, cache de índice e logs |

A fronteira é simples: **Go é dono de caminhos, I/O, watcher, janela e regras de abertura; o worker "core" é dono de Markdown, índice, busca e planos de refactor; a UI nunca faz I/O nem parse de documento inteiro.** O Go não parseia Markdown, para não haver duas gramáticas divergindo.

Os detalhes — contratos de serviços, protocolo do worker, formato do índice, limites, segurança e orçamentos de desempenho — estão na [especificação](SPEC.md) (§6–§9).

## Desenvolvimento

A branch `main` é protegida: não aceita push direto, force-push nem exclusão. Todo trabalho entra por **branch + pull request**, com histórico linear (squash ou rebase).

1. Escolha uma issue (tarefa) no milestone atual.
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

O scaffold do app (Go + Wails + frontend) e o pipeline de CI serão adicionados pelo primeiro épico; até lá não há comandos de build para rodar. As regras para agent de código e pessoas contribuidoras estão em [`AGENTS.md`](AGENTS.md).

## Estrutura do repositório

```
.
├─ SPEC.md                  # especificação de produto e arquitetura (fonte da verdade)
├─ prototipo.html           # protótipo visual navegável, offline e autocontido
├─ README.md
├─ AGENTS.md                # guia para agentes de código e contribuidores
├─ docs/                    # imagens de prévia do protótipo
└─ .github/                 # template de pull request
```

Quando o aplicativo nascer, a estrutura sugerida (SPEC §9.2) é `main.go`, `internal/`, `services/`, `frontend/`, `build/`, `testdata/` e `docs/` na raiz deste repositório.

## Licença

Ainda não definida — é a decisão aberta `D-02` da [especificação](SPEC.md) (sugestão registrada: MIT). Até que uma licença seja adicionada, o código e os documentos permanecem sem licença de uso.

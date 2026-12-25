# AGENTS.md

Guia para agentes de código (e para qualquer pessoa) que trabalham no repositório do **Tomo**. O objetivo é curto: dizer o que ler, o que não quebrar e como o trabalho entra na `main`.

## Leia primeiro

1. **[SPEC.md](SPEC.md)** — fonte da verdade de produto, UX e arquitetura. Em conflito entre código e SPEC, a SPEC ganha (ou a SPEC é atualizada de propósito, via PR).
2. **[README.md](README.md)** — visão geral, estado do projeto e fluxo de desenvolvimento.
3. **Issues do repositório** — o trabalho planejado. Cada issue é um épico, uma história ou uma tarefa, e traz critérios de aceite e referências à SPEC.

## Estado atual do repositório

- **Existe:** `SPEC.md`, `prototipo.html`, `README.md`, `AGENTS.md`, `docs/` (prévias do protótipo) e `.github/PULL_REQUEST_TEMPLATE.md`.
- **Ainda não existe:** `go.mod`, `frontend/`, `build/`, scaffold Wails, CI. Tudo isso nasce no épico **E1 — Fundação técnica e shell do app**.
- **Não invente comandos.** Antes do scaffold não há build nem testes para rodar. Quando o E1 existir, os comandos e scripts são os da SPEC §9.16 e devem ser atualizados aqui e no README.
- `prototipo.html` é referência visual e de interação (arquivo único, offline, sem dependências). Ele não é o aplicativo e não deve ser usado como base de código do frontend.

## Regras que não podem ser quebradas

1. **O arquivo é a fonte da verdade, sem cofre** (P1, P2, ADR-08). A pasta aberta é o workspace implícito; não crie tela de workspace nem use as palavras "cofre"/"vault" na UI. Nenhuma configuração, cache, índice, log ou metadado é gravado na pasta do usuário: tudo isso vive em `%APPDATA%\Tomo`. A única escrita na pasta aberta é o conteúdo do documento que o usuário criou ou editou (e o temporário atômico `.tomo-tmp-*.tmp`, removido em seguida).
2. **Go não parseia Markdown** (ADR-05, §9.1). A gramática canônica é uma só: `unified`/`remark`/`rehype` no Web Worker "core" do frontend. O Go cuida de caminhos, I/O, watcher, janela, regras de abertura e cache opaco do índice. O editor (Lezer/CM6) serve apenas para decoração e nunca é fonte de dados para índice, leitura ou busca.
3. **Renderização segura** (§6.9, AC-15, AC-16). HTML bruto em Markdown é exibido como texto literal. O hast vira React via `hast-util-to-jsx-runtime` — **nunca** `dangerouslySetInnerHTML`, `eval` ou injeção de script. Links `javascript:`/`data:` são descartados; imagens remotas não carregam sozinhas (placeholder "Carregar" até o clique); SVG não executa scripts. A CSP e as regras de segurança da §9.14 valem para produção e desenvolvimento.
4. **Fronteira de I/O** (§9.3, §9.4). O frontend nunca acessa o disco diretamente. Todo método de documento/workspace recebe `rootKey` explícito como primeiro parâmetro, e o Go rejeita chamadas para raiz inativa. Todo caminho vindo do frontend passa pelo `PathGuard` (sem traversal, sem `..`, sem link simbólico/junction para fora da raiz). Imagens locais só pelo protocolo `tomo-local://` — nunca `file://` ou caminho absoluto em `img.src`.
5. **Nunca perder trabalho** (§7, P8). Escrita atômica com verificação de hash antes de sobrescrever; preserve EOL e BOM; UTF-8 apenas na v1.0 (arquivo inválido/UTF-16 vira somente leitura). Conflito externo nunca sobrescreve em silêncio: pausa o autosave, mostra o banner e guarda a versão externa em backup. Autosave com debounce de 800 ms (300–5000). Exclusão vai para a Lixeira; nunca exclusão permanente silenciosa.
6. **Local-first e silencioso** (P3, AC-24). Nenhuma chamada de rede, telemetria, conta, login, CDN, fonte remota ou script de terceiros em runtime. Fontes são as do sistema (Segoe UI Variable, Cascadia Code/Mono). Conteúdo remoto só carrega por ação explícita do usuário (na leitura, imagens externas aparecem como placeholder "Carregar" até o clique).
7. **Wikilink ambíguo nunca é resolvido em silêncio** (AC-09, §6.4). Resolução é NFC + case-insensitive; candidato único vence, caso contrário o status é `ambiguous` e a UI abre o seletor. "Não resolvido" só cria nota conforme a configuração (`sameFolder` por padrão) e nomes inválidos do Windows bloqueiam a criação.
8. **Limites conhecidos** (§6.12, §7.5, AC-18, AC-19). Arquivo: somente leitura acima de 2 MB **ou** 20.000 linhas; acima de 20 MB **ou** 200.000 linhas só abre externo. Índice: no máximo 10.000 arquivos de texto, cada um com até 2 MB e 20.000 linhas; o cache só persiste arquivos com até 256 KB. Pastas iniciadas por `.`, `node_modules` e links simbólicos/junctions ficam fora da árvore, do índice e do refactor.
9. **Versões fixadas** (ADR-02, §9.16). Go 1.27.x; Wails CLI e `go.mod` em `v3.2.x` exato; Node 24 LTS; dependências críticas do npm sem `^` (CodeMirror, unified/remark/rehype, Fluent UI, React). Atualização de versão é mudança deliberada, com reteste de single-instance, menus, diálogos e titlebar no executável real.
10. **Idioma** (§2.3, §5.16). Código e identificadores em inglês. UI, mensagens ao usuário, documentação, issues, PRs e commits (assunto) em pt-BR. Textos de UI ficam em `frontend/src/i18n/pt-BR.ts`, não espalhados em componentes.
11. **Acessibilidade e teclado** (§5.15, P4). Toda ação frequente tem atalho e comando na paleta. Nunca remova foco visível, navegação por teclado ou rótulos acessíveis sem substituto equivalente.

## Fluxo de trabalho: branch + PR

A `main` é protegida por ruleset: **sem push direto, sem force-push, sem apagar a branch, PR obrigatório e histórico linear** (apenas squash ou rebase). Não tente contornar; nem o dono do repositório tem bypass.

1. Pegue uma issue de tarefa (ou uma história, se for o caso) no milestone atual e **atribua-a a você** para evitar trabalho duplicado.
2. Crie a branch a partir da `main` atualizada: `feat/<issue>-<resumo>`, `fix/<issue>-<resumo>`, `docs/<resumo>`, `test/<resumo>`, `chore/<resumo>` ou `spike/<resumo>`. Ex.: `feat/42-editor-cm6`.
3. Commits em [Conventional Commits](https://www.conventionalcommits.org/): tipo em inglês (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `spike`), escopo opcional e assunto em pt-BR no imperativo. Ex.: `feat(editor): adiciona autosave com debounce`.
4. Um PR por foco. Não misture refactor amplo com funcionalidade. Preencha o template, referencie a issue com `Closes #N` (fecha ao fazer merge) ou `Refs #N` e descreva como testou.
5. PRs pequenos e verdes. Merge por **squash** ou **rebase**; merge commit é bloqueado pelo histórico linear. A branch é apagada após o merge (configuração do repositório).
6. Nunca commite segredos, binários de build, `node_modules`, `frontend/dist`, logs ou arquivos gerados. Eles já estão no `.gitignore`.

Enquanto não houver CI (E1), os checks são locais e devem ser registrados no PR. Depois do E1, o pipeline da §9.16 é obrigatório.

## Issues: épicos, histórias e tarefas

O trabalho é acompanhado em três níveis, ligados pela **hierarquia nativa de sub-issues** do GitHub:

| Nível | Label | Identificador | Quando fecha |
| --- | --- | --- | --- |
| **Épico** | `epic` | `E1`…`E11` | Todas as histórias filhas concluídas e os critérios de aceite aplicáveis verificados |
| **História** | `story` | `US-xx` | Todas as tarefas filhas concluídas **e** os critérios de aceite da história verificados |
| **Tarefa** | `task` | — | Código + testes da tarefa entregues, DoD abaixo atendida |

- **Milestones:** `v1.0 — Fundação` (E1–E8), `v1.1 — Edição viva` (E9–E10) e `v1.2 — Alcance` (E11). Epics, histórias e tarefas ficam no milestone da sua fase.
- **Labels:** `epic`, `story`, `task`, `spike` e áreas (`area/files`, `area/editor`, `area/markdown`, `area/index`, `area/ui`, `area/cli`, `area/quality`).
- **Ordem de ataque:** siga as ondas do épico **E1** (spike → scaffold → shell) e destrave os épicos seguintes conforme as dependências indicadas nas histórias. A ordem sugerida dos épicos está no corpo de cada épico e no roadmap da SPEC §10.
- **Histórias da v1.1 e da v1.2** ainda não têm tarefas: crie as tarefas (sub-issues da história) ao começar a história e detalhe-as com o que a SPEC §10 já especifica.
- **Ao terminar uma tarefa:** marque os checkboxes do corpo quando o critério for realmente verificável, feche a issue pelo PR (`Closes #N`) e verifique se a história mãe já pode ser fechada.
- **Lacuna ou contradição na SPEC:** não decida em silêncio. Abra uma issue (label `question` ou `task` em `area/quality`) ou proponha um PR de documentação atualizando `SPEC.md` — e, se a mudança for visual ou de interação, ajuste `prototipo.html` e as issues afetadas no mesmo PR ou em issues ligadas.
- **Mudança de escopo:** atualize primeiro a SPEC e as issues (histórias/tarefas) e só depois o código, para o backlog não divergir da realidade.

## Definição de pronto (DoD)

Uma tarefa ou história só está pronta quando:

- Os critérios de aceite da issue estão atendidos e, quando citam um `AC-xx` da SPEC (§3.5), o comportamento foi verificado por teste ou manualmente (Apêndice B).
- Há testes automatizados na camada certa: Go (`go test`, tabelas, fuzz para caminhos/normalização), Vitest/fast-check (resolução de links, refactor, índice), Playwright para fluxos de UI e, quando aplicável, benchmark (`npm run bench:index`).
- Os checks passam sem warnings novos: `go vet ./...`, `golangci-lint run`, `go test ./...`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (a partir do E1) e o CI está verde.
- Mudanças que tocam Wails, janela, CLI, single-instance, titlebar/Mica, diálogos nativos ou watcher passaram por **smoke test no executável real** no Windows 11 — `vite dev` não basta (R1–R3).
- Nada de rede, nada gravado na pasta do usuário e nenhum `dangerouslySetInnerHTML` foram introduzidos (AC-05, AC-24, §6.9).
- Acessibilidade preservada: foco visível, navegação por teclado, rótulos e contraste.
- Documentação atualizada: `README.md`, `AGENTS.md`, `SPEC.md` ou textos de UI quando o comportamento mudar; checklist do Apêndice B (itens ★) conferido quando o PR fizer parte de um marco de release.

## Mapa rápido da SPEC

| Você precisa de… | Leia |
| --- | --- |
| Visão, princípios, glossário | §1 |
| Stack, ADRs, alternativas, premissas | §2 |
| Escopo v1.0/v1.1/v1.2 e critérios de aceite `AC-01`…`AC-24` | §3 |
| Regras de abertura, pasta vs. arquivo único, sessão, tipos de arquivo, onde o Tomo grava | §4 |
| Layout, abas, árvore, painéis, editor, leitura, status, quick switcher, paleta, busca, menus, configurações, atalhos, erros, acessibilidade, textos, tokens, comandos | §5 |
| Pipeline Markdown, sintaxe, wikilinks, resolução, criação, histórico, rename/refactor, tags, segurança, índice, cache, limites, busca | §6 |
| Codificação/EOL/BOM, autosave, escrita atômica, conflitos, watcher, limites, operações de arquivo | §7 |
| CLI, exemplos, single-instance, console no Windows, boot/shutdown, associações, empacotamento, códigos de saída | §8 |
| Componentes, estrutura de repositório, ownership, contratos Go, eventos, stores, worker, assets locais, `config.json`, `sessions.json`, cache, logs, RNFs, segurança, testes, CI | §9 |
| Roadmap pós-v1.0 | §10 |
| Riscos e decisões em aberto | §11 e §12 |
| Checklist manual de aceite | Apêndice B |

## Armadilhas conhecidas

- **Wails v3 é recente.** Recursos usados precisam de smoke test no executável real: single-instance com args e `cwd`, `AttachConsole` para `--help`/`--version`, titlebar customizada com Mica e Snap Layouts, arrastar-e-soltar, `tomo-local://` (Spike 0, §9.15). Falha crítica tem plano B registrado na SPEC.
- **Caminhos no Windows.** Normalização NFC + case-insensitive, nomes reservados (`CON`, `NUL`, `COM1`…), ponto/espaço no final, caminhos longos (`\\?\`), locks. Use o módulo único de normalização/validação — não reimplemente regras em componentes.
- **Watcher.** Coalescência de 200 ms, supressão de eco por hash (3 s) e single-flight por caminho. Escritas do próprio app (autosave, refactor) não podem virar eventos que disparam nova escrita.
- **Worker "core".** Toda resposta e evento carrega `generation`/`rootKey`; resultado obsoleto é descartado. O worker é reiniciado a cada troca de workspace.
- **CM6 + IME pt-BR.** Não intercepte composição; nunca crie transação durante composição. Live Preview só na v1.1, em etapas (A/B), com a linha em composição sempre em fonte crua.
- **`data-source-line`** é o contrato entre leitura, outline, busca e preview dividido. Não o remova ao mexer no render.
- **Dados em `%APPDATA%\Tomo`.** `config.json`, `sessions.json`, `index\<rootHash>.json`, `logs\tomo.log`, `backups\conflicts\`. Nunca na pasta do usuário.

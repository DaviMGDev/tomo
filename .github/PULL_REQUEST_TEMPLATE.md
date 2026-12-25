## O que mudou

<!-- Resumo curto e direto do que este PR entrega. -->

## Issue

Closes #<!-- número da tarefa ou história -->

## Como testar

<!-- Passos ou comandos. Cite `tomo-server` no navegador (Etapa 1) e/ou o executável Wails real quando tocar camada desktop (Etapa 2). -->

## Checklist

- [ ] O escopo está restrito à issue — sem mudanças não relacionadas
- [ ] Critérios de aceite da issue atendidos (e `AC-xx` citados verificados)
- [ ] `SPEC.md` atualizado se alguma decisão de produto, UX ou arquitetura mudou
- [ ] Testes adicionados ou atualizados
- [ ] Checks locais passando: `go vet ./...`, `golangci-lint run`, `go test ./...`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `go build ./cmd/tomo-server` (a partir do E1)
- [ ] Smoke test no `tomo-server` real no navegador (Etapa 1) e/ou no executável Wails real quando o PR toca janela, CLI, single-instance, titlebar/Mica, integração GTK/Qt ou watcher desktop (Etapa 2)
- [ ] Sem chamadas de rede externas (servidor local restrito a `127.0.0.1` autenticado), sem gravação na pasta do usuário e sem `dangerouslySetInnerHTML`
- [ ] Acessibilidade e tokens semânticos de tema (`tomo`/Fluent/GTK/Qt) preservados (teclado, foco visível, rótulos, contraste WCAG AA)
- [ ] Comprovações visuais incluídas no relatório de desenvolvimento / PR quando houver mudança de UI, layout, temas ou renderização (embutidas em Markdown no Antigravity)

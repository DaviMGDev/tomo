## O que mudou

<!-- Resumo curto e direto do que este PR entrega. -->

## Issue

Closes #<!-- número da tarefa ou história -->

## Como testar

<!-- Passos ou comandos. Cite o executável real quando tocar em Wails, janela, CLI ou watcher. -->

## Checklist

- [ ] O escopo está restrito à issue — sem mudanças não relacionadas
- [ ] Critérios de aceite da issue atendidos (e `AC-xx` citados verificados)
- [ ] `SPEC.md` atualizado se alguma decisão de produto, UX ou arquitetura mudou
- [ ] Testes adicionados ou atualizados
- [ ] Checks locais passando: `go vet ./...`, `golangci-lint run`, `go test ./...`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (a partir do E1)
- [ ] Smoke test no executável real quando o PR toca Wails, janela, CLI, single-instance, titlebar ou watcher
- [ ] Sem chamadas de rede novas, sem gravação na pasta do usuário e sem `dangerouslySetInnerHTML`
- [ ] Acessibilidade preservada (teclado, foco visível, rótulos, contraste)

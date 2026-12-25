// Package cli parses command-line arguments purely using the standard library (SPEC §8.1).
package cli

import (
	"fmt"
	"runtime"
	"strconv"
	"strings"

	"github.com/DaviMGDev/tomo/internal/brand"
)

// ServerConfig holds parsed options for tomo-server (Stage 1).
type ServerConfig struct {
	Port        int
	NoOpen      bool
	ShowHelp    bool
	ShowVersion bool
	Paths       []string
}

// ParseServerArgs parses arguments (without argv[0]) for tomo-server.
// Options are accepted only before the first positional path, unless separated by "--".
func ParseServerArgs(args []string) (ServerConfig, error) {
	cfg := ServerConfig{Port: 0}
	optionsEnded := false

	for i := 0; i < len(args); i++ {
		arg := args[i]

		if optionsEnded {
			cfg.Paths = append(cfg.Paths, arg)
			continue
		}

		if arg == "--" {
			optionsEnded = true
			continue
		}

		if arg == "-" {
			if len(cfg.Paths) > 0 {
				return ServerConfig{}, fmt.Errorf("opções devem vir antes dos caminhos (use '--' antes de nomes iniciados por '-'): %s", arg)
			}
			return ServerConfig{}, fmt.Errorf("opção inválida: %s (leitura via stdin não é suportada na v1.0)", arg)
		}

		if strings.HasPrefix(arg, "-") {
			if len(cfg.Paths) > 0 {
				return ServerConfig{}, fmt.Errorf("opções devem vir antes dos caminhos (use '--' antes de nomes iniciados por '-'): %s", arg)
			}

			switch {
			case arg == "-h" || arg == "--help":
				cfg.ShowHelp = true
			case arg == "-v" || arg == "--version":
				cfg.ShowVersion = true
			case arg == "--no-open":
				cfg.NoOpen = true
			case arg == "--port":
				if i+1 >= len(args) {
					return ServerConfig{}, fmt.Errorf("opção --port exige um número de porta")
				}
				i++
				port, err := parsePort(args[i])
				if err != nil {
					return ServerConfig{}, err
				}
				cfg.Port = port
			case strings.HasPrefix(arg, "--port="):
				port, err := parsePort(strings.TrimPrefix(arg, "--port="))
				if err != nil {
					return ServerConfig{}, err
				}
				cfg.Port = port
			default:
				return ServerConfig{}, fmt.Errorf("opção inválida: %s", arg)
			}
			continue
		}

		cfg.Paths = append(cfg.Paths, arg)
	}

	return cfg, nil
}

func parsePort(raw string) (int, error) {
	if raw == "" {
		return 0, fmt.Errorf("porta inválida: %s (use um número entre 0 e 65535)", raw)
	}
	for _, r := range raw {
		if r < '0' || r > '9' {
			return 0, fmt.Errorf("porta inválida: %s (use um número entre 0 e 65535)", raw)
		}
	}
	port, err := strconv.Atoi(raw)
	if err != nil || port < 0 || port > 65535 {
		return 0, fmt.Errorf("porta inválida: %s (use um número entre 0 e 65535)", raw)
	}
	return port, nil
}

// ServerHelpText returns the pt-BR usage guide for tomo-server (SPEC §8.1, §8.4).
func ServerHelpText() string {
	return fmt.Sprintf(`Uso: %s [opções] [caminhos...]

Inicia o servidor local do %s em loopback (127.0.0.1) autenticado por token efêmero
para uso em navegador moderno (Etapa 1).

Opções:
  --port N       Porta TCP local em 127.0.0.1 (0 = porta livre automática)
  --no-open      Não abre o navegador automaticamente; imprime a URL no terminal
  -h, --help     Exibe esta ajuda e encerra (código 0)
  -v, --version  Exibe a versão e encerra (código 0)
  --             Encerra as opções; os argumentos seguintes são tratados como caminhos

Exemplos:
  %s --no-open ./caderno
  %s --port 43123 ./nota.md
`, brand.ServerBinary, brand.Name, brand.ServerBinary, brand.ServerBinary)
}

// ServerShortUsage returns a brief usage reminder for exit code 2 errors.
func ServerShortUsage() string {
	return fmt.Sprintf("Use '%s --help' para ver as opções disponíveis.\n", brand.ServerBinary)
}

// FormatVersion formats the version output matching SPEC §8.1.
func FormatVersion(binary, version, commit, buildDate string) string {
	if version == "" {
		version = "dev"
	}
	if commit == "" {
		commit = "unknown"
	}
	if buildDate == "" {
		buildDate = "unknown"
	}
	return fmt.Sprintf("%s %s (%s, %s) %s/%s", binary, version, commit, buildDate, runtime.GOOS, runtime.GOARCH)
}

package cli

import (
	"reflect"
	"strings"
	"testing"
)

func TestParseServerArgs(t *testing.T) {
	tests := []struct {
		name    string
		args    []string
		want    ServerConfig
		wantErr bool
	}{
		{
			name: "empty defaults",
			args: nil,
			want: ServerConfig{Port: 0},
		},
		{
			name: "port space and no-open with paths",
			args: []string{"--port", "8765", "--no-open", "./caderno", "nota.md"},
			want: ServerConfig{Port: 8765, NoOpen: true, Paths: []string{"./caderno", "nota.md"}},
		},
		{
			name: "port equals",
			args: []string{"--port=0", "--", "-comeca-com-hifen.md"},
			want: ServerConfig{Port: 0, Paths: []string{"-comeca-com-hifen.md"}},
		},
		{
			name: "help",
			args: []string{"--help"},
			want: ServerConfig{ShowHelp: true},
		},
		{
			name: "version short",
			args: []string{"-v"},
			want: ServerConfig{ShowVersion: true},
		},
		{
			name:    "unknown flag",
			args:    []string{"--desconhecida"},
			wantErr: true,
		},
		{
			name:    "option after path without double dash",
			args:    []string{"./caderno", "--no-open"},
			wantErr: true,
		},
		{
			name:    "missing port value",
			args:    []string{"--port"},
			wantErr: true,
		},
		{
			name:    "port out of range",
			args:    []string{"--port", "70000"},
			wantErr: true,
		},
		{
			name:    "negative port",
			args:    []string{"--port=-1"},
			wantErr: true,
		},
		{
			name:    "plus sign port",
			args:    []string{"--port", "+80"},
			wantErr: true,
		},
		{
			name:    "isolated dash stdin rejected",
			args:    []string{"-"},
			wantErr: true,
		},
		{
			name:    "help after path rejected",
			args:    []string{"./caderno", "-h"},
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := ParseServerArgs(tc.args)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %+v", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("got %+v, want %+v", got, tc.want)
			}
		})
	}

	if !strings.Contains(ServerHelpText(), "127.0.0.1") {
		t.Fatal("help text must mention loopback bind 127.0.0.1")
	}
	if !strings.Contains(FormatVersion("tomo-server", "0.1.0", "abc", "2026-12-25"), "tomo-server 0.1.0 (abc, 2026-12-25)") {
		t.Fatal("unexpected version format")
	}
}

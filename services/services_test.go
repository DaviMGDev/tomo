package services

import (
	"sync"
	"testing"
	"time"

	"github.com/DaviMGDev/tomo/internal/platform"
	"github.com/DaviMGDev/tomo/internal/theme"
	"github.com/DaviMGDev/tomo/internal/workspace"
)

func TestAppService(t *testing.T) {
	svc := NewAppService(AppOptions{
		Version:     "0.1.0",
		Commit:      "abc123",
		BuildDate:   "2026-12-25",
		RuntimeMode: RuntimeWeb,
		Capabilities: Capabilities{
			WindowControls: false,
			NativeDialogs:  false,
		},
		Dirs: platform.AppDirs{
			DataDir:  "/tmp/data",
			CacheDir: "/tmp/cache",
		},
		PendingOpens: []workspace.OpenPlan{
			{
				Groups: []workspace.OpenGroup{
					{Mode: workspace.ModeFolder, RootAbs: "/tmp/notes", RootKey: "/tmp/notes", Files: []string{}, FromDir: true},
				},
				Winner:   0,
				Ignored:  []workspace.IgnoredEntry{},
				Warnings: []string{},
			},
		},
		ThemeDetect: func() theme.SystemTheme {
			return theme.SystemTheme{
				ColorScheme:    theme.ColorSchemeDark,
				SuggestedStyle: theme.StyleGTK,
			}
		},
	})

	boot := svc.Bootstrap()
	if !boot.OK {
		t.Fatalf("Bootstrap failed: %+v", boot.Error)
	}
	if boot.Value.Version != "0.1.0" || boot.Value.Runtime != RuntimeWeb || boot.Value.SystemTheme.SuggestedStyle != theme.StyleGTK {
		t.Fatalf("unexpected bootstrap value: %+v", boot.Value)
	}
	if len(boot.Value.PendingOpens) != 1 || len(boot.Value.PendingOpens[0].Groups) != 1 || boot.Value.PendingOpens[0].Groups[0].RootAbs != "/tmp/notes" {
		t.Fatalf("unexpected pendingOpens: %+v", boot.Value.PendingOpens)
	}
	// Mutating returned slice must not mutate service state.
	boot.Value.PendingOpens[0].Groups[0].RootAbs = "mutated"
	boot2 := svc.Bootstrap()
	if boot2.Value.PendingOpens[0].Groups[0].RootAbs != "/tmp/notes" {
		t.Fatal("Bootstrap leaked mutable pendingOpens slice")
	}

	if svc.IsReady() {
		t.Fatal("expected IsReady=false before Ready()")
	}
	if res := svc.Ready(); !res.OK {
		t.Fatalf("Ready failed: %+v", res.Error)
	}
	if !svc.IsReady() {
		t.Fatal("expected IsReady=true after Ready()")
	}

	th := svc.GetSystemTheme()
	if !th.OK || th.Value.ColorScheme != theme.ColorSchemeDark {
		t.Fatalf("unexpected GetSystemTheme: %+v", th)
	}
	bi := svc.GetBuildInfo()
	if !bi.OK || bi.Value.Commit != "abc123" || bi.Value.Name != "Tomo" {
		t.Fatalf("unexpected GetBuildInfo: %+v", bi)
	}
}

func TestEventBus(t *testing.T) {
	bus := NewEventBus()
	_, ch1, unsub1 := bus.Subscribe(4)
	_, ch2, unsub2 := bus.Subscribe(1)
	defer unsub2()

	if bus.SubscriberCount() != 2 {
		t.Fatalf("SubscriberCount = %d, want 2", bus.SubscriberCount())
	}

	bus.Publish(Event{Name: "fs:changed", Payload: "one", Generation: 1})
	// Second publish overflows ch2 (size 1) without blocking and increments dropped metric.
	bus.Publish(Event{Name: "fs:changed", Payload: "two", Generation: 1})
	if bus.DroppedCount() != 1 {
		t.Fatalf("DroppedCount = %d, want 1", bus.DroppedCount())
	}

	select {
	case ev := <-ch1:
		if ev.Name != "fs:changed" || ev.Payload != "one" || ev.Timestamp == 0 {
			t.Fatalf("unexpected event on ch1: %+v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for ch1")
	}

	// Unsubscribing twice must be safe and close channel.
	unsub1()
	unsub1()
	if bus.SubscriberCount() != 1 {
		t.Fatalf("SubscriberCount after unsub = %d, want 1", bus.SubscriberCount())
	}

	// Concurrent publish/subscribe sanity under -race.
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _, u := bus.Subscribe(2)
			bus.Publish(Event{Name: "ping", Payload: "ok"})
			u()
		}()
	}
	wg.Wait()
	// Drain ch2.
	<-ch2
}

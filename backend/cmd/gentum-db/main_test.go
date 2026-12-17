package main

import (
	"bytes"
	"strings"
	"testing"
)

func TestUsageAndInvalidArguments(t *testing.T) {
	for _, command := range []string{"backup", "restore"} {
		var out bytes.Buffer
		if err := run([]string{command, "--help"}, &out); err != nil || !strings.Contains(out.String(), command) {
			t.Fatalf("help for %s: %v", command, err)
		}
		for _, args := range [][]string{{command}, {command, "a", "b"}, {command, "--invalid", "a"}} {
			if run(args, &out) == nil {
				t.Fatalf("accepted %v", args)
			}
		}
		t.Setenv("GENTUM_DATA_DIR", t.TempDir())
		t.Setenv("GENTUM_POSTGRES_DIR", t.TempDir())
		if err := run([]string{command, "wallet.gentumbak"}, &out); err == nil {
			t.Fatal("empty installation unexpectedly succeeded")
		}
	}
}

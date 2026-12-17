// Command gentum-db provides explicit offline backup and restore tools for the
// local desktop wallet. It never talks over the network or exposes wallet rows.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	"gentum.finance/backend/internal/desktop"
)

func usage(w io.Writer) {
	fmt.Fprint(w, `Usage:
  ./gentum backup  [--data-dir DIR] [--postgres-dir DIR] FILE
  ./gentum restore [--data-dir DIR] [--postgres-dir DIR] FILE

Close Gentum Finance before running a backup or restore. Backups contain
sensitive wallet data and must be kept private and never committed.
Restore only trusted backups. Database definitions execute during restore.
`)
}

func resolveDefaultPostgresDir() string {
	executable, err := os.Executable()
	if err == nil {
		// The development helper builds this command at backend/bin/.
		root := filepath.Dir(filepath.Dir(filepath.Dir(executable)))
		candidate := filepath.Join(root, "desktop", "resources", "postgres")
		if info, statErr := os.Stat(candidate); statErr == nil && info.IsDir() {
			return candidate
		}
	}
	candidate := filepath.Join("desktop", "resources", "postgres")
	if info, statErr := os.Stat(candidate); statErr == nil && info.IsDir() {
		absolute, absErr := filepath.Abs(candidate)
		if absErr == nil {
			return absolute
		}
	}
	return ""
}

func run(args []string, stdout io.Writer) error {
	if len(args) == 0 {
		usage(os.Stderr)
		return errors.New("choose backup or restore")
	}
	command := args[0]
	if command != "backup" && command != "restore" {
		usage(os.Stderr)
		return fmt.Errorf("unknown database command %q", command)
	}
	flags := flag.NewFlagSet("gentum "+command, flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	dataDir := flags.String("data-dir", os.Getenv("GENTUM_DATA_DIR"), "private Gentum application data directory")
	postgresDir := flags.String("postgres-dir", os.Getenv("GENTUM_POSTGRES_DIR"), "bundled PostgreSQL resource directory")
	if err := flags.Parse(args[1:]); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			usage(stdout)
			return nil
		}
		return err
	}
	if flags.NArg() != 1 {
		usage(os.Stderr)
		return fmt.Errorf("choose one backup file path")
	}
	filePath, err := filepath.Abs(flags.Arg(0))
	if err != nil {
		return errors.New("invalid backup file path")
	}
	resolvedDataDir := *dataDir
	if resolvedDataDir == "" {
		resolvedDataDir, err = desktop.DefaultDataDir()
		if err != nil {
			return errors.New("unable to determine the Gentum application data directory; use --data-dir")
		}
	}
	if resolvedDataDir, err = filepath.Abs(resolvedDataDir); err != nil {
		return errors.New("invalid application data directory")
	}
	resolvedPostgresDir := *postgresDir
	if resolvedPostgresDir == "" {
		resolvedPostgresDir = resolveDefaultPostgresDir()
	}
	if resolvedPostgresDir == "" {
		return errors.New("bundled PostgreSQL resources were not found; prepare desktop resources or use --postgres-dir")
	}
	if resolvedPostgresDir, err = filepath.Abs(resolvedPostgresDir); err != nil {
		return errors.New("invalid PostgreSQL resource directory")
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	var manifest desktop.BackupManifest
	switch command {
	case "backup":
		manifest, err = desktop.Backup(ctx, resolvedDataDir, resolvedPostgresDir, filePath)
		if err != nil {
			return err
		}
		fmt.Fprintf(stdout, "Backup written: %s\n", filePath)
	case "restore":
		manifest, err = desktop.Restore(ctx, resolvedDataDir, resolvedPostgresDir, filePath)
		if err != nil {
			return err
		}
		fmt.Fprintf(stdout, "Backup restored: %s\n", resolvedDataDir)
	}
	fmt.Fprintf(stdout, "Schema version: %d\nPostgreSQL major: %d\nDatabases: %d\n", manifest.SchemaVersion, manifest.PostgreSQLMajor, len(manifest.Databases))
	return nil
}

func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "Gentum database command failed:", err)
		os.Exit(1)
	}
}

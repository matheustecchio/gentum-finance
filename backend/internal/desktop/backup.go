package desktop

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"gentum.finance/backend/internal/database"
	"github.com/jackc/pgx/v5"
)

const (
	BackupFormat                 = "gentum-finance-database-backup"
	BackupFormatVersion          = 1
	SupportedPostgresMajor       = 17
	backupManifestEntry          = "manifest.json"
	backupSelectionEntry         = "local/selection"
	maxBackupManifestBytes       = 1024 * 1024
	maxDumpBytes           int64 = 16 << 30
)

// BackupDatabase describes one complete database dump inside a backup archive.
type BackupDatabase struct {
	Name   string `json:"name"`
	Role   string `json:"role"`
	File   string `json:"file"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// BackupSelection records the saved local database selection token without
// exposing its plaintext value in metadata.
type BackupSelection struct {
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}

// BackupManifest records the compatibility information needed before restore.
type BackupManifest struct {
	Format           string               `json:"format"`
	FormatVersion    int                  `json:"formatVersion"`
	Application      string               `json:"application"`
	CreatedAt        string               `json:"createdAt"`
	PostgreSQLMajor  int                  `json:"postgresMajorVersion"`
	SchemaVersion    int                  `json:"schemaVersion"`
	SchemaMigrations []database.Migration `json:"schemaMigrations"`
	Databases        []BackupDatabase     `json:"databases"`
	Selection        *BackupSelection     `json:"selection,omitempty"`
}

type backupArchive struct {
	manifest  BackupManifest
	dir       string
	dumps     map[string]string
	selection string
}

func (a *backupArchive) cleanup() {
	if a != nil && a.dir != "" {
		_ = os.RemoveAll(a.dir)
	}
}

// DefaultDataDir mirrors Tauri's app-local-data directory for the desktop app.
func DefaultDataDir() (string, error) {
	switch runtime.GOOS {
	case "windows":
		base := os.Getenv("LOCALAPPDATA")
		if base == "" {
			var err error
			if base, err = os.UserCacheDir(); err != nil {
				return "", err
			}
		}
		return filepath.Join(base, "com.gentum.finance"), nil
	case "darwin":
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(home, "Library", "Application Support", "com.gentum.finance"), nil
	default:
		if base := os.Getenv("XDG_DATA_HOME"); base != "" {
			return filepath.Join(base, "com.gentum.finance"), nil
		}
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(home, ".local", "share", "com.gentum.finance"), nil
	}
}

func databaseTool(postgresDir, name string) string {
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return filepath.Join(postgresDir, "bin", name)
}

func requireTool(postgresDir, name string) error {
	info, err := os.Stat(databaseTool(postgresDir, name))
	if err != nil || !info.Mode().IsRegular() {
		return fmt.Errorf("bundled PostgreSQL tool %s is missing; prepare desktop resources first", name)
	}
	return nil
}

func commandEnvironment(password string) []string {
	filtered := make([]string, 0, len(os.Environ())+3)
	for _, entry := range os.Environ() {
		name, _, _ := strings.Cut(entry, "=")
		if strings.HasPrefix(strings.ToUpper(name), "PG") {
			continue
		}
		filtered = append(filtered, entry)
	}
	return append(filtered, "PGPASSWORD="+password, "PGCLIENTENCODING=UTF8", "PGCONNECT_TIMEOUT=15")
}

func connectionFlags(conn *pgx.ConnConfig) []string {
	return []string{
		"--host=" + conn.Host,
		"--port=" + strconv.Itoa(int(conn.Port)),
		"--username=" + conn.User,
	}
}

func validDatabaseName(name string) bool {
	if name == "gentum_finance" {
		return true
	}
	if !strings.HasPrefix(name, "gentum_") || len(name) > 63 {
		return false
	}
	for _, c := range name {
		if (c < 'a' || c > 'z') && (c < '0' || c > '9') && c != '_' {
			return false
		}
	}
	return true
}

func validSHA256(value string) bool {
	if len(value) != 64 {
		return false
	}
	for _, c := range value {
		if (c < 'a' || c > 'f') && (c < '0' || c > '9') {
			return false
		}
	}
	return true
}

func validateManifestStructure(manifest BackupManifest) error {
	if manifest.Format != BackupFormat {
		return errors.New("file is not a Gentum Finance database backup")
	}
	if manifest.FormatVersion != BackupFormatVersion {
		return fmt.Errorf("unsupported backup format version %d", manifest.FormatVersion)
	}
	if manifest.Application != "Gentum Finance" {
		return errors.New("backup application metadata is not supported")
	}
	if _, err := time.Parse(time.RFC3339, manifest.CreatedAt); err != nil {
		return errors.New("backup creation time is invalid")
	}
	if manifest.PostgreSQLMajor <= 0 {
		return errors.New("backup PostgreSQL compatibility metadata is missing")
	}
	if len(manifest.SchemaMigrations) == 0 {
		return errors.New("backup schema metadata is missing")
	}
	for i, migration := range manifest.SchemaMigrations {
		if migration.Version != i+1 || !validSHA256(migration.Checksum) {
			return errors.New("backup schema metadata is invalid")
		}
	}
	if manifest.SchemaVersion != manifest.SchemaMigrations[len(manifest.SchemaMigrations)-1].Version {
		return errors.New("backup schema version does not match its migration list")
	}
	if len(manifest.Databases) == 0 {
		return errors.New("backup contains no databases")
	}
	remaining := maxDumpBytes
	seen := map[string]bool{}
	registry := false
	for _, db := range manifest.Databases {
		if !validDatabaseName(db.Name) || seen[db.Name] {
			return errors.New("backup database metadata is invalid")
		}
		if db.Size > remaining {
			return errors.New("backup exceeds the 16 GiB database dump limit")
		}
		remaining -= db.Size
		seen[db.Name] = true
		switch db.Role {
		case "registry":
			if db.Name != "gentum_finance" || registry {
				return errors.New("backup registry metadata is invalid")
			}
			registry = true
		case "ledger":
			if db.Name == "gentum_finance" {
				return errors.New("backup ledger metadata is invalid")
			}
		default:
			return errors.New("backup database role is invalid")
		}
		if db.File != "databases/"+db.Name+".dump" || !validSHA256(db.SHA256) || db.Size <= 0 {
			return errors.New("backup database file metadata is invalid")
		}
	}
	if !registry {
		return errors.New("backup is missing the wallet registry database")
	}
	if manifest.Selection != nil {
		if manifest.Selection.Size != 72 || !validSHA256(manifest.Selection.SHA256) {
			return errors.New("backup selection metadata is invalid")
		}
	}
	return nil
}

func validateManifestCompatibility(manifest BackupManifest) error {
	if manifest.PostgreSQLMajor != SupportedPostgresMajor {
		return fmt.Errorf("backup requires PostgreSQL %d, but this application supports PostgreSQL %d", manifest.PostgreSQLMajor, SupportedPostgresMajor)
	}
	embedded, err := database.SchemaMigrations()
	if err != nil {
		return err
	}
	if len(manifest.SchemaMigrations) > len(embedded) {
		return fmt.Errorf("backup schema version %d is newer than this application supports", manifest.SchemaVersion)
	}
	for i, migration := range manifest.SchemaMigrations {
		want := embedded[i]
		if migration.Version != want.Version || migration.Checksum != want.Checksum {
			return fmt.Errorf("backup schema migration V%d is not compatible with this application", migration.Version)
		}
	}
	return nil
}

func validateAppliedMigrations(applied, embedded []database.Migration) error {
	if len(applied) == 0 {
		return errors.New("no Gentum Finance schema migrations were found in the local database")
	}
	if len(applied) > len(embedded) {
		return errors.New("local database schema is newer than this application supports")
	}
	for i, migration := range applied {
		want := embedded[i]
		if migration.Version != want.Version || migration.Checksum != want.Checksum {
			return fmt.Errorf("local database schema migration V%d does not match this application", migration.Version)
		}
	}
	return nil
}

func readAppliedMigrations(ctx context.Context, pg *Postgres, databaseName string) ([]database.Migration, error) {
	cfg := pg.Config.ConnConfig.Copy()
	cfg.Database = databaseName
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("unable to inspect schema metadata for database %s", databaseName)
	}
	defer conn.Close(context.Background())
	rows, err := conn.Query(ctx, `SELECT version, checksum FROM gentum_schema_migration ORDER BY version`)
	if err != nil {
		return nil, fmt.Errorf("unable to read schema metadata for database %s", databaseName)
	}
	defer rows.Close()
	var result []database.Migration
	for rows.Next() {
		var migration database.Migration
		if err = rows.Scan(&migration.Version, &migration.Checksum); err != nil {
			return nil, fmt.Errorf("unable to read schema metadata for database %s", databaseName)
		}
		result = append(result, migration)
	}
	if err = rows.Err(); err != nil {
		return nil, fmt.Errorf("unable to read schema metadata for database %s", databaseName)
	}
	return result, nil
}

// Backup writes a consistent local PostgreSQL backup archive containing every
// wallet database to outputPath. The application must not be using dataDir.
func Backup(ctx context.Context, dataDir, postgresDir, outputPath string) (BackupManifest, error) {
	var empty BackupManifest
	if !filepath.IsAbs(dataDir) || !filepath.IsAbs(postgresDir) || !filepath.IsAbs(outputPath) {
		return empty, errors.New("absolute data, PostgreSQL and output paths are required")
	}
	clusterVersion := filepath.Join(dataDir, "postgres-17", "PG_VERSION")
	rawVersion, err := os.ReadFile(clusterVersion)
	if os.IsNotExist(err) {
		return empty, errors.New("no Gentum Finance wallet data directory was found")
	}
	if err != nil || strings.TrimSpace(string(rawVersion)) != strconv.Itoa(SupportedPostgresMajor) {
		return empty, errors.New("no supported Gentum Finance PostgreSQL data directory was found")
	}
	if err = requireTool(postgresDir, "pg_dump"); err != nil {
		return empty, err
	}
	if info, statErr := os.Lstat(outputPath); statErr == nil {
		if info.IsDir() {
			return empty, errors.New("backup output path must be a file")
		}
		return empty, errors.New("backup output file already exists; choose a new local file")
	} else if !os.IsNotExist(statErr) {
		return empty, errors.New("unable to inspect backup output path")
	}
	if parent := filepath.Dir(outputPath); parent != "" {
		if info, statErr := os.Stat(parent); statErr != nil || !info.IsDir() {
			return empty, errors.New("backup output folder does not exist")
		}
	}

	pg, err := StartPostgres(ctx, dataDir, postgresDir)
	if err != nil {
		return empty, err
	}
	defer pg.Close()

	tempDir, err := os.MkdirTemp("", "gentum-backup-*")
	if err != nil {
		return empty, errors.New("unable to create a private temporary backup directory")
	}
	defer os.RemoveAll(tempDir)

	manifest, files, err := dumpDatabases(ctx, pg, postgresDir, dataDir, tempDir)
	if err != nil {
		return empty, err
	}
	if err = writeBackupArchive(outputPath, manifest, files); err != nil {
		return empty, err
	}
	return manifest, nil
}

func dumpDatabases(ctx context.Context, pg *Postgres, postgresDir, dataDir, tempDir string) (BackupManifest, map[string]string, error) {
	var manifest BackupManifest
	var major int
	if err := pg.Provision.QueryRow(ctx, `SELECT current_setting('server_version_num')::int / 10000`).Scan(&major); err != nil {
		return manifest, nil, errors.New("unable to read local PostgreSQL version")
	}
	if major != SupportedPostgresMajor {
		return manifest, nil, fmt.Errorf("unsupported local PostgreSQL version %d", major)
	}
	var schemaReady bool
	if err := pg.Provision.QueryRow(ctx, `SELECT to_regclass('gentum_schema_migration') IS NOT NULL`).Scan(&schemaReady); err != nil {
		return manifest, nil, errors.New("unable to inspect local wallet schema")
	}
	if !schemaReady {
		return manifest, nil, errors.New("no initialized Gentum Finance wallet was found in this data directory")
	}
	embedded, err := database.SchemaMigrations()
	if err != nil {
		return manifest, nil, err
	}
	registryMigrations, err := readAppliedMigrations(ctx, pg, "gentum_finance")
	if err != nil {
		return manifest, nil, err
	}
	if err = validateAppliedMigrations(registryMigrations, embedded); err != nil {
		return manifest, nil, err
	}

	rows, err := pg.Provision.Query(ctx, `SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate AND datname <> 'postgres' ORDER BY datname`)
	if err != nil {
		return manifest, nil, errors.New("unable to list local wallet databases")
	}
	var names []string
	for rows.Next() {
		var name string
		if err = rows.Scan(&name); err != nil {
			rows.Close()
			return manifest, nil, errors.New("unable to list local wallet databases")
		}
		if !validDatabaseName(name) {
			rows.Close()
			return manifest, nil, fmt.Errorf("unexpected database %q in the local PostgreSQL cluster", name)
		}
		names = append(names, name)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return manifest, nil, errors.New("unable to list local wallet databases")
	}
	if !slices.Contains(names, "gentum_finance") {
		return manifest, nil, errors.New("the wallet registry database is missing")
	}
	slices.Sort(names)
	ordered := []string{"gentum_finance"}
	for _, name := range names {
		if name != "gentum_finance" {
			ordered = append(ordered, name)
		}
	}
	registryRows, err := pg.Provision.Query(ctx, `SELECT physical_name FROM local_database ORDER BY physical_name`)
	if err != nil {
		return manifest, nil, errors.New("unable to read the local wallet registry")
	}
	for registryRows.Next() {
		var physical string
		if err = registryRows.Scan(&physical); err != nil {
			registryRows.Close()
			return manifest, nil, errors.New("unable to read the local wallet registry")
		}
		if !validDatabaseName(physical) || !slices.Contains(names, physical) {
			registryRows.Close()
			return manifest, nil, fmt.Errorf("wallet registry references a missing database %q", physical)
		}
	}
	registryRows.Close()
	if err = registryRows.Err(); err != nil {
		return manifest, nil, errors.New("unable to read the local wallet registry")
	}

	files := map[string]string{}
	manifest = BackupManifest{
		Format:           BackupFormat,
		FormatVersion:    BackupFormatVersion,
		Application:      "Gentum Finance",
		CreatedAt:        time.Now().UTC().Format(time.RFC3339),
		PostgreSQLMajor:  major,
		SchemaVersion:    registryMigrations[len(registryMigrations)-1].Version,
		SchemaMigrations: registryMigrations,
	}
	for _, name := range ordered {
		if name != "gentum_finance" {
			applied, readErr := readAppliedMigrations(ctx, pg, name)
			if readErr != nil {
				return manifest, nil, readErr
			}
			if !slices.Equal(applied, registryMigrations) {
				return manifest, nil, fmt.Errorf("database %s schema migration history does not match the wallet registry", name)
			}
		}
		dumpPath := filepath.Join(tempDir, name+".dump")
		record, dumpErr := dumpDatabase(ctx, pg, postgresDir, name, dumpPath)
		if dumpErr != nil {
			return manifest, nil, dumpErr
		}
		manifest.Databases = append(manifest.Databases, record)
		files[record.File] = dumpPath
	}

	selectionPath := filepath.Join(dataDir, "selection")
	rawSelection, readErr := os.ReadFile(selectionPath)
	if readErr == nil {
		if !selectionShape.Match(rawSelection) {
			return manifest, nil, errors.New("the saved local database selection is invalid")
		}
		hash := sha256.Sum256(rawSelection)
		var selectionExists bool
		if err := pg.Provision.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM local_database_selection WHERE token_hash=$1)`, hex.EncodeToString(hash[:])).Scan(&selectionExists); err != nil {
			return manifest, nil, errors.New("unable to verify the saved local database selection")
		}
		if !selectionExists {
			return manifest, nil, errors.New("the saved local database selection does not match the wallet registry")
		}
		manifest.Selection = &BackupSelection{
			SHA256: hex.EncodeToString(hash[:]),
			Size:   int64(len(rawSelection)),
		}
		files[backupSelectionEntry] = selectionPath
	} else if !os.IsNotExist(readErr) {
		return manifest, nil, errors.New("unable to read the saved local database selection")
	}
	return manifest, files, nil
}

func dumpDatabase(ctx context.Context, pg *Postgres, postgresDir, name, dumpPath string) (BackupDatabase, error) {
	var record BackupDatabase
	conn := pg.Config.ConnConfig
	args := append([]string{"--no-owner", "--no-privileges", "--format=custom", "--compress=0", "--encoding=UTF8"}, connectionFlags(conn)...)
	args = append(args, "--dbname="+name)
	cmd := exec.CommandContext(ctx, databaseTool(postgresDir, "pg_dump"), args...)
	cmd.Env = commandEnvironment(conn.Password)
	file, err := os.OpenFile(dumpPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return record, fmt.Errorf("unable to create temporary dump for database %s", name)
	}

	cmd.Stdout = file

	runErr := cmd.Run()
	closeErr := file.Close()
	if runErr != nil {
		return record, fmt.Errorf("pg_dump failed for database %s: %w", name, runErr)
	}
	if closeErr != nil {
		return record, fmt.Errorf("unable to finish writing dump for database %s", name)
	}
	hash, size, err := fileDigest(dumpPath)
	if err != nil {
		return record, fmt.Errorf("unable to read temporary dump for database %s", name)
	}
	role := "ledger"
	if name == "gentum_finance" {
		role = "registry"
	}
	record = BackupDatabase{
		Name:   name,
		Role:   role,
		File:   "databases/" + name + ".dump",
		SHA256: hash,
		Size:   size,
	}
	return record, nil
}

func fileDigest(filename string) (string, int64, error) {
	file, err := os.Open(filename)
	if err != nil {
		return "", 0, err
	}
	defer file.Close()
	hasher := sha256.New()
	size, err := io.Copy(hasher, file)
	if err != nil {
		return "", 0, err
	}
	return hex.EncodeToString(hasher.Sum(nil)), size, nil
}

func writeBackupArchive(outputPath string, manifest BackupManifest, files map[string]string) error {
	if err := validateManifestStructure(manifest); err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(outputPath), ".gentum-backup-*")
	if err != nil {
		return fmt.Errorf("unable to create backup file: %w", err)
	}
	defer os.Remove(file.Name())
	defer file.Close()
	gz := gzip.NewWriter(file)
	tw := tar.NewWriter(gz)
	manifestBytes, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	manifestBytes = append(manifestBytes, '\n')
	if len(manifestBytes) > maxBackupManifestBytes {
		return errors.New("backup manifest is too large")
	}
	if err = writeTarFile(tw, backupManifestEntry, bytes.NewReader(manifestBytes), int64(len(manifestBytes))); err != nil {
		return err
	}
	for _, db := range manifest.Databases {
		source, openErr := os.Open(files[db.File])
		if openErr != nil {
			return errors.New("unable to read a temporary wallet dump")
		}
		writeErr := writeTarFile(tw, db.File, source, db.Size)
		_ = source.Close()
		if writeErr != nil {
			return writeErr
		}
	}
	if manifest.Selection != nil {
		source, openErr := os.Open(files[backupSelectionEntry])
		if openErr != nil {
			return errors.New("unable to read the saved database selection")
		}
		writeErr := writeTarFile(tw, backupSelectionEntry, source, manifest.Selection.Size)
		_ = source.Close()
		if writeErr != nil {
			return writeErr
		}
	}
	if err = tw.Close(); err != nil {
		return errors.New("unable to finish writing backup archive")
	}
	if err = gz.Close(); err != nil {
		return errors.New("unable to finish compressing backup archive")
	}
	if err = file.Sync(); err != nil {
		return errors.New("unable to save backup archive")
	}
	if err = file.Close(); err != nil {
		return errors.New("unable to save backup archive")
	}
	return renameExclusive(file.Name(), outputPath)
}

func writeTarFile(tw *tar.Writer, name string, source io.Reader, size int64) error {
	header := &tar.Header{Name: name, Mode: 0600, Size: size, Typeflag: tar.TypeReg, ModTime: time.Unix(0, 0).UTC()}
	if err := tw.WriteHeader(header); err != nil {
		return errors.New("unable to write backup archive")
	}
	written, err := io.Copy(tw, source)
	if err != nil || written != size {
		return errors.New("unable to write backup archive")
	}
	return nil
}

func inspectBackup(inputPath string) (*backupArchive, error) {
	file, err := os.Open(inputPath)
	if err != nil {
		return nil, errors.New("unable to open backup file")
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return nil, errors.New("backup input must be a regular file")
	}
	gz, err := gzip.NewReader(file)
	if err != nil {
		return nil, errors.New("backup file is not a valid compressed Gentum archive")
	}
	defer gz.Close()
	tr := tar.NewReader(io.LimitReader(gz, maxDumpBytes+8<<20))

	header, err := tr.Next()
	if err != nil || header.Name != backupManifestEntry || (header.Typeflag != tar.TypeReg && header.Typeflag != tar.TypeRegA) {
		return nil, errors.New("backup manifest is missing or invalid")
	}
	if header.Size < 0 || header.Size > maxBackupManifestBytes {
		return nil, errors.New("backup manifest is too large")
	}
	raw, err := io.ReadAll(io.LimitReader(tr, maxBackupManifestBytes+1))
	if err != nil || len(raw) > maxBackupManifestBytes {
		return nil, errors.New("backup manifest could not be read")
	}
	var manifest BackupManifest
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(&manifest); err != nil {
		return nil, errors.New("backup manifest is invalid")
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return nil, errors.New("backup manifest contains unexpected trailing data")
	}
	if err = validateManifestStructure(manifest); err != nil {
		return nil, err
	}

	dir, err := os.MkdirTemp("", "gentum-restore-*")
	if err != nil {
		return nil, errors.New("unable to create a private temporary restore directory")
	}
	archive := &backupArchive{manifest: manifest, dir: dir, dumps: map[string]string{}}
	ok := false
	defer func() {
		if !ok {
			archive.cleanup()
		}
	}()
	type expectedFile struct {
		outputName string
		sha256     string
		size       int64
	}
	expected := map[string]expectedFile{}
	for i, db := range manifest.Databases {
		expected[db.File] = expectedFile{outputName: "database-" + strconv.Itoa(i) + ".dump", sha256: db.SHA256, size: db.Size}
	}
	if manifest.Selection != nil {
		expected[backupSelectionEntry] = expectedFile{outputName: "selection", sha256: manifest.Selection.SHA256, size: manifest.Selection.Size}
	}
	seen := map[string]bool{}
	for {
		header, err = tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, errors.New("backup archive is corrupt")
		}
		item, exists := expected[header.Name]
		if !exists || seen[header.Name] || (header.Typeflag != tar.TypeReg && header.Typeflag != tar.TypeRegA) {
			return nil, errors.New("backup archive contains an unexpected entry")
		}
		if header.Size != item.size {
			return nil, errors.New("backup archive entry size does not match its manifest")
		}
		seen[header.Name] = true
		outputPath := filepath.Join(dir, item.outputName)
		output, openErr := os.OpenFile(outputPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if openErr != nil {
			return nil, errors.New("unable to prepare temporary restore files")
		}
		hasher := sha256.New()
		written, copyErr := io.Copy(io.MultiWriter(output, hasher), io.LimitReader(tr, item.size+1))
		closeErr := output.Close()
		if copyErr != nil || closeErr != nil || written != item.size {
			return nil, errors.New("backup archive entry could not be read")
		}
		if hex.EncodeToString(hasher.Sum(nil)) != item.sha256 {
			return nil, fmt.Errorf("backup checksum mismatch for %s", header.Name)
		}
		if header.Name == backupSelectionEntry {
			archive.selection = outputPath
		} else {
			for _, db := range manifest.Databases {
				if db.File == header.Name {
					archive.dumps[db.Name] = outputPath
					break
				}
			}
		}
	}
	if n, err := io.Copy(io.Discard, io.LimitReader(gz, 1)); n != 0 || err != nil {
		return nil, errors.New("backup archive is corrupt")
	}
	if len(seen) != len(expected) {
		return nil, errors.New("backup archive is missing one or more database files")
	}
	if manifest.Selection != nil {
		rawSelection, readErr := os.ReadFile(archive.selection)
		if readErr != nil || !selectionShape.Match(rawSelection) {
			return nil, errors.New("backup database selection is invalid")
		}
	}
	ok = true
	return archive, nil
}

func requireEmptyDataDir(dataDir string) error {
	info, err := os.Lstat(dataDir)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return errors.New("unable to inspect restore target")
	}
	if info.Mode()&os.ModeSymlink != 0 || !info.IsDir() {
		return errors.New("restore target must be an empty directory")
	}
	entries, err := os.ReadDir(dataDir)
	if err != nil {
		return errors.New("unable to inspect restore target")
	}
	if len(entries) > 0 {
		return errors.New("restore target is not empty; existing data was not modified")
	}
	return nil
}

// Restore validates a backup archive and restores it into an empty data
// directory. Existing wallets or nonempty directories are never replaced.
func Restore(ctx context.Context, dataDir, postgresDir, inputPath string) (BackupManifest, error) {
	var empty BackupManifest
	if !filepath.IsAbs(dataDir) || !filepath.IsAbs(postgresDir) || !filepath.IsAbs(inputPath) {
		return empty, errors.New("absolute data, PostgreSQL and input paths are required")
	}
	if err := requireTool(postgresDir, "pg_restore"); err != nil {
		return empty, err
	}
	archive, err := inspectBackup(inputPath)
	if err != nil {
		return empty, err
	}
	defer archive.cleanup()
	if err = validateManifestCompatibility(archive.manifest); err != nil {
		return empty, err
	}
	if err = requireEmptyDataDir(dataDir); err != nil {
		return empty, err
	}

	nested := false
	var staging string
	if info, statErr := os.Lstat(dataDir); statErr == nil && info.IsDir() {
		// An existing empty target is commonly a mounted volume. Stage inside
		// it so publication never renames across filesystem boundaries.
		nested = true
		staging, err = os.MkdirTemp(dataDir, ".gentum-restore-*")
	} else {
		parent := filepath.Dir(dataDir)
		if err = os.MkdirAll(parent, 0700); err != nil {
			return empty, errors.New("unable to prepare restore target")
		}
		staging, err = os.MkdirTemp(parent, "."+filepath.Base(dataDir)+".restore-*")
	}
	if err != nil {
		return empty, errors.New("unable to prepare a private restore directory")
	}
	if err = os.Chmod(staging, 0700); err != nil {
		_ = os.RemoveAll(staging)
		return empty, errors.New("unable to secure the restore directory")
	}
	published := false
	defer func() {
		if !published {
			_ = os.RemoveAll(staging)
		}
	}()

	pg, err := StartPostgres(ctx, staging, postgresDir)
	if err != nil {
		return empty, err
	}
	restoreErr := restoreInto(ctx, pg, postgresDir, staging, archive)
	pg.Close()
	if restoreErr != nil {
		return empty, restoreErr
	}
	if nested {
		err = publishNestedRestoredData(staging, dataDir)
	} else {
		err = publishRestoredData(staging, dataDir)
	}
	if err != nil {
		return empty, err
	}
	published = true
	return archive.manifest, nil
}

func restoreInto(ctx context.Context, pg *Postgres, postgresDir, dataDir string, archive *backupArchive) error {
	manifest := archive.manifest
	var major int
	if err := pg.Provision.QueryRow(ctx, `SELECT current_setting('server_version_num')::int / 10000`).Scan(&major); err != nil || major != manifest.PostgreSQLMajor {
		return errors.New("the bundled PostgreSQL version does not match the backup compatibility requirements")
	}
	runtimeRole := pg.Config.ConnConfig.User
	for _, db := range manifest.Databases {
		dumpPath, exists := archive.dumps[db.Name]
		if !exists {
			return fmt.Errorf("backup is missing database %s", db.Name)
		}
		if db.Role == "registry" {
			var exists bool
			if err := pg.Provision.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)`, db.Name).Scan(&exists); err != nil || !exists {
				return errors.New("the fresh restore cluster is missing its registry database")
			}
		} else {
			var exists bool
			if err := pg.Provision.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)`, db.Name).Scan(&exists); err != nil {
				return errors.New("unable to inspect the restore target database")
			}
			if exists {
				return fmt.Errorf("restore target already contains database %s", db.Name)
			}
			sql := `CREATE DATABASE ` + pgx.Identifier{db.Name}.Sanitize() + ` OWNER ` + pgx.Identifier{runtimeRole}.Sanitize()
			if _, err := pg.Provision.Exec(ctx, sql); err != nil {
				return fmt.Errorf("unable to create restored database %s", db.Name)
			}
		}
		if err := restoreDatabase(ctx, pg, postgresDir, db.Name, dumpPath); err != nil {
			return err
		}
	}
	restoredNames := map[string]bool{}
	for _, db := range manifest.Databases {
		applied, err := readAppliedMigrations(ctx, pg, db.Name)
		if err != nil {
			return err
		}
		if !slices.Equal(applied, manifest.SchemaMigrations) {
			return fmt.Errorf("restored schema for %s does not match the backup manifest", db.Name)
		}
		restoredNames[db.Name] = true
	}
	referenced, err := registryPhysicalNames(ctx, pg)
	if err != nil {
		return err
	}
	for _, name := range referenced {
		if !restoredNames[name] {
			return fmt.Errorf("backup is missing ledger database %s referenced by the wallet registry", name)
		}
	}
	if manifest.Selection != nil {
		rawSelection, err := os.ReadFile(archive.selection)
		if err != nil {
			return errors.New("unable to read the backup database selection")
		}
		hash := sha256.Sum256(rawSelection)
		cfg := pg.Config.ConnConfig.Copy()
		cfg.Database = "gentum_finance"
		conn, err := pgx.ConnectConfig(ctx, cfg)
		if err != nil {
			return errors.New("unable to verify the restored database selection")
		}
		var count int
		queryErr := conn.QueryRow(ctx, `SELECT count(*) FROM local_database_selection WHERE token_hash=$1`, hex.EncodeToString(hash[:])).Scan(&count)
		_ = conn.Close(context.Background())
		if queryErr != nil || count == 0 {
			return errors.New("backup database selection does not match the wallet registry")
		}
		if err = privateWrite(filepath.Join(dataDir, "selection"), rawSelection); err != nil {
			return errors.New("unable to restore the local database selection")
		}
	}
	return nil
}

func registryPhysicalNames(ctx context.Context, pg *Postgres) ([]string, error) {
	cfg := pg.Config.ConnConfig.Copy()
	cfg.Database = "gentum_finance"
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return nil, errors.New("unable to verify the restored wallet registry")
	}
	defer conn.Close(context.Background())
	rows, err := conn.Query(ctx, `SELECT physical_name FROM local_database ORDER BY physical_name`)
	if err != nil {
		return nil, errors.New("unable to verify the restored wallet registry")
	}
	defer rows.Close()
	var result []string
	for rows.Next() {
		var name string
		if err = rows.Scan(&name); err != nil {
			return nil, errors.New("unable to verify the restored wallet registry")
		}
		result = append(result, name)
	}
	if err = rows.Err(); err != nil {
		return nil, errors.New("unable to verify the restored wallet registry")
	}
	return result, nil
}

func restoreDatabase(ctx context.Context, pg *Postgres, postgresDir, name, dumpPath string) error {
	conn := pg.Config.ConnConfig
	args := append([]string{"--format=custom", "--no-owner", "--no-privileges", "--single-transaction"}, connectionFlags(conn)...)
	args = append(args, "--dbname="+name, dumpPath)
	cmd := exec.CommandContext(ctx, databaseTool(postgresDir, "pg_restore"), args...)
	cmd.Env = commandEnvironment(conn.Password)

	if err := cmd.Run(); err != nil {
		return fmt.Errorf("restore failed for database %s: %w", name, err)
	}
	return nil
}

func publishRestoredData(staging, dataDir string) error {
	if err := requireEmptyDataDir(dataDir); err != nil {
		return err
	}
	if _, err := os.Stat(dataDir); os.IsNotExist(err) {
		if err := renameExclusive(staging, dataDir); err != nil {
			return errors.New("unable to publish restored wallet data")
		}
		return nil
	}
	return moveRestoredEntries(staging, dataDir)
}

func publishNestedRestoredData(staging, dataDir string) error {
	entries, err := os.ReadDir(dataDir)
	if err != nil || len(entries) != 1 || entries[0].Name() != filepath.Base(staging) || !entries[0].IsDir() {
		return errors.New("restore target changed during restore; existing data was not modified")
	}
	return moveRestoredEntries(staging, dataDir)
}

func moveRestoredEntries(staging, dataDir string) error {
	// Keep the runtime lock inode in place so the app cannot start mid-publication.
	release, err := lockData(dataDir)
	if err != nil {
		return err
	}
	defer release()
	current, err := os.ReadDir(dataDir)
	if err != nil {
		return err
	}
	for _, entry := range current {
		if entry.Name() != "runtime.lock" && filepath.Join(dataDir, entry.Name()) != staging {
			return errors.New("restore target changed during restore")
		}
	}
	entries, err := os.ReadDir(staging)
	if err != nil {
		return err
	}
	var moved []string
	for _, entry := range entries {
		name := entry.Name()
		if name == "runtime.lock" {
			continue
		}
		if err = renameExclusive(filepath.Join(staging, name), filepath.Join(dataDir, name)); err != nil {
			failure := fmt.Errorf("unable to publish restored wallet data: %w", err)
			for i := len(moved) - 1; i >= 0; i-- {
				if rollbackErr := renameExclusive(filepath.Join(dataDir, moved[i]), filepath.Join(staging, moved[i])); rollbackErr != nil {
					failure = errors.Join(failure, fmt.Errorf("rollback incomplete, inspect restore target: %w", rollbackErr))
				}
			}
			return failure
		}
		moved = append(moved, name)
	}
	_ = os.Remove(filepath.Join(staging, "runtime.lock"))
	_ = os.Remove(staging)
	return nil
}

package desktop

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gentum.finance/backend/internal/database"
)

func validFixtureManifest(t *testing.T) (BackupManifest, string) {
	t.Helper()
	migrations, err := database.SchemaMigrations()
	if err != nil {
		t.Fatal(err)
	}
	content := []byte("-- fictional wallet dump\n")
	hash := sha256.Sum256(content)
	manifest := BackupManifest{
		Format:           BackupFormat,
		FormatVersion:    BackupFormatVersion,
		Application:      "Gentum Finance",
		CreatedAt:        time.Unix(0, 0).UTC().Format(time.RFC3339),
		PostgreSQLMajor:  SupportedPostgresMajor,
		SchemaVersion:    migrations[len(migrations)-1].Version,
		SchemaMigrations: migrations,
		Databases: []BackupDatabase{{
			Name:   "gentum_finance",
			Role:   "registry",
			File:   "databases/gentum_finance.dump",
			SHA256: hex.EncodeToString(hash[:]),
			Size:   int64(len(content)),
		}},
	}
	return manifest, string(content)
}

type archiveEntry struct {
	name string
	data []byte
}

func writeArchive(t *testing.T, entries []archiveEntry) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "fixture.gentumbak")
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	gz := gzip.NewWriter(file)
	tw := tar.NewWriter(gz)
	for _, entry := range entries {
		if err := tw.WriteHeader(&tar.Header{Name: entry.name, Mode: 0600, Size: int64(len(entry.data)), Typeflag: tar.TypeReg}); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write(entry.data); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gz.Close(); err != nil {
		t.Fatal(err)
	}
	if err := file.Close(); err != nil {
		t.Fatal(err)
	}
	return path
}

func manifestEntry(t *testing.T, manifest BackupManifest) archiveEntry {
	t.Helper()
	raw, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	return archiveEntry{name: backupManifestEntry, data: raw}
}

func TestBackupArchiveRoundTripValidation(t *testing.T) {
	manifest, content := validFixtureManifest(t)
	archivePath := writeArchive(t, []archiveEntry{
		manifestEntry(t, manifest),
		{name: "databases/gentum_finance.dump", data: []byte(content)},
	})
	if err := validateManifestStructure(manifest); err != nil {
		t.Fatal(err)
	}
	if err := validateManifestCompatibility(manifest); err != nil {
		t.Fatal(err)
	}
	older := manifest
	older.SchemaMigrations = manifest.SchemaMigrations[:1]
	older.SchemaVersion = older.SchemaMigrations[0].Version
	if err := validateManifestCompatibility(older); err != nil {
		t.Fatalf("older supported schema should remain restorable: %v", err)
	}
	archive, err := inspectBackup(archivePath)
	if err != nil {
		t.Fatal(err)
	}
	defer archive.cleanup()
	if archive.manifest.SchemaVersion != manifest.SchemaVersion || len(archive.dumps) != 1 {
		t.Fatal("archive metadata was not preserved")
	}
	dump, err := os.ReadFile(archive.dumps["gentum_finance"])
	if err != nil || string(dump) != content {
		t.Fatal("archive database content was not preserved")
	}
}

func TestBackupArchiveRejectsInvalidInput(t *testing.T) {
	manifest, content := validFixtureManifest(t)
	validEntries := func(m BackupManifest) []archiveEntry {
		return []archiveEntry{
			manifestEntry(t, m),
			{name: "databases/gentum_finance.dump", data: []byte(content)},
		}
	}
	validate := func(path string) error {
		archive, err := inspectBackup(path)
		if err != nil {
			return err
		}
		defer archive.cleanup()
		return validateManifestCompatibility(archive.manifest)
	}
	notArchive := filepath.Join(t.TempDir(), "plain.txt")
	if err := os.WriteFile(notArchive, []byte("not a backup"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := validate(notArchive); err == nil {
		t.Fatal("accepted a non-archive file")
	}
	missing := filepath.Join(t.TempDir(), "missing.gentumbak")
	if err := validate(missing); err == nil {
		t.Fatal("accepted a missing backup file")
	}

	wrongFormat := manifest
	wrongFormat.Format = "other"
	if err := validate(writeArchive(t, validEntries(wrongFormat))); err == nil {
		t.Fatal("accepted an unsupported backup format")
	}
	wrongVersion := manifest
	wrongVersion.FormatVersion = BackupFormatVersion + 1
	if err := validate(writeArchive(t, validEntries(wrongVersion))); err == nil {
		t.Fatal("accepted an unsupported backup format version")
	}
	wrongPostgres := manifest
	wrongPostgres.PostgreSQLMajor = SupportedPostgresMajor - 1
	if err := validate(writeArchive(t, validEntries(wrongPostgres))); err == nil {
		t.Fatal("accepted an unsupported PostgreSQL major version")
	}
	newerSchema := manifest
	newerSchema.SchemaMigrations = append(append([]database.Migration{}, manifest.SchemaMigrations...), database.Migration{Version: manifest.SchemaVersion + 1, Checksum: strings.Repeat("a", 64)})
	newerSchema.SchemaVersion = manifest.SchemaVersion + 1
	if err := validate(writeArchive(t, validEntries(newerSchema))); err == nil {
		t.Fatal("accepted a newer schema version")
	}
	badChecksum := manifest
	badChecksum.SchemaMigrations = append([]database.Migration{}, manifest.SchemaMigrations...)
	badChecksum.SchemaMigrations[0].Checksum = strings.Repeat("0", 64)
	if err := validate(writeArchive(t, validEntries(badChecksum))); err == nil {
		t.Fatal("accepted a schema checksum mismatch")
	}
	if err := validate(writeArchive(t, []archiveEntry{manifestEntry(t, manifest)})); err == nil {
		t.Fatal("accepted a backup missing its database dump")
	}
	tampered := append([]byte(content), '!')
	if err := validate(writeArchive(t, []archiveEntry{
		manifestEntry(t, manifest),
		{name: "databases/gentum_finance.dump", data: tampered},
	})); err == nil {
		t.Fatal("accepted a backup with mismatched content size")
	}
	extraMismatch := manifest
	if err := validate(writeArchive(t, []archiveEntry{
		manifestEntry(t, extraMismatch),
		{name: "databases/gentum_finance.dump", data: []byte(content)},
		{name: "../escape.dump", data: []byte(content)},
	})); err == nil {
		t.Fatal("accepted an archive path traversal entry")
	}
	unsupportedRole := manifest
	unsupportedRole.Databases = append([]BackupDatabase{}, manifest.Databases...)
	unsupportedRole.Databases[0].Role = "foreign"
	if err := validate(writeArchive(t, validEntries(unsupportedRole))); err == nil {
		t.Fatal("accepted an invalid database role")
	}
}

func TestBackupSelectionValidation(t *testing.T) {
	manifest, content := validFixtureManifest(t)
	selection := []byte(strings.Repeat("a", 72))
	hash := sha256.Sum256(selection)
	manifest.Selection = &BackupSelection{SHA256: hex.EncodeToString(hash[:]), Size: int64(len(selection))}
	entries := []archiveEntry{
		manifestEntry(t, manifest),
		{name: "databases/gentum_finance.dump", data: []byte(content)},
		{name: backupSelectionEntry, data: selection},
	}
	archive, err := inspectBackup(writeArchive(t, entries))
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(archive.selection)
	archive.cleanup()
	if err != nil || !bytes.Equal(raw, selection) {
		t.Fatal("selection token was not preserved in the archive")
	}

	invalidSelection := manifest
	invalid := []byte(strings.Repeat("z", 72))
	invalidHash := sha256.Sum256(invalid)
	invalidSelection.Selection = &BackupSelection{SHA256: hex.EncodeToString(invalidHash[:]), Size: int64(len(invalid))}
	badEntries := []archiveEntry{
		manifestEntry(t, invalidSelection),
		{name: "databases/gentum_finance.dump", data: []byte(content)},
		{name: backupSelectionEntry, data: invalid},
	}
	if archive, err := inspectBackup(writeArchive(t, badEntries)); err == nil {
		archive.cleanup()
		t.Fatal("accepted an invalid saved selection token")
	}

	if archive, err := inspectBackup(writeArchive(t, entries[:2])); err == nil {
		archive.cleanup()
		t.Fatal("accepted a backup missing its recorded selection")
	}
}

func TestRestoreTargetMustBeEmpty(t *testing.T) {
	root := t.TempDir()
	missing := filepath.Join(root, "new-installation")
	if err := requireEmptyDataDir(missing); err != nil {
		t.Fatalf("missing target should be accepted: %v", err)
	}
	if _, err := os.Stat(missing); !os.IsNotExist(err) {
		t.Fatal("validation must not create the target directory")
	}
	empty := filepath.Join(root, "empty-volume")
	if err := os.Mkdir(empty, 0700); err != nil {
		t.Fatal(err)
	}
	if err := requireEmptyDataDir(empty); err != nil {
		t.Fatalf("empty target should be accepted: %v", err)
	}
	existing := filepath.Join(root, "existing-wallet")
	if err := os.Mkdir(existing, 0700); err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(existing, "keep.txt")
	if err := os.WriteFile(marker, []byte("existing data"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := requireEmptyDataDir(existing); err == nil {
		t.Fatal("accepted a nonempty restore target")
	}
	if raw, err := os.ReadFile(marker); err != nil || string(raw) != "existing data" {
		t.Fatal("nonempty target contents were modified")
	}
	fileTarget := filepath.Join(root, "file-target")
	if err := os.WriteFile(fileTarget, []byte("x"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := requireEmptyDataDir(fileTarget); err == nil {
		t.Fatal("accepted a regular file restore target")
	}
}

func TestPublishRestoredDataMovesIntoEmptyTarget(t *testing.T) {
	root := t.TempDir()
	staging := filepath.Join(root, ".staging")
	if err := os.MkdirAll(filepath.Join(staging, "postgres-17"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(staging, "postgres-17", "PG_VERSION"), []byte("17\n"), 0600); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(root, "target")
	if err := os.Mkdir(target, 0700); err != nil {
		t.Fatal(err)
	}
	if err := publishRestoredData(staging, target); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(target, "postgres-17", "PG_VERSION")); err != nil {
		t.Fatal("restored files were not published into the empty target")
	}
	if _, err := os.Stat(staging); !os.IsNotExist(err) {
		t.Fatal("staging directory should be removed after publishing")
	}

	stagingMissing := filepath.Join(root, ".staging-missing")
	if err := os.Mkdir(stagingMissing, 0700); err != nil {
		t.Fatal(err)
	}
	missingTarget := filepath.Join(root, "fresh")
	if err := publishRestoredData(stagingMissing, missingTarget); err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(missingTarget); err != nil || !info.IsDir() {
		t.Fatal("fresh target directory was not created")
	}
}

func TestPublishNestedRestoredDataStagesInsideEmptyTarget(t *testing.T) {
	target := t.TempDir()
	staging, err := os.MkdirTemp(target, ".gentum-restore-*")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(staging, "postgres-17"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(staging, "postgres-17", "PG_VERSION"), []byte("17\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := publishNestedRestoredData(staging, target); err != nil {
		t.Fatal(err)
	}
	if raw, err := os.ReadFile(filepath.Join(target, "postgres-17", "PG_VERSION")); err != nil || string(raw) != "17\n" {
		t.Fatal("restored files were not moved out of the nested staging directory")
	}
	if _, err := os.Stat(staging); !os.IsNotExist(err) {
		t.Fatal("nested staging directory should be removed after publishing")
	}
	if entries, err := os.ReadDir(target); err != nil || len(entries) != 2 || entries[0].Name() != "postgres-17" || entries[1].Name() != "runtime.lock" {
		t.Fatal("restored target contains unexpected entries")
	}

	changedTarget := t.TempDir()
	changedStaging, err := os.MkdirTemp(changedTarget, ".gentum-restore-*")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(changedStaging, "restored"), []byte("data"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(changedTarget, "existing.txt"), []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := publishNestedRestoredData(changedStaging, changedTarget); err == nil {
		t.Fatal("published into a target that changed during restore")
	}
	if raw, err := os.ReadFile(filepath.Join(changedTarget, "existing.txt")); err != nil || string(raw) != "keep" {
		t.Fatal("changed target contents were modified")
	}
	if _, err := os.Stat(filepath.Join(changedTarget, "restored")); !os.IsNotExist(err) {
		t.Fatal("staging contents were published after target changed")
	}
}

func TestPublishedRestoreRefusesExistingWallet(t *testing.T) {
	root := t.TempDir()
	staging := filepath.Join(root, ".staging")
	if err := os.MkdirAll(staging, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(staging, "postgres-17"), []byte("restored"), 0600); err != nil {
		t.Fatal(err)
	}
	target := filepath.Join(root, "wallet")
	if err := os.Mkdir(target, 0700); err != nil {
		t.Fatal(err)
	}
	existing := filepath.Join(target, "PG_VERSION")
	if err := os.WriteFile(existing, []byte("17\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(target); err != nil {
		t.Fatal(err)
	}
	if err := publishRestoredData(staging, target); err == nil {
		t.Fatal("published over a nonempty target")
	}
	if raw, err := os.ReadFile(existing); err != nil || string(raw) != "17\n" {
		t.Fatal("existing wallet data was modified")
	}
}

func TestBackupManifestRequiresCompleteMetadata(t *testing.T) {
	manifest, _ := validFixtureManifest(t)
	broken := manifest
	broken.CreatedAt = "yesterday"
	if err := validateManifestStructure(broken); err == nil {
		t.Fatal("accepted an invalid creation time")
	}
	broken = manifest
	broken.Databases = nil
	if err := validateManifestStructure(broken); err == nil {
		t.Fatal("accepted a manifest without databases")
	}
	broken = manifest
	broken.SchemaVersion = manifest.SchemaVersion + 1
	if err := validateManifestStructure(broken); err == nil {
		t.Fatal("accepted mismatched schema version metadata")
	}
	broken = manifest
	broken.FormatVersion = BackupFormatVersion + 1
	if err := validateManifestStructure(broken); err == nil {
		t.Fatal("accepted an unsupported format version")
	}
}

func TestBackupPublicationDoesNotOverwrite(t *testing.T) {
	manifest, content := validFixtureManifest(t)
	dir := t.TempDir()
	dump := filepath.Join(dir, "dump")
	if err := os.WriteFile(dump, []byte(content), 0600); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{manifest.Databases[0].File: dump}
	path := filepath.Join(dir, "wallet.gentumbak")
	if err := writeBackupArchive(path, manifest, files); err != nil {
		t.Fatal(err)
	}
	if err := writeBackupArchive(path, manifest, files); err == nil {
		t.Fatal("replaced existing backup")
	}
	archive, err := inspectBackup(path)
	if err != nil {
		t.Fatal(err)
	}
	defer archive.cleanup()
	manifest.Databases[0].Size = maxDumpBytes + 1
	if validateManifestStructure(manifest) == nil {
		t.Fatal("accepted oversized dump")
	}
}

func TestPublicationRespectsRuntimeLock(t *testing.T) {
	dir := t.TempDir()
	release, err := lockData(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	staging := t.TempDir()
	if moveRestoredEntries(staging, dir) == nil {
		t.Fatal("published while app held the runtime lock")
	}
}

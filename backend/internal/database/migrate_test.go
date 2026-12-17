package database

import "testing"

func TestSchemaMigrationsAreOrderedAndChecksummed(t *testing.T) {
	migrations, err := SchemaMigrations()
	if err != nil {
		t.Fatal(err)
	}
	if len(migrations) == 0 {
		t.Fatal("expected embedded schema migrations")
	}
	for i, migration := range migrations {
		if migration.Version != i+1 {
			t.Fatalf("migration at index %d has version %d, want %d", i, migration.Version, i+1)
		}
		if len(migration.Checksum) != 64 {
			t.Fatalf("migration V%d has invalid checksum length", migration.Version)
		}
		for _, c := range migration.Checksum {
			if (c < 'a' || c > 'f') && (c < '0' || c > '9') {
				t.Fatalf("migration V%d has non-hexadecimal checksum", migration.Version)
			}
		}
	}
}

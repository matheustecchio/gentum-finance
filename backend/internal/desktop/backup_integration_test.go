//go:build integration

package desktop_test

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"math/big"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gentum.finance/backend/internal/application"
	"gentum.finance/backend/internal/desktop"
)

func TestFullDatabaseBackupAndRestoreDisposableStack(t *testing.T) {
	binaries := os.Getenv("GENTUM_DESKTOP_POSTGRES_DIR")
	if binaries == "" {
		t.Skip("set GENTUM_DESKTOP_POSTGRES_DIR to bundled PostgreSQL resources")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()

	type instance struct {
		pg     *desktop.Postgres
		app    *application.App
		bridge *desktop.Bridge
	}
	start := func(dir string) *instance {
		t.Helper()
		startCtx, stop := context.WithTimeout(ctx, 60*time.Second)
		defer stop()
		pg, err := desktop.StartPostgres(startCtx, dir, binaries)
		if err != nil {
			t.Fatal(err)
		}
		app, err := application.Open(startCtx, pg.Config, pg.Provision, desktop.Origin)
		if err != nil {
			pg.Close()
			t.Fatal(err)
		}
		bridge, err := desktop.NewBridge(app.Handler(), dir)
		if err != nil {
			app.Close()
			pg.Close()
			t.Fatal(err)
		}
		return &instance{pg: pg, app: app, bridge: bridge}
	}
	stop := func(i *instance) {
		if i == nil {
			return
		}
		i.app.Close()
		i.pg.Close()
	}
	request := func(i *instance, path string, body any, id string) desktop.Response {
		t.Helper()
		in := desktop.Request{Method: "GET", Path: path, Headers: map[string]string{}}
		if id != "" {
			in.Headers["X-Gentum-Database"] = id
		}
		if body != nil {
			raw, err := json.Marshal(body)
			if err != nil {
				t.Fatal(err)
			}
			in.Method = "POST"
			in.Body = string(raw)
		}
		return i.bridge.Do(ctx, in)
	}
	decode := func(reply desktop.Response, status int) map[string]any {
		t.Helper()
		if reply.Status != status {
			t.Fatalf("operation failed with status %d (want %d): %s", reply.Status, status, reply.Body)
		}
		var out map[string]any
		if err := json.Unmarshal([]byte(reply.Body), &out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	must := func(reply desktop.Response) map[string]any {
		return decode(reply, 200)
	}
	graphql := func(i *instance, id, query string, variables map[string]any) map[string]any {
		t.Helper()
		reply := must(request(i, "/graphql", map[string]any{"query": query, "variables": variables}, id))
		if reply["errors"] != nil {
			t.Fatalf("GraphQL errors: %v", reply["errors"])
		}
		data, _ := reply["data"].(map[string]any)
		if data == nil {
			t.Fatalf("GraphQL response missing data: %v", reply)
		}
		return data
	}
	execute := func(i *instance, id, action string, input map[string]string) {
		t.Helper()
		if input == nil {
			input = map[string]string{}
		}
		graphql(i, id, `mutation($action:String!,$input:FinanceInput!){executeFinance(action:$action,input:$input)}`, map[string]any{"action": action, "input": input})
	}
	snapshot := func(i *instance, id, month string) map[string]any {
		t.Helper()
		data := graphql(i, id, `query($month:String!){finance(month:$month)}`, map[string]any{"month": month})
		result, ok := data["finance"].(map[string]any)
		if !ok {
			t.Fatalf("finance snapshot missing: %v", data)
		}
		return result
	}
	createAccount := func(i *instance, id, name, accountType, currency, balance string) string {
		t.Helper()
		data := graphql(i, id, `mutation($input:CreateAccountInput!){createAccount(input:$input){id name initialBalance}}`, map[string]any{
			"input": map[string]string{"name": name, "type": accountType, "currency": currency, "initialBalance": balance},
		})
		account := data["createAccount"].(map[string]any)
		if account["name"] != name || account["initialBalance"] != balance {
			t.Fatalf("account creation returned unexpected data: %v", account)
		}
		return account["id"].(string)
	}
	findByName := func(items []any, key, value string) map[string]any {
		t.Helper()
		for _, raw := range items {
			item, ok := raw.(map[string]any)
			if ok && item[key] == value {
				return item
			}
		}
		return nil
	}
	list := func(value any) []any {
		items, _ := value.([]any)
		return items
	}

	sourceDir := t.TempDir()
	backupPath := filepath.Join(t.TempDir(), "fictional-wallet.gentumbak")
	const (
		defaultPin    = "0123"
		protectedPin  = "4321"
		exactInitial  = "9007199254740993"
		transferCents = "1234567"
		expenseCents  = "2500"
	)
	today := time.Now().UTC().Format("2006-01-02")
	month := time.Now().UTC().Format("2006-01")

	source := start(sourceDir)
	status := must(request(source, "/auth/status", nil, ""))
	defaultID := status["databaseId"].(string)
	setup := must(request(source, "/auth/setup", map[string]string{"source": "new", "mode": "pin", "pin": defaultPin}, defaultID))
	recoveryDefault := setup["recoveryCode"].(string)
	if recoveryDefault == "" {
		t.Fatal("setup did not return a recovery code")
	}
	checkingID := createAccount(source, defaultID, "Fictional checking", "CASH", "EUR", exactInitial)
	savingsID := createAccount(source, defaultID, "Fictional savings", "SAVINGS", "EUR", "5000")
	createAccount(source, defaultID, "Fictional dollars", "CASH", "USD", "100")

	execute(source, defaultID, "category", map[string]string{"name": "Fictional expenses", "kind": "EXPENSE"})
	initialSnapshot := snapshot(source, defaultID, month)
	rootCategory := findByName(list(initialSnapshot["categories"]), "name", "Fictional expenses")
	if rootCategory == nil {
		t.Fatal("custom root category missing")
	}
	rootCategoryID := rootCategory["id"].(string)
	execute(source, defaultID, "category", map[string]string{"name": "Fictional cafe", "kind": "EXPENSE", "parentId": rootCategoryID})
	initialSnapshot = snapshot(source, defaultID, month)
	childCategory := findByName(list(initialSnapshot["categories"]), "name", "Fictional cafe")
	if childCategory == nil || childCategory["parentId"] != rootCategoryID {
		t.Fatal("custom child category missing")
	}
	childCategoryID := childCategory["id"].(string)

	execute(source, defaultID, "transaction", map[string]string{
		"accountId": checkingID, "categoryId": childCategoryID, "kind": "EXPENSE",
		"amount": expenseCents, "date": today, "description": "Fictional lunch",
	})
	execute(source, defaultID, "transfer", map[string]string{
		"fromId": checkingID, "toId": savingsID, "amount": transferCents, "date": today, "description": "Fictional transfer",
	})
	execute(source, defaultID, "saveBudget", map[string]string{
		"name": "Fictional food plan", "currency": "EUR", "amount": "4000", "frequency": "monthly",
		"date": month + "-01", "categoryIds": rootCategoryID + "," + childCategoryID,
		"accountIds": checkingID, "alert": "true",
	})
	execute(source, defaultID, "recurring", map[string]string{
		"accountId": checkingID, "categoryId": childCategoryID, "kind": "EXPENSE", "amount": "1500",
		"date": today, "description": "Fictional subscription", "frequency": "monthly", "mode": "manual",
	})
	execute(source, defaultID, "processRecurring", nil)

	created := must(request(source, "/databases/create", map[string]string{"name": "Protected fixture", "mode": "pin", "pin": protectedPin}, defaultID))
	recoveryProtected := created["recoveryCode"].(string)
	if recoveryProtected == "" {
		t.Fatal("protected ledger did not return a recovery code")
	}
	databaseList := must(request(source, "/databases", nil, defaultID))
	var protectedID string
	for _, raw := range list(databaseList["databases"]) {
		entry := raw.(map[string]any)
		if entry["name"] == "Protected fixture" {
			protectedID = entry["id"].(string)
		}
	}
	if protectedID == "" {
		t.Fatal("protected ledger was not registered")
	}
	must(request(source, "/databases/select", map[string]string{"id": protectedID, "pin": protectedPin}, defaultID))
	createAccount(source, protectedID, "Protected savings", "SAVINGS", "EUR", "777")
	stop(source)

	manifest, err := desktop.Backup(ctx, sourceDir, binaries, backupPath)
	if err != nil {
		t.Fatal(err)
	}
	if manifest.Format != desktop.BackupFormat || manifest.FormatVersion != desktop.BackupFormatVersion {
		t.Fatalf("unexpected backup format metadata: %+v", manifest)
	}
	if manifest.PostgreSQLMajor != desktop.SupportedPostgresMajor || manifest.SchemaVersion < 14 || len(manifest.Databases) != 2 {
		t.Fatalf("unexpected backup compatibility metadata: %+v", manifest)
	}
	if manifest.Selection == nil {
		t.Fatal("backup did not preserve the selected ledger configuration")
	}
	if info, err := os.Stat(backupPath); err != nil || info.Size() == 0 {
		t.Fatal("backup file was not written")
	}
	if _, err := os.Stat(filepath.Join(sourceDir, "postgres-17", "PG_VERSION")); err != nil {
		t.Fatal("backup modified the source wallet data")
	}

	assertBackupSecretsAbsent := func(path string, secrets ...string) {
		t.Helper()
		file, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		defer file.Close()
		gz, err := gzip.NewReader(file)
		if err != nil {
			t.Fatal(err)
		}
		defer gz.Close()
		tr := tar.NewReader(gz)
		found := map[string]bool{}
		for {
			header, err := tr.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				t.Fatal(err)
			}
			raw, err := io.ReadAll(tr)
			if err != nil {
				t.Fatal(err)
			}
			found[header.Name] = true
			if strings.HasSuffix(header.Name, ".dump") {
				cmd := exec.CommandContext(ctx, filepath.Join(binaries, "bin", "pg_restore"), "--file=-")
				cmd.Stdin = bytes.NewReader(raw)
				raw, err = cmd.Output()
				if err != nil {
					t.Fatal(err)
				}
			}
			for _, secret := range secrets {
				// Four-digit PINs can theoretically occur inside hexadecimal
				// identifiers, so PINs are checked as exact database columns.
				if len(secret) > 4 && bytes.Contains(raw, []byte(secret)) {
					t.Fatalf("backup entry %s exposes a recovery code", header.Name)
				}
			}
			if strings.HasSuffix(header.Name, ".dump") {
				text := string(raw)
				marker := "COPY public.local_access ("
				index := strings.Index(text, marker)
				if index < 0 {
					t.Fatal("missing local access rows in dump")
				}
				{
					rest := text[index+len(marker):]
					if cut := strings.Index(rest, "\n"); cut >= 0 {
						rest = rest[cut+1:]
						dataLine := rest
						if cut := strings.IndexByte(rest, '\n'); cut >= 0 {
							dataLine = rest[:cut]
						}
						for _, column := range strings.Split(dataLine, "\t") {
							for _, secret := range secrets {
								if column == secret {
									t.Fatalf("backup database row exposes a plaintext secret")
								}
							}
						}
					}
				}
			}
		}
		for _, expected := range []string{"manifest.json", "databases/gentum_finance.dump"} {
			if !found[expected] {
				t.Fatalf("backup archive missing %s", expected)
			}
		}
	}
	assertBackupSecretsAbsent(backupPath, defaultPin, protectedPin, recoveryDefault, recoveryProtected)

	restoredDir := filepath.Join(t.TempDir(), "fresh-installation")
	if err := os.Mkdir(restoredDir, 0700); err != nil {
		t.Fatal(err)
	}
	restoredManifest, err := desktop.Restore(ctx, restoredDir, binaries, backupPath)
	if err != nil {
		t.Fatal(err)
	}
	if restoredManifest.SchemaVersion != manifest.SchemaVersion || len(restoredManifest.Databases) != 2 {
		t.Fatalf("restore metadata did not match: %+v", restoredManifest)
	}
	if _, err := os.Stat(filepath.Join(restoredDir, "postgres-17", "PG_VERSION")); err != nil {
		t.Fatal("restored wallet data directory is incomplete")
	}

	nonEmpty := t.TempDir()
	marker := filepath.Join(nonEmpty, "existing-wallet.txt")
	if err := os.WriteFile(marker, []byte("keep me"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := desktop.Restore(ctx, nonEmpty, binaries, backupPath); err == nil {
		t.Fatal("restore accepted a nonempty target")
	}
	if raw, err := os.ReadFile(marker); err != nil || string(raw) != "keep me" {
		t.Fatal("refused restore modified existing target data")
	}
	if _, err := os.Stat(filepath.Join(nonEmpty, "postgres-17")); !os.IsNotExist(err) {
		t.Fatal("refused restore created wallet files in a nonempty target")
	}

	corruptPath := filepath.Join(t.TempDir(), "invalid.gentumbak")
	if err := os.WriteFile(corruptPath, []byte("not a backup"), 0600); err != nil {
		t.Fatal(err)
	}
	invalidTarget := filepath.Join(t.TempDir(), "invalid-target")
	if _, err := desktop.Restore(ctx, invalidTarget, binaries, corruptPath); err == nil {
		t.Fatal("restore accepted an invalid backup")
	}
	if _, err := os.Stat(invalidTarget); !os.IsNotExist(err) {
		t.Fatal("invalid backup created target files")
	}

	restored := start(restoredDir)
	restoredClosed := false
	defer func() {
		if !restoredClosed {
			stop(restored)
		}
	}()
	status = must(request(restored, "/auth/status", nil, ""))
	if status["databaseId"] != protectedID || status["pinEnabled"] != true || status["unlocked"] != false {
		t.Fatalf("restored selection or local-access configuration did not match: %v", status)
	}
	if reply := request(restored, "/graphql", map[string]string{"query": "{accounts{id}}"}, protectedID); reply.Status != 401 {
		t.Fatal("restored locked ledger allowed financial access")
	}
	if reply := request(restored, "/auth/unlock", map[string]string{"pin": "9999"}, protectedID); reply.Status != 401 {
		t.Fatal("restored ledger accepted a wrong PIN")
	}
	must(request(restored, "/auth/unlock", map[string]string{"pin": protectedPin}, protectedID))
	protectedData := graphql(restored, protectedID, `{accounts{name initialBalance}}`, nil)
	protectedAccounts := list(protectedData["accounts"])
	if protectedAccount := findByName(protectedAccounts, "name", "Protected savings"); protectedAccount == nil || protectedAccount["initialBalance"] != "777" {
		t.Fatalf("protected ledger data was not restored: %v", protectedData)
	}

	must(request(restored, "/databases/select", map[string]string{"id": defaultID, "pin": defaultPin}, protectedID))
	restoredSnapshot := snapshot(restored, defaultID, month)

	checking := findByName(list(restoredSnapshot["accounts"]), "name", "Fictional checking")
	savings := findByName(list(restoredSnapshot["accounts"]), "name", "Fictional savings")
	dollars := findByName(list(restoredSnapshot["accounts"]), "name", "Fictional dollars")
	if checking == nil || savings == nil || dollars == nil {
		t.Fatalf("restored accounts are incomplete: %v", restoredSnapshot["accounts"])
	}
	expectedChecking, ok := new(big.Int).SetString(exactInitial, 10)
	if !ok {
		t.Fatal("invalid test balance")
	}
	for _, debit := range []string{expenseCents, transferCents} {
		value, _ := new(big.Int).SetString(debit, 10)
		expectedChecking.Sub(expectedChecking, value)
	}
	if checking["initialBalance"] != exactInitial || checking["balance"] != expectedChecking.String() {
		t.Fatalf("restored checking balance mismatch: %v, want %s", checking, expectedChecking.String())
	}
	if savings["initialBalance"] != "5000" || savings["balance"] != "1239567" {
		t.Fatalf("restored savings balance mismatch: %v", savings)
	}
	if dollars["balance"] != "100" {
		t.Fatalf("restored second currency account mismatch: %v", dollars)
	}

	root := findByName(list(restoredSnapshot["categories"]), "name", "Fictional expenses")
	child := findByName(list(restoredSnapshot["categories"]), "name", "Fictional cafe")
	if root == nil || child == nil || child["parentId"] != root["id"] || !strings.Contains(child["path"].(string), "Fictional expenses") {
		t.Fatalf("restored category hierarchy mismatch: %v", restoredSnapshot["categories"])
	}

	entries := list(restoredSnapshot["entries"])
	var transferOut, transferIn, expense map[string]any
	for _, raw := range entries {
		entry := raw.(map[string]any)
		switch {
		case entry["kind"] == "TRANSFER_OUT" && entry["accountId"] == checkingID:
			transferOut = entry
		case entry["kind"] == "TRANSFER_IN" && entry["accountId"] == savingsID:
			transferIn = entry
		case entry["kind"] == "EXPENSE" && entry["categoryId"] == childCategoryID:
			expense = entry
		}
	}
	if transferOut == nil || transferIn == nil || transferOut["transferId"] == "" || transferOut["transferId"] != transferIn["transferId"] || transferOut["amount"] != transferCents || transferIn["amount"] != transferCents {
		t.Fatalf("restored linked transfer mismatch: %v / %v", transferOut, transferIn)
	}
	if expense == nil || expense["amount"] != expenseCents || expense["description"] != "Fictional lunch" {
		t.Fatalf("restored expense mismatch: %v", expense)
	}

	budget := findByName(list(restoredSnapshot["budgets"]), "name", "Fictional food plan")
	if budget == nil || budget["amount"] != "4000" || budget["spent"] != expenseCents || budget["remaining"] != "1500" || budget["alert"] != "true" {
		t.Fatalf("restored budget mismatch: %v", budget)
	}
	schedule := findByName(list(restoredSnapshot["recurring"]), "description", "Fictional subscription")
	if schedule == nil || schedule["amount"] != "1500" || schedule["frequency"] != "monthly" || schedule["mode"] != "manual" || schedule["active"] != "true" {
		t.Fatalf("restored recurring schedule mismatch: %v", schedule)
	}
	occurrence := findByName(list(restoredSnapshot["occurrences"]), "recurringId", schedule["id"].(string))
	if occurrence == nil || occurrence["status"] != "pending" {
		t.Fatalf("restored recurring occurrence mismatch: %v", restoredSnapshot["occurrences"])
	}

	databases := must(request(restored, "/databases", nil, defaultID))
	if databases["activeId"] != defaultID || len(list(databases["databases"])) != 2 {
		t.Fatalf("restored database registry mismatch: %v", databases)
	}
	for _, raw := range list(databases["databases"]) {
		entry := raw.(map[string]any)
		if entry["pinEnabled"] != true {
			t.Fatalf("restored ledger lost its PIN protection: %v", entry)
		}
		if entry["id"] == defaultID && entry["name"] != "My database" {
			t.Fatalf("restored default ledger name mismatch: %v", entry)
		}
		if entry["id"] == protectedID && entry["name"] != "Protected fixture" {
			t.Fatalf("restored protected ledger name mismatch: %v", entry)
		}
	}

	recovered := must(request(restored, "/auth/recover", map[string]string{"recoveryCode": recoveryDefault, "pin": "5678"}, defaultID))
	if recovered["recoveryCode"] == "" || recovered["recoveryCode"] == recoveryDefault {
		t.Fatalf("restored recovery code flow did not rotate the code: %v", recovered)
	}
	must(request(restored, "/auth/lock", map[string]string{}, defaultID))
	must(request(restored, "/auth/unlock", map[string]string{"pin": "5678"}, defaultID))

	// A restore must leave the original wallet directory untouched.
	stop(restored)
	restoredClosed = true
	reopened := start(sourceDir)
	defer stop(reopened)
	sourceStatus := must(request(reopened, "/auth/status", nil, ""))
	if sourceStatus["databaseId"] != protectedID || sourceStatus["pinEnabled"] != true {
		t.Fatalf("original wallet was modified by backup/restore: %v", sourceStatus)
	}
}

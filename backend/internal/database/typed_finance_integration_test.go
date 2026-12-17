//go:build integration

package database

import (
	"bytes"
	"context"
	"encoding/json"
	"math"
	"net/http/httptest"
	"testing"

	"gentum.finance/backend/internal/account"
	"gentum.finance/backend/internal/api"
	"gentum.finance/backend/internal/finance"
	"gentum.finance/backend/internal/security"
)

func TestTypedFinancePostgresContract(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	if err := Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	user := owner("00000000-0000-0000-0000-000000000001")
	accounts := account.Service{Repository: account.PostgresRepository{Pool: pool}, CurrentUser: user}
	s := finance.Service{Repository: finance.PostgresRepository{Pool: pool}, CurrentUser: user}
	a, err := accounts.Create(ctx, account.Input{Name: "Cash", Type: "CASH", Currency: "EUR", InitialBalance: math.MaxInt64})
	if err != nil {
		t.Fatal(err)
	}
	b, err := accounts.Create(ctx, account.Input{Name: "Savings", Type: "SAVINGS", Currency: "EUR", InitialBalance: math.MaxInt64})
	if err != nil {
		t.Fatal(err)
	}
	must := func(action string, row finance.Row) {
		t.Helper()
		if _, err := s.Execute(ctx, action, row); err != nil {
			t.Fatal(action, err)
		}
	}
	must("category", finance.Row{"name": "Food", "kind": "EXPENSE"})
	snapshot, err := s.Summary(ctx, "2026-10")
	if err != nil {
		t.Fatal(err)
	}
	category := snapshot.Categories[0]["id"]
	for i, id := range []string{a.ID, b.ID} {
		day := "2026-01-01"
		if i == 1 {
			day = "2026-10-01"
		}
		must("transaction", finance.Row{"accountId": id, "categoryId": category, "kind": "EXPENSE", "amount": "9223372036854775807", "date": day, "description": ""})
	}
	must("saveBudget", finance.Row{"name": "Annual", "currency": "EUR", "amount": "100", "frequency": "yearly", "date": "2026-01-01", "categoryIds": category, "alert": "false"})
	must("category", finance.Row{"name": "Salary", "kind": "INCOME"})
	var income string
	if err := pool.QueryRow(ctx, `SELECT id::text FROM category WHERE user_id=$1 AND kind='INCOME'`, string(user)).Scan(&income); err != nil {
		t.Fatal(err)
	}
	// Identical date and creation times exercise the final ID tie-breaker.
	for i := 0; i < 11; i++ {
		if _, err := pool.Exec(ctx, `INSERT INTO entry(id,user_id,account_id,category_id,kind,amount,description,entry_date,created_at) VALUES($1,$2,$3,$4,'INCOME',1,'small','2026-10-02','2026-10-02T12:00:00Z')`, security.ID(), string(user), a.ID, income); err != nil {
			t.Fatal(err)
		}
	}
	h, err := api.NewHandler(accounts, "http://localhost:5173", s)
	if err != nil {
		t.Fatal(err)
	}
	query := func(q string, variables map[string]interface{}) map[string]interface{} {
		t.Helper()
		body, _ := json.Marshal(map[string]interface{}{"query": q, "variables": variables})
		r := httptest.NewRequest("POST", "/graphql", bytes.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", "http://localhost:5173")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		var result map[string]interface{}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if w.Code != 200 || result["errors"] != nil {
			t.Fatal(w.Code, result)
		}
		return result["data"].(map[string]interface{})
	}
	data := query(`{financeSummaryTyped(month:"2026-10"){budgets{spent remaining categoryIds accountIds entryIds} accounts{initialBalance balance archived} totals{expense} categories{parentId}}}`, nil)["financeSummaryTyped"].(map[string]interface{})
	budget := data["budgets"].([]interface{})[0].(map[string]interface{})
	if budget["spent"] != "18446744073709551614" || budget["remaining"] != "-18446744073709551514" {
		t.Fatal(data)
	}
	q := `query($after:String){entryHistoryTyped(start:"2026-10-01",end:"2026-10-31",limit:10,after:$after){entries{id amount categoryId kind transferId recurringId} nextCursor totalCount hasEntries}}`
	first := query(q, nil)["entryHistoryTyped"].(map[string]interface{})
	if first["totalCount"] != float64(12) || first["hasEntries"] != true || len(first["entries"].([]interface{})) != 10 || first["nextCursor"] == nil {
		t.Fatal(first)
	}
	second := query(q, map[string]interface{}{"after": first["nextCursor"]})["entryHistoryTyped"].(map[string]interface{})
	seen := map[string]bool{}
	for _, page := range []map[string]interface{}{first, second} {
		for _, v := range page["entries"].([]interface{}) {
			e := v.(map[string]interface{})
			id := e["id"].(string)
			if seen[id] {
				t.Fatal("duplicate entry", id)
			}
			seen[id] = true
		}
	}
	if len(seen) != 12 || second["nextCursor"] != nil {
		t.Fatal(second)
	}
	filtered := query(`{entryHistoryTyped(categoryId:"`+category+`",start:"2026-10-01",end:"2026-10-31"){totalCount entries{amount}}}`, nil)["entryHistoryTyped"].(map[string]interface{})
	if filtered["totalCount"] != float64(1) || filtered["entries"].([]interface{})[0].(map[string]interface{})["amount"] != "9223372036854775807" {
		t.Fatal(filtered)
	}
}

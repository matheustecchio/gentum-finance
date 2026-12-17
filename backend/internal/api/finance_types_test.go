package api

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"testing"

	"gentum.finance/backend/internal/account"
	"gentum.finance/backend/internal/finance"
)

type typedFinanceRepository struct {
	finance.Repository
	summary     finance.Snapshot
	page        finance.HistoryPage
	user, month string
	filter      finance.HistoryFilter
	calls       int
}

func (r *typedFinanceRepository) Summary(_ context.Context, user, month string) (finance.Snapshot, error) {
	r.user, r.month = user, month
	r.calls++
	return r.summary, nil
}

func (r *typedFinanceRepository) History(_ context.Context, user string, f finance.HistoryFilter) (finance.HistoryPage, error) {
	r.user, r.filter = user, f
	r.calls++
	return r.page, nil
}

func typedHandler(t *testing.T, r *typedFinanceRepository, user interface {
	UserID(context.Context) (string, error)
}) http.Handler {
	t.Helper()
	h, err := NewHandler(account.Service{Repository: &memoryRepository{}, CurrentUser: user}, "http://localhost:5173", finance.Service{Repository: r, CurrentUser: user})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func responseField(t *testing.T, result map[string]interface{}, key string) map[string]interface{} {
	t.Helper()
	if result["errors"] != nil {
		t.Fatal(result)
	}
	return result["data"].(map[string]interface{})[key].(map[string]interface{})
}

func TestTypedHistoryContract(t *testing.T) {
	r := &typedFinanceRepository{page: finance.HistoryPage{
		Entries: []finance.Row{
			{"id": "newer", "accountId": "a", "categoryId": "c", "kind": "INCOME", "amount": "9223372036854775807", "description": "", "date": "2026-10-02", "currency": "EUR", "transferId": "", "recurringId": ""},
			{"id": "older", "accountId": "a", "categoryId": "", "kind": "TRANSFER_OUT", "amount": "9007199254740993", "description": "Transfer", "date": "2026-10-01", "currency": "EUR", "transferId": "t", "recurringId": "r"},
		}, NextCursor: "opaque", HasEntries: true, TotalCount: 26,
	}}
	h := typedHandler(t, r, identity("owner"))
	query := `query($after:String,$page:Int){ entryHistoryTyped(start:"2026-10-01",end:"2026-10-31",categoryId:"root",subcategoryId:"child",after:$after,page:$page,limit:25) { entries { id accountId categoryId kind amount description date currency transferId recurringId } nextCursor hasEntries totalCount } }`
	p := responseField(t, execute(t, h, query, map[string]interface{}{"after": "previous", "page": 0}), "entryHistoryTyped")
	wantFilter := finance.HistoryFilter{Start: "2026-10-01", End: "2026-10-31", CategoryID: "root", SubcategoryID: "child", After: "previous", Limit: 25}
	if r.user != "owner" || r.filter != wantFilter {
		t.Fatal(r)
	}
	entries := p["entries"].([]interface{})
	first, second := entries[0].(map[string]interface{}), entries[1].(map[string]interface{})
	if len(first) != 10 || first["id"] != "newer" || first["amount"] != "9223372036854775807" || first["transferId"] != nil || first["recurringId"] != nil || first["description"] != "" || second["categoryId"] != nil || second["amount"] != "9007199254740993" || second["transferId"] != "t" || second["recurringId"] != "r" || second["kind"] != "TRANSFER_OUT" {
		t.Fatal(p)
	}
	if p["nextCursor"] != "opaque" || p["totalCount"] != float64(26) || p["hasEntries"] != true {
		t.Fatal(p)
	}
	responseField(t, execute(t, h, query, map[string]interface{}{"after": "", "page": 2}), "entryHistoryTyped")
	if r.filter.Page != 2 || r.filter.After != "" {
		t.Fatal(r.filter)
	}
	// Legacy scalar payloads remain unselected, including their empty-string IDs.
	legacy := responseField(t, execute(t, h, `{entryHistory}`, nil), "entryHistory")
	if legacy["entries"].([]interface{})[0].(map[string]interface{})["transferId"] != "" {
		t.Fatal(legacy)
	}
	r.page = finance.HistoryPage{}
	empty := responseField(t, execute(t, h, `{entryHistoryTyped{entries{id} nextCursor hasEntries totalCount}}`, nil), "entryHistoryTyped")
	if !reflect.DeepEqual(empty, map[string]interface{}{"entries": []interface{}{}, "nextCursor": nil, "hasEntries": false, "totalCount": float64(0)}) {
		t.Fatal(empty)
	}
}

func TestTypedSummaryPrecisionAndValues(t *testing.T) {
	r := &typedFinanceRepository{summary: finance.Snapshot{
		Accounts:    []finance.Row{{"id": "a", "name": "Cash", "currency": "EUR", "type": "CASH", "archived": "false", "initialBalance": "-9223372036854775808", "balance": "9223372036854775807"}},
		Categories:  []finance.Row{{"id": "c", "name": "Food", "color": "#123456", "path": "Food", "kind": "EXPENSE", "parentId": ""}},
		Budgets:     []finance.Row{{"id": "b", "seriesId": "s", "name": "Budget", "currency": "EUR", "amount": "9223372036854775807", "spent": "18446744073709551614", "remaining": "-18446744073709551614", "frequency": "monthly", "planStartDate": "2026-10-01", "effectiveDate": "2026-10-01", "startDate": "2026-10-01", "endDate": "2026-10-31", "nextDate": "2026-11-01", "month": "2026-10", "stopDate": "", "categoryId": "c", "alert": "true", "active": "true", "latestVersion": "false", "categoryIds": "c,d", "accountIds": "", "entryIds": "e,f"}},
		Recurring:   []finance.Row{{"id": "r", "accountId": "a", "categoryId": "c", "kind": "EXPENSE", "amount": "9007199254740993", "description": "", "nextDate": "2026-10-01", "active": "true", "frequency": "fortnightly", "mode": "automatic", "anchorDay": "31", "anchorMonth": "1"}},
		Occurrences: []finance.Row{{"id": "", "recurringId": "r", "accountId": "a", "categoryId": "c", "kind": "EXPENSE", "amount": "9007199254740993", "description": "", "date": "2026-10-01", "status": "upcoming"}},
		Totals:      []finance.Row{{"currency": "EUR", "income": "9223372036854775807", "expense": "0", "net": "9223372036854775807"}},
		Breakdown:   []finance.Row{{"categoryId": "c", "currency": "EUR", "direct": "9007199254740993", "total": "9223372036854775807"}},
	}}
	h := typedHandler(t, r, identity("owner"))
	query := `{financeSummaryTyped(month:"2026-10") {
		accounts{id name currency type archived initialBalance balance}
		categories{id name color path kind parentId}
		budgets{id seriesId name currency amount spent remaining frequency planStartDate effectiveDate startDate endDate nextDate month stopDate categoryId alert active latestVersion categoryIds accountIds entryIds}
		recurring{id accountId categoryId kind amount description nextDate active frequency mode anchorDay anchorMonth}
		occurrences{id entryId recurringId accountId categoryId kind amount description date status}
		totals{currency income expense net} breakdown{categoryId currency direct total}
	}}`
	s := responseField(t, execute(t, h, query, nil), "financeSummaryTyped")
	row := func(key string) map[string]interface{} { return s[key].([]interface{})[0].(map[string]interface{}) }
	if r.user != "owner" || r.month != "2026-10" || row("accounts")["initialBalance"] != "-9223372036854775808" || row("accounts")["balance"] != "9223372036854775807" || row("accounts")["archived"] != false || row("categories")["parentId"] != nil {
		t.Fatal(s, r)
	}
	b := row("budgets")
	if b["spent"] != "18446744073709551614" || b["remaining"] != "-18446744073709551614" || b["stopDate"] != nil || b["alert"] != true || b["latestVersion"] != false || !reflect.DeepEqual(b["categoryIds"], []interface{}{"c", "d"}) || !reflect.DeepEqual(b["accountIds"], []interface{}{}) {
		t.Fatal(b)
	}
	if row("recurring")["anchorDay"] != float64(31) || row("recurring")["frequency"] != "fortnightly" || row("occurrences")["id"] != nil || row("occurrences")["entryId"] != nil || row("breakdown")["total"] != "9223372036854775807" || row("totals")["net"] != "9223372036854775807" {
		t.Fatal(s)
	}
	legacy := responseField(t, execute(t, h, `{financeSummary(month:"2026-10")}`, nil), "financeSummary")
	if legacy["accounts"].([]interface{})[0].(map[string]interface{})["archived"] != "false" {
		t.Fatal(legacy)
	}
	r.summary = finance.Snapshot{}
	s = responseField(t, execute(t, h, query, nil), "financeSummaryTyped")
	for key, value := range s {
		if !reflect.DeepEqual(value, []interface{}{}) {
			t.Fatal(key, value)
		}
	}
}

type deniedIdentity struct{}

func (deniedIdentity) UserID(context.Context) (string, error) {
	return "", errors.New("Unauthenticated")
}

func TestTypedFinanceValidationAndAuthentication(t *testing.T) {
	r := &typedFinanceRepository{}
	h := typedHandler(t, r, identity("owner"))
	for _, query := range []string{
		`{financeSummaryTyped(month:"2026-10"){unknown}}`,
		`{entryHistoryTyped{entries{unknown}}}`,
		`{entryHistoryTyped{unknown}}`,
		`{financeSummaryTyped(month:"invalid"){accounts{id}}}`,
		`{entryHistoryTyped(limit:11){totalCount}}`,
		`{entryHistoryTyped(page:1,after:"cursor"){totalCount}}`,
		`{entryHistoryTyped(start:"2026-10-02",end:"2026-10-01"){totalCount}}`,
	} {
		if result := execute(t, h, query, nil); result["errors"] == nil || r.calls != 0 {
			t.Fatal(query, result, r)
		}
	}
	h = typedHandler(t, r, deniedIdentity{})
	for _, query := range []string{`{financeSummaryTyped(month:"2026-10"){accounts{id}}}`, `{entryHistoryTyped{totalCount}}`} {
		if result := execute(t, h, query, nil); result["errors"] == nil || r.calls != 0 {
			t.Fatal(result, r)
		}
	}
}

func TestLegacyFinanceDeprecations(t *testing.T) {
	h := typedHandler(t, &typedFinanceRepository{}, identity("owner"))
	result := execute(t, h, `{__type(name:"Query"){fields(includeDeprecated:true){name isDeprecated deprecationReason type{name kind}}}}`, nil)
	fields := responseField(t, result, "__type")["fields"].([]interface{})
	found := 0
	for _, value := range fields {
		f := value.(map[string]interface{})
		if f["name"] == "financeSummary" || f["name"] == "entryHistory" {
			found++
			if f["isDeprecated"] != true || f["deprecationReason"] == nil || f["type"].(map[string]interface{})["name"] != "FinanceData" {
				t.Fatal(f)
			}
		}
	}
	if found != 2 {
		t.Fatal(fields)
	}
}

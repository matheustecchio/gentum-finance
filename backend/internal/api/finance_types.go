package api

import (
	"fmt"
	"strconv"
	"strings"

	"gentum.finance/backend/internal/finance"
	"github.com/graphql-go/graphql"
)

// Finance rows remain an application-service detail. These resolvers expose only
// the documented fields and convert legacy text values at the API boundary.
func financeRowField(key string, output graphql.Output, optional bool) *graphql.Field {
	t := output
	if !optional {
		t = graphql.NewNonNull(output)
	}
	return &graphql.Field{Type: t, Resolve: func(p graphql.ResolveParams) (interface{}, error) {
		row, ok := p.Source.(finance.Row)
		if !ok {
			return nil, fmt.Errorf("Invalid finance row")
		}
		value, exists := row[key]
		if optional && value == "" {
			return nil, nil
		}
		if !exists {
			return nil, fmt.Errorf("Missing finance field %s", key)
		}
		switch output {
		case graphql.Boolean:
			return strconv.ParseBool(value)
		case graphql.Int:
			return strconv.Atoi(value)
		}
		if output.Name() == "Cents" {
			if parsed := parseCents(value); parsed != nil {
				return parsed, nil
			}
			return nil, fmt.Errorf("Invalid cents in %s", key)
		}
		if _, ok := output.(*graphql.List); ok {
			if value == "" {
				return []string{}, nil
			}
			return strings.Split(value, ","), nil
		}
		return value, nil
	}}
}

func financeOutputTypes(cents *graphql.Scalar, accountKind *graphql.Enum) (*graphql.Object, *graphql.Object) {
	// Budget spending/remaining are numeric aggregates, deliberately wider than
	// int64. Never pass them through Cents or a floating-point conversion.
	aggregate := graphql.NewScalar(graphql.ScalarConfig{
		Name: "AggregateCents", Description: "Arbitrary-precision signed minor units encoded as a canonical integer string.",
		Serialize: func(v interface{}) interface{} {
			if s, ok := v.(string); ok && integerText.MatchString(s) {
				return s
			}
			return nil
		},
	})
	enum := func(name string, values ...string) *graphql.Enum {
		config := graphql.EnumValueConfigMap{}
		for _, v := range values {
			config[v] = &graphql.EnumValueConfig{Value: v}
		}
		return graphql.NewEnum(graphql.EnumConfig{Name: name, Values: config})
	}
	kind := enum("EntryKind", "INCOME", "EXPENSE", "TRANSFER_IN", "TRANSFER_OUT")
	categoryKind := enum("CategoryKind", "INCOME", "EXPENSE")
	frequency := enum("RecurringFrequency", "weekly", "fortnightly", "monthly", "yearly")
	mode := enum("RecurringMode", "manual", "automatic")
	status := enum("OccurrenceStatus", "pending", "posted", "linked", "skipped", "upcoming")
	budgetFrequency := enum("BudgetFrequency", "once", "weekly", "monthly", "yearly")
	list := func(t graphql.Output) *graphql.NonNull {
		return graphql.NewNonNull(graphql.NewList(graphql.NewNonNull(t)))
	}
	// Groups use space-separated field names solely to keep this schema readable.
	rowType := func(name string, groups map[graphql.Output]string, optional map[graphql.Output]string) *graphql.Object {
		fields := graphql.Fields{}
		for t, keys := range groups {
			for _, key := range strings.Fields(keys) {
				fields[key] = financeRowField(key, t, false)
			}
		}
		for t, keys := range optional {
			for _, key := range strings.Fields(keys) {
				fields[key] = financeRowField(key, t, true)
			}
		}
		return graphql.NewObject(graphql.ObjectConfig{Name: name, Fields: fields})
	}
	entry := rowType("HistoryEntry", map[graphql.Output]string{
		graphql.ID: "id accountId", kind: "kind", cents: "amount", graphql.String: "description date currency",
	}, map[graphql.Output]string{graphql.ID: "categoryId transferId recurringId"})
	account := rowType("SummaryAccount", map[graphql.Output]string{
		graphql.ID: "id", graphql.String: "name currency", accountKind: "type", graphql.Boolean: "archived", cents: "initialBalance balance",
	}, nil)
	category := rowType("SummaryCategory", map[graphql.Output]string{
		graphql.ID: "id", graphql.String: "name color path", categoryKind: "kind",
	}, map[graphql.Output]string{graphql.ID: "parentId"})
	budget := rowType("SummaryBudget", map[graphql.Output]string{
		graphql.ID: "id seriesId", graphql.String: "name currency planStartDate effectiveDate startDate endDate nextDate month",
		cents: "amount", aggregate: "spent remaining", budgetFrequency: "frequency", graphql.Boolean: "alert active latestVersion",
		graphql.NewList(graphql.NewNonNull(graphql.ID)): "categoryIds accountIds entryIds",
	}, map[graphql.Output]string{graphql.String: "stopDate", graphql.ID: "categoryId"})
	recurring := rowType("SummaryRecurring", map[graphql.Output]string{
		graphql.ID: "id accountId categoryId", categoryKind: "kind", cents: "amount", graphql.String: "description nextDate",
		graphql.Boolean: "active", frequency: "frequency", mode: "mode", graphql.Int: "anchorDay anchorMonth",
	}, nil)
	occurrence := rowType("SummaryOccurrence", map[graphql.Output]string{
		graphql.ID: "recurringId accountId categoryId", categoryKind: "kind", cents: "amount", graphql.String: "description date", status: "status",
	}, map[graphql.Output]string{graphql.ID: "id entryId"})
	total := rowType("SummaryTotal", map[graphql.Output]string{graphql.String: "currency", cents: "income expense net"}, nil)
	breakdown := rowType("SummaryBreakdown", map[graphql.Output]string{graphql.ID: "categoryId", graphql.String: "currency", cents: "direct total"}, nil)
	summary := graphql.NewObject(graphql.ObjectConfig{Name: "FinanceSummary", Fields: graphql.Fields{
		"accounts": {Type: list(account)}, "categories": {Type: list(category)}, "budgets": {Type: list(budget)},
		"recurring": {Type: list(recurring)}, "occurrences": {Type: list(occurrence)}, "totals": {Type: list(total)}, "breakdown": {Type: list(breakdown)},
	}})
	page := graphql.NewObject(graphql.ObjectConfig{Name: "EntryHistoryPage", Fields: graphql.Fields{
		"entries": {Type: list(entry)}, "nextCursor": {Type: graphql.String}, "hasEntries": {Type: graphql.NewNonNull(graphql.Boolean)}, "totalCount": {Type: graphql.NewNonNull(graphql.Int)},
	}})
	return summary, page
}

func financeSummaryMap(s finance.Snapshot) map[string]interface{} {
	list := func(rows []finance.Row) []finance.Row {
		if rows == nil {
			return []finance.Row{}
		}
		return rows
	}
	return map[string]interface{}{
		"accounts": list(s.Accounts), "categories": list(s.Categories), "budgets": list(s.Budgets),
		"recurring": list(s.Recurring), "occurrences": list(s.Occurrences), "totals": list(s.Totals), "breakdown": list(s.Breakdown),
	}
}

func financeHistoryMap(p finance.HistoryPage) map[string]interface{} {
	entries := p.Entries
	if entries == nil {
		entries = []finance.Row{}
	}
	var cursor interface{}
	if p.NextCursor != "" {
		cursor = p.NextCursor
	}
	return map[string]interface{}{"entries": entries, "nextCursor": cursor, "hasEntries": p.HasEntries, "totalCount": p.TotalCount}
}

import { expenseCategory } from '$lib/server/db/schema';
import { orgCrud } from '$lib/server/tenant';
import { expenseCategoryAdd, expenseCategoryEdit } from '$lib/schemas/expenses';
import { m } from '$lib/paraglide/messages.js';

/** What expenses are filed under. Kept by whoever records expenses: one is often made mid-entry. */
const crud = orgCrud({
	table: expenseCategory,
	label: () => m.expenses_category_entity(),
	addSchema: expenseCategoryAdd,
	editSchema: expenseCategoryEdit,
	permission: 'expenses.manage',
	audit: 'expense_category'
});

export const load = crud.load;
export const actions = crud.actions;

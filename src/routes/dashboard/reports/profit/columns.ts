import type { ColumnDef } from '@tanstack/table-core';
import { m } from '$lib/paraglide/messages.js';
import type { PageData } from './$types';
import { column, itemColumn, money, percent, quantity, skuColumn } from '../columnKit';

type Report = PageData['report'];

/** What every breakdown ends with: sold, cost, made, and how much of each birr was profit. */
function earned<
	Row extends { sales: number; cost: number; profit: number; margin: number | null }
>(): ColumnDef<Row>[] {
	return [
		money<Row>('sales', m.profit_col_sales),
		money<Row>('cost', m.profit_col_cost),
		money<Row>('profit', m.profit_col_profit),
		percent<Row>('margin', m.profit_col_margin)
	];
}

type ItemRow = Report['byItem'][number];
export const itemColumns: ColumnDef<ItemRow>[] = [
	itemColumn<ItemRow>(),
	skuColumn<ItemRow>(),
	column<ItemRow>('category', m.reports_col_category),
	quantity<ItemRow>('quantity', m.reports_col_sold),
	...earned<ItemRow>()
];

type CategoryRow = Report['byCategory'][number];
export const categoryColumns: ColumnDef<CategoryRow>[] = [
	column<CategoryRow>('category', m.reports_col_category),
	...earned<CategoryRow>()
];

type SellerRow = Report['bySeller'][number];
export const sellerColumns: ColumnDef<SellerRow>[] = [
	column<SellerRow>('seller', m.profit_col_seller),
	...earned<SellerRow>()
];

type BranchRow = Report['byBranch'][number];
export const branchColumns: ColumnDef<BranchRow>[] = [
	column<BranchRow>('branch', m.common_branch),
	...earned<BranchRow>()
];

type ExpenseRow = Report['expenses'][number];
export const expenseColumns: ColumnDef<ExpenseRow>[] = [
	column<ExpenseRow>('category', m.expenses_category),
	money<ExpenseRow>('amount', m.expenses_amount),
	percent<ExpenseRow>('share', m.reports_col_share)
];

type PeriodRow = Report['periods'][number];
export const periodColumns = (byDay: boolean): ColumnDef<PeriodRow>[] => [
	column<PeriodRow>('period', byDay ? m.common_date : m.profit_col_month),
	money<PeriodRow>('sales', m.profit_col_sales),
	money<PeriodRow>('gross', m.profit_gross),
	money<PeriodRow>('costs', m.profit_col_costs),
	money<PeriodRow>('net', m.profit_net)
];

/** One line of the statement at the top: an amount and what share of sales it is. */
export type StatementRow = {
	key: string;
	line: string;
	amount: number;
	ofSales: number | null;
	total?: boolean;
};
export const statementColumns: ColumnDef<StatementRow>[] = [
	column<StatementRow>('line', () => ''),
	money<StatementRow>('amount', m.profit_col_amount),
	percent<StatementRow>('ofSales', m.profit_col_of_sales, '')
];

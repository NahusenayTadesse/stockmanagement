import { customType } from 'drizzle-orm/mysql-core';

/**
 * JSON kept in a LONGTEXT column. MariaDB's own `JSON` type *is* LONGTEXT, plus a
 * `CHECK (json_valid(...))` constraint — and drizzle-kit cannot introspect MariaDB check
 * constraints: `db:push` exits 1 with no message at "check constraints fetching". Same storage,
 * no constraint, and the value still goes in and comes out as an object.
 */
export const jsonText = customType<{ data: unknown; driverData: string | null }>({
	dataType: () => 'longtext',
	toDriver: (value) => (value === null || value === undefined ? null : JSON.stringify(value)),
	fromDriver: (value) => (value === null ? null : JSON.parse(value))
});

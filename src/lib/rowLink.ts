import { useKit } from '@nahu/admin-kit/context';
import { entityHref } from '@nahu/admin-kit/entityLinks';

/**
 * Where a list's rows lead, for a table's `rowHref`: the record's own page, the same one its
 * number or name links to, or nowhere when the viewer may not open it. Call it in a component's
 * script, where the kit's context is.
 *
 *     const rowLink = useRowLink();
 *     <DataTable rowHref={(r) => rowLink('document', r.id)} … />
 */
export function useRowLink() {
	const kit = useKit();
	return (entity: string, id: string | number | null | undefined) =>
		entityHref(kit.entities, entity, id, kit.canOpen);
}

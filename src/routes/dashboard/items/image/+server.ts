import { json } from '@sveltejs/kit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { UploadRefused } from '@nahu/admin-kit/server/files';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { setItemPhoto } from '$lib/server/quick';
import { m } from '$lib/paraglide/messages.js';

/** An item's photo from the phone or the items page: the item's id (`id`) and the picture (`file`). */
export const POST = async (event) => {
	requirePermission(event.locals, 'items.manage');
	const form = await event.request.formData().catch(() => null);
	const id = Number(form?.get('id'));
	const file = form?.get('file');
	if (!Number.isInteger(id) || id <= 0 || !(file instanceof File)) {
		return json({ ok: false, error: m.quick_photo_bad() }, { status: 400 });
	}
	try {
		return json({ ok: true, file: await setItemPhoto(event, id, file) });
	} catch (err) {
		if (err instanceof WriteRefused || err instanceof UploadRefused) {
			return json({ ok: false, error: err.message }, { status: 400 });
		}
		throw err;
	}
};

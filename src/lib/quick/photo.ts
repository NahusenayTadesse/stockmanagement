import { compressImage } from '@nahu/admin-kit/imageCompression';
import { fileUrl } from '@nahu/admin-kit/files';

/** An item's photo: shrunk on the phone, then sent to the item. */

/**
 * Where a stored photo is shown from. The `p` marks it as an item photo, which is what lets the
 * service worker keep it for use with no connection (and never keeps a bank receipt).
 */
export const photoUrl = (name: string) => `${fileUrl(name)}?p=1`;

/** The long side of a kept photo: plenty for a tile, light enough for a poor line. */
const LONG_SIDE = 900;

/**
 * A picture as a smaller JPEG: first the kit's optimizer (the one `FileUpload` uses), then a cap
 * on the long side, since a shop tile never needs more and the line may be poor. Only pictures
 * are shrunk; one that will not decode goes as it is (the server turns down what it cannot keep).
 */
export async function shrinkPhoto(original: File): Promise<File> {
	if (!original.type.startsWith('image/')) return original;
	let file = original;
	try {
		file = await compressImage(original);
	} catch {
		file = original;
	}
	try {
		const bitmap = await createImageBitmap(file);
		const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(bitmap.width * scale);
		canvas.height = Math.round(bitmap.height * scale);
		canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, 'image/jpeg', 0.82)
		);
		if (!blob || (blob.size >= file.size && scale === 1)) return file;
		return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
	} catch {
		return file;
	}
}

/** Puts the photo on the item. Returns the stored name, or the reason it did not go. */
export async function uploadItemPhoto(
	itemId: number,
	file: File
): Promise<{ file: string } | { error: string }> {
	const form = new FormData();
	form.set('id', String(itemId));
	form.set('file', file);
	try {
		const res = await fetch('/dashboard/items/image', {
			method: 'POST',
			headers: { accept: 'application/json' },
			body: form
		});
		if (res.redirected) return { error: 'signed_out' };
		const reply = (await res.json().catch(() => null)) as {
			ok?: boolean;
			file?: string;
			error?: string;
		} | null;
		if (!res.ok || !reply?.ok || !reply.file) return { error: reply?.error ?? 'failed' };
		return { file: reply.file };
	} catch {
		return { error: 'needs_connection' };
	}
}

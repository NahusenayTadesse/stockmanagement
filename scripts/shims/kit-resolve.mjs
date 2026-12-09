/**
 * The kit's compiled server files import their siblings without an extension (`./db`), which
 * Vite resolves and plain Node does not — worse, `./db` is both a file and a folder. Scripts run
 * under tsx with `--import ./scripts/shims/kit-resolve.mjs`, which tries `<specifier>.js` first
 * for relative imports made from inside the kit.
 */
import { register } from 'node:module';

register(
	`data:text/javascript,${encodeURIComponent(`
		export async function resolve(specifier, context, next) {
			if (
				context.parentURL?.includes('/@nahu/admin-kit/dist/') &&
				/^\\.\\.?\\//.test(specifier) &&
				!/\\.(c|m)?js$|\\.json$|\\.svelte$/.test(specifier)
			) {
				try {
					return await next(specifier + '.js', context);
				} catch {}
			}
			return next(specifier, context);
		}
	`)}`
);

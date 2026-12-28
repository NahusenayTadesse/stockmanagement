<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * Reads a barcode with the phone's camera, where the browser can (`BarcodeDetector`: Chrome on
	 * Android). Found one, it hands the code over and stops; the camera is let go when this closes.
	 */
	let { onCode, onProblem }: { onCode: (code: string) => void; onProblem: (text: string) => void } =
		$props();

	let video = $state<HTMLVideoElement>();

	onMount(() => {
		let stream: MediaStream | undefined;
		let frame = 0;
		let stopped = false;

		async function run() {
			const Detector = (
				globalThis as unknown as {
					BarcodeDetector?: new (o?: { formats: string[] }) => {
						detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
					};
				}
			).BarcodeDetector;
			if (!Detector || !navigator.mediaDevices?.getUserMedia) {
				onProblem(m.quick_scan_unsupported());
				return;
			}
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: { ideal: 'environment' } }
				});
			} catch {
				onProblem(m.quick_scan_denied());
				return;
			}
			if (stopped || !video) return;
			video.srcObject = stream;
			await video.play().catch(() => undefined);
			const detector = new Detector();
			const look = async () => {
				if (stopped || !video) return;
				try {
					const found = await detector.detect(video);
					if (found[0]?.rawValue) {
						onCode(found[0].rawValue);
						return;
					}
				} catch {
					/* a frame that could not be read: the next one will */
				}
				frame = window.setTimeout(look, 200);
			};
			void look();
		}
		void run();

		return () => {
			stopped = true;
			clearTimeout(frame);
			stream?.getTracks().forEach((t) => t.stop());
		};
	});
</script>

<div class="overflow-hidden rounded-lg bg-black">
	<video bind:this={video} class="aspect-[4/3] w-full object-cover" playsinline muted></video>
</div>
<p class="text-sm text-muted-foreground">{m.quick_scan_hint()}</p>

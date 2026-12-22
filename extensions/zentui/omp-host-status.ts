/** The part of OMP's exported settings this needs. */
type OmpSettings = {
	getProjectSettings(): unknown;
	getGlobalSettings(): unknown;
};

/** OMP's built-in composer shapes that put a status bar under the composer. */
const BAR_SHAPES: ReadonlySet<unknown> = new Set([
	"claude",
	"pi",
	"borderless",
	"rule",
	"field",
	"rail",
]);

function composerShapeOf(settings: unknown): unknown {
	const composer = (settings as { composer?: unknown } | undefined)?.composer;
	return (composer as { shape?: unknown } | undefined)?.shape;
}

/**
 * OMP places its status bar by the configured `composer.shape`, even while an extension's shape
 * draws the composer. True when that bar already shows, so the frame must not draw it again.
 */
export function hostDrawsStatusBar(settings: OmpSettings | undefined): boolean {
	try {
		return BAR_SHAPES.has(
			composerShapeOf(settings?.getProjectSettings()) ??
				composerShapeOf(settings?.getGlobalSettings()),
		);
	} catch {
		return false;
	}
}

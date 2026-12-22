export type TextWidthApi = {
	visibleWidth(text: string): number;
	truncateToWidth(text: string, maxWidth: number, ellipsis?: string, pad?: boolean): string;
};

let installed: TextWidthApi | undefined;

/** Each host installs its own measuring functions; pi-tui differs between Pi and OMP. */
export function installTextWidth(api: TextWidthApi): void {
	installed = api;
}

function api(): TextWidthApi {
	if (!installed) throw new Error("pi-zentui: no text width implementation installed");
	return installed;
}

export function visibleWidth(text: string): number {
	return api().visibleWidth(text);
}

export function truncateToWidth(
	text: string,
	maxWidth: number,
	ellipsis?: string,
	pad?: boolean,
): string {
	return api().truncateToWidth(text, maxWidth, ellipsis, pad);
}

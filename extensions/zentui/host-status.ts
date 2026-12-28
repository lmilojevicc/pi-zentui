import type { ZentuiConfig } from "./config.ts";
import { truncateToWidth, visibleWidth } from "./text-width.ts";

/** Structural view of Pi's embedded status indicator; no runtime Pi imports. */
export type HostStatusIndicator = {
	readonly kind: string;
	render?(width: number): readonly string[];
	renderInBorder?(width: number): string;
	renderSpinnerInBorder?(width: number): string;
};

type HostStatusPlacement = "border" | "above" | "ignore";

const WIDE_PROBE = 4096;

export function parseHostStatusIndicator(value: unknown): HostStatusIndicator | undefined {
	if (!value || typeof value !== "object") return undefined;
	const kind = (value as { kind?: unknown }).kind;
	if (typeof kind !== "string" || kind.length === 0) return undefined;
	return value as HostStatusIndicator;
}

export function isNonWorkingHostStatus(indicator: HostStatusIndicator | undefined): boolean {
	return Boolean(indicator && indicator.kind !== "working");
}

/** Preserve placement for working-kind statuses and move other host statuses to the border. */
export function resolveHostStatusPlacement(
	indicator: HostStatusIndicator,
	config: ZentuiConfig,
	workingLineFrame: string | undefined,
	borderAvailable: boolean,
): HostStatusPlacement {
	if (indicator.kind !== "working") return borderAvailable ? "border" : "above";
	const workingLine = config.components.workingLine;
	if (workingLine.enabled && workingLine.placement === "border") {
		if (workingLineFrame) return "ignore";
		return "above";
	}
	if (workingLine.enabled && workingLine.placement === "above") return "above";
	return borderAvailable ? "border" : "above";
}

function safeString(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Render an indicator label for a border slot, falling back to spinner-only when it cannot fit. */
export function renderHostStatusBorderLabel(
	indicator: HostStatusIndicator,
	budget: number,
): string | undefined {
	if (!Number.isFinite(budget) || budget <= 0) return undefined;
	const width = Math.max(1, Math.floor(budget));
	let full: string | undefined;
	try {
		if (typeof indicator.renderInBorder === "function") {
			full = safeString(indicator.renderInBorder(WIDE_PROBE));
		}
	} catch {
		full = undefined;
	}
	if (full && visibleWidth(full) <= width) return full;
	try {
		if (typeof indicator.renderSpinnerInBorder === "function") {
			const spinner = safeString(indicator.renderSpinnerInBorder(width));
			if (spinner) return truncateToWidth(spinner, width, "");
		}
	} catch {
		// Fall through to truncated full text below.
	}
	return full ? truncateToWidth(full, width, "") : undefined;
}

/** Render rows exactly like Pi's standalone status row when the border cannot carry the status. */
export function renderHostStatusRows(indicator: HostStatusIndicator, width: number): string[] {
	if (!Number.isFinite(width) || width <= 0) return [];
	const safeWidth = Math.max(1, Math.floor(width));
	try {
		if (typeof indicator.render === "function") {
			const rows = indicator.render(safeWidth);
			if (Array.isArray(rows)) {
				const strings = rows.filter((row): row is string => typeof row === "string");
				if (strings.length > 0) {
					const clamped = strings.map((row) => truncateToWidth(row, safeWidth, ""));
					if (clamped.some((row) => row.trim().length > 0)) return clamped;
				}
			}
		}
	} catch {
		// Fail open to a compact label below.
	}
	const label = renderHostStatusBorderLabel(indicator, safeWidth);
	return label ? ["", label] : [];
}

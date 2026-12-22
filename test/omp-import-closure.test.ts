import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// OMP 19.2 throws while loading any module that imports a pi-tui package, so the
// OMP entry's static import graph must stay free of them.
const IMPORT = /^(?:import|export)\s+(type\s+)?(?:[^"';]*?from\s+)?["']([^"']+)["']/gms;
const root = resolve(import.meta.dirname, "..");

function closure(entry: string) {
	const files = new Set<string>();
	const externals = new Map<string, string[]>();
	const visit = (file: string) => {
		if (files.has(file)) return;
		files.add(file);
		for (const [, typeOnly, specifier] of readFileSync(file, "utf8").matchAll(IMPORT)) {
			if (typeOnly || !specifier) continue;
			if (specifier.startsWith(".")) visit(resolve(dirname(file), specifier));
			else externals.set(specifier, [...(externals.get(specifier) ?? []), relative(root, file)]);
		}
	};
	visit(entry);
	return { files, externals };
}

describe("OMP entry import graph", () => {
	const { files, externals } = closure(resolve(root, "omp.ts"));

	it("reaches the shared renderers and the OMP width adapter", () => {
		const names = [...files].map((file) => relative(root, file));
		expect(names).toContain("extensions/zentui/omp-composer.ts");
		expect(names).toContain("extensions/zentui/text-width-omp.ts");
		expect(names).not.toContain("extensions/zentui/text-width-pi.ts");
		expect(names).not.toContain("extensions/zentui/index.ts");
	});

	it("never imports a pi-tui package at runtime", () => {
		const offenders = [...externals].filter(([specifier]) =>
			/^@(?:mariozechner|earendil-works)\/pi-tui(?:\/|$)/.test(specifier),
		);
		expect(offenders).toEqual([]);
	});
});

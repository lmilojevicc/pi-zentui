import { expect, it, vi } from "vitest";
import { boundedWrap } from "../extensions/zentui/tool-display/bounds.js";
import { normalizeToolDisplayConfig } from "../extensions/zentui/tool-display/presets.js";
import { createToolDisplayRenderers } from "../extensions/zentui/tool-display/renderers.js";
import { toolRenderContextDefaults } from "./tool-display-context-fixture.js";

vi.mock("../extensions/zentui/tool-display/bounds.ts", async (original) => {
	const actual = await original<typeof import("../extensions/zentui/tool-display/bounds.js")>();
	return { ...actual, boundedWrap: vi.fn(actual.boundedWrap) };
});

const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text };

it("does not lay out unchanged expanded preview lines again on a later delta", () => {
	const renderer = createToolDisplayRenderers("write", () =>
		normalizeToolDisplayConfig({ enabled: true, expandedPreviewMaxLines: 50 }),
	);
	const content = Array.from({ length: 60 }, (_, i) => `body ${i}\n`).join("");
	const state = {};
	const paint = (text: string) => {
		const args = { path: "a.txt", content: text };
		const context = {
			...toolRenderContextDefaults,
			args,
			cwd: "/sandbox",
			toolCallId: "live",
			state,
			argsComplete: false,
			executionStarted: false,
			expanded: true,
			isPartial: true,
			isError: false,
			showImages: false,
			lastComponent: undefined,
			invalidate() {},
		} as Parameters<NonNullable<typeof renderer.renderCall>>[2];
		return (renderer.renderCall?.(args, theme as never, context).render(80) ?? []).join("\n");
	};
	const bodyLayouts = () =>
		vi.mocked(boundedWrap).mock.calls.filter(([text]) => text.startsWith("body")).length;

	expect(paint(content)).toContain("(60 lines");
	expect(bodyLayouts()).toBe(50);
	vi.mocked(boundedWrap).mockClear();
	const next = paint(`${content}body 60\n`);
	expect(next).toContain("(61 lines");
	expect(next).toContain("body 49");
	expect(next).not.toContain("body 50");
	expect(bodyLayouts()).toBe(0);
});

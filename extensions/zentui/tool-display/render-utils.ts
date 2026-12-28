/* Adapted from pi-tool-display 0.5.0, commit91cef7580078371f8dc49a8607222807ad6a424d.
 * MIT License
 *
 * Copyright (c) 2026 MasuRii
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { homedir } from "node:os";

interface ToolResultLike {
	content?: unknown;
}

export function shortenPath(inputPath: string | undefined): string {
	if (!inputPath) {
		return "";
	}
	const home = homedir();
	return inputPath.startsWith(home) ? `~${inputPath.slice(home.length)}` : inputPath;
}

/** Terminal instructions are never presentation data; ordinary SGR color/style is retained. */
export function sanitizeTerminalControls(text: string, mode: "strip" | "escape" = "strip"): string {
	if (mode === "escape")
		return text.replace(
			/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,
			(char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
		);
	return text
		.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
		.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, (sequence) => (sequence.endsWith("m") ? sequence : ""))
		.replace(/\x1b(?!\[[0-9;]*m)/g, "")
		.replace(/[\x00-\x08\x0b-\x1a\x1c-\x1f\x7f-\x9f]/g, "");
}
export function extractTextOutputInfo(result: ToolResultLike): { text: string; capped: boolean } {
	const rawBlocks = Array.isArray(result.content) ? result.content : [];
	let remaining = 1024 * 1024;
	let capped = false;
	const output: string[] = [];
	for (const raw of rawBlocks) {
		if (
			!raw ||
			typeof raw !== "object" ||
			!("type" in raw) ||
			raw.type !== "text" ||
			!("text" in raw) ||
			typeof raw.text !== "string"
		)
			continue;
		if (remaining <= 0) {
			capped = true;
			break;
		}
		const buffer = Buffer.alloc(Math.min(remaining, raw.text.length * 3));
		const bytes = buffer.write(raw.text.slice(0, remaining), "utf8");
		const text = sanitizeTerminalControls(buffer.subarray(0, bytes).toString("utf8"));
		output.push(text);
		remaining -= bytes + 1;
		if (raw.text.length > bytes || bytes < Buffer.byteLength(raw.text)) capped = true;
	}
	return { text: output.join("\n"), capped };
}
export function extractTextOutput(result: ToolResultLike): string {
	return extractTextOutputInfo(result).text;
}

export function splitLinesInfo(text: string): { lines: string[]; capped: boolean } {
	if (!text) {
		return { lines: [], capped: false };
	}
	const lines: string[] = [];
	let start = 0;
	const input = text.replace(/\r/g, "");
	while (start < input.length && lines.length < 20000) {
		const end = input.indexOf("\n", start);
		lines.push(input.slice(start, end < 0 ? input.length : end).replace(/\t/g, "    "));
		start = end < 0 ? input.length : end + 1;
	}
	const capped = start < input.length;
	if (!capped && input.endsWith("\n")) lines.push("");
	return { lines, capped };
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
	return count === 1 ? singular : plural;
}

/** `Ctrl+O to expand`, or nothing when the expansion action has no key. */
export function expandHint(expandKey: string): string {
	return expandKey ? `${expandKey} to expand` : "";
}
/**
 * The user's key for the host's tool expansion action, written like `Ctrl+O`. Only the render
 * context knows the configured keys; an imported `keyText` may belong to another copy of Pi.
 */
export function expandKeyLabel(context: { keyText?: unknown }): string {
	if (typeof context.keyText !== "function") return "Ctrl+O";
	try {
		const text: unknown = context.keyText("app.tools.expand");
		return typeof text === "string"
			? text.replace(
					/(^|[+/])([a-z])/g,
					(_match, before: string, letter: string) => before + letter.toUpperCase(),
				)
			: "Ctrl+O";
	} catch {
		return "Ctrl+O";
	}
}

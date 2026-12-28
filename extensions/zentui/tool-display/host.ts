import * as host from "@earendil-works/pi-coding-agent";
import type { CodeHighlighter } from "./bounds.ts";

/** Code as colored lines, or plain lines when the language is unknown to this host. */
export function codeLines(text: string, language: string | undefined): string[] {
	try {
		if (language && typeof host.highlightCode === "function")
			return host.highlightCode(text, language);
	} catch {
		// Uncolored code is still readable.
	}
	return text.split("\n");
}
export function languageOf(path: string): string | undefined {
	return typeof host.getLanguageFromPath === "function"
		? host.getLanguageFromPath(path)
		: undefined;
}

export const toolDisplayHighlighter: CodeHighlighter | undefined =
	typeof host.highlightCode === "function" && typeof host.getLanguageFromPath === "function"
		? (text, path) => {
				const language = path ? host.getLanguageFromPath(path) : undefined;
				return language ? (host.highlightCode(text, language)[0] ?? text) : text;
			}
		: undefined;

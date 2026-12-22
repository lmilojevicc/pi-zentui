import { truncate, visibleWidth } from "@oh-my-pi/pi-tui/text/width";
import { installTextWidth } from "./text-width.ts";

installTextWidth({
	visibleWidth,
	truncateToWidth: (text, maxWidth, ellipsis = "...", pad) =>
		truncate(text, maxWidth, ellipsis, pad),
});

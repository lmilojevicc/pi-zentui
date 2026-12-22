import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { installTextWidth } from "./text-width.ts";

installTextWidth({ visibleWidth, truncateToWidth });

/* Sizes the charts and their loading placeholders agree on, without ECharts. */

import { useMediaQuery } from "../../lib/use-media-query.ts";

/** A mouse can aim; a finger needs room. */
export const finePointer = () => matchMedia("(pointer: fine)").matches;

/** Narrow viewports and touch screens use compact, width-capped tooltips. */
export const COMPACT_TOOLTIP = "(max-width: 40rem), (pointer: coarse)";

export const useCompactTooltip = () => useMediaQuery(COMPACT_TOOLTIP);

/** Fingers get a taller slider, and its round handles grow with it. */
export const sliderHeight = () => (finePointer() ? 22 : 32);

/** The space a zoomable chart keeps below its plot for the slider. */
export const zoomSpace = () => sliderHeight() + 14;

/** Stacked panels: the height of one, its bounds, and the space between two. */
export const PANEL_HEIGHT = 120;
export const PANEL_HEIGHT_WIDE = 148;
export const MIN_PANEL_HEIGHT = 72;
export const MAX_PANEL_HEIGHT = 360;
/** Gap between stacked panels so centered edge labels and dots stay clear. */
export const PANEL_GAP = 14;
export const PLOT_TOP = 10;
/** The time axis labels under the last panel. */
export const AXIS_LABELS = 22;

/** Everything in a stacked chart other than the panels themselves. */
export function stackedChrome(count: number) {
  return (
    PLOT_TOP + Math.max(0, count - 1) * PANEL_GAP + AXIS_LABELS + zoomSpace()
  );
}

/** The height a stacked chart of `count` panels takes for `panelHeight` each. */
export function stackedHeight(count: number, panelHeight = PANEL_HEIGHT) {
  return stackedChrome(count) + count * panelHeight;
}

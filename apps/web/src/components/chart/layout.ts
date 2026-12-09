/* Sizes the charts and their loading placeholders agree on, without ECharts. */

import { useMediaQuery } from "../../lib/use-media-query.ts";

/**
 * The zoom slider shows only on pointer-fine, roomy viewports; touch screens
 * pinch-zoom directly and narrow viewports keep the height for the plot.
 */
export const SHOW_ZOOM_SLIDER = "(pointer: fine) and (min-width: 40rem)";

/** A mouse can aim; a finger needs room. */
export const finePointer = () => matchMedia("(pointer: fine)").matches;

/** Narrow viewports and touch screens use compact, width-capped tooltips. */
export const COMPACT_TOOLTIP = "(max-width: 40rem), (pointer: coarse)";

export const useCompactTooltip = () => useMediaQuery(COMPACT_TOOLTIP);

export const showZoomSlider = () => matchMedia(SHOW_ZOOM_SLIDER).matches;

export const SLIDER_HEIGHT = 22;

/** The space a zoomable chart keeps below its plot for the slider. */
export const zoomSpace = (slider = showZoomSlider()) =>
  slider ? SLIDER_HEIGHT + 14 : 0;

/** Stacked panels: the height of one, its bounds, and the space between two. */
export const PANEL_HEIGHT = 120;
export const PANEL_HEIGHT_WIDE = 148;
export const MIN_PANEL_HEIGHT = 72;
export const MIN_FULLSCREEN_PANEL_HEIGHT = 96;
export const MAX_PANEL_HEIGHT = 360;
/** Space above the first stacked panel for its inline title. */
export const STACKED_TOP = 22;
/** Gap between stacked panels: room for the next panel's inline title and edge labels. */
export const PANEL_GAP = 28;
/** The time axis labels under the last panel. */
export const AXIS_LABELS = 22;

/** Everything in a stacked chart other than the panels themselves. */
export function stackedChrome(count: number, slider = showZoomSlider()) {
  return (
    STACKED_TOP +
    Math.max(0, count - 1) * PANEL_GAP +
    AXIS_LABELS +
    zoomSpace(slider)
  );
}

/** The height a stacked chart of `count` panels takes for `panelHeight` each. */
export function stackedHeight(
  count: number,
  panelHeight = PANEL_HEIGHT,
  slider = showZoomSlider(),
) {
  return stackedChrome(count, slider) + count * panelHeight;
}

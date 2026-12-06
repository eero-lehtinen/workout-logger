/* Sizes the charts and their loading placeholders agree on, without ECharts. */

/** A mouse can aim; a finger needs room. */
export const finePointer = () => matchMedia("(pointer: fine)").matches;

/** Fingers get a taller slider, and its round handles grow with it. */
export const sliderHeight = () => (finePointer() ? 22 : 32);

/** The space a zoomable chart keeps below its plot for the slider. */
export const zoomSpace = () => sliderHeight() + 14;

/** Stacked panels: the height of one, and the space between two. */
export const PANEL_HEIGHT = 112;
/** Room for the labels at the edges of two panels' value axes. */
export const PANEL_GAP = 26;
export const PLOT_TOP = 10;
/** The time axis labels under the last panel. */
export const AXIS_LABELS = 22;

/** The height a stacked chart of `count` panels takes by default. */
export function stackedHeight(count: number) {
  return (
    PLOT_TOP +
    count * PANEL_HEIGHT +
    Math.max(0, count - 1) * PANEL_GAP +
    AXIS_LABELS +
    zoomSpace()
  );
}

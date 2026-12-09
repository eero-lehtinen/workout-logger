import { useNumberPreference } from "../../lib/preference.ts";
import { useMediaQuery, WIDE } from "../../lib/use-media-query.ts";
import {
  MAX_PANEL_HEIGHT,
  MIN_PANEL_HEIGHT,
  PANEL_HEIGHT,
  PANEL_HEIGHT_WIDE,
  SHOW_ZOOM_SLIDER,
  stackedChrome,
  stackedHeight,
} from "./layout.ts";
import type { ChartResize } from "./types.ts";

export const MIN_CHART_HEIGHT = 180;
export const MAX_CHART_HEIGHT = 800;

/**
 * A screen's chart height remembered on this device. Without a saved value it
 * picks `wide` on wide screens and `narrow` on narrow ones.
 */
export function useChartHeight(
  screen: string,
  options: {
    narrow: number;
    wide: number;
    min?: number;
    max?: number;
  },
): { height: number; resize: ChartResize } {
  const wide = useMediaQuery(WIDE);
  const min = options.min ?? MIN_CHART_HEIGHT;
  const max = options.max ?? MAX_CHART_HEIGHT;
  const [height, setHeight] = useNumberPreference(
    `chart-height:${screen}`,
    min,
    max,
    wide ? options.wide : options.narrow,
  );
  return {
    height,
    resize: {
      min,
      max,
      onResize: setHeight,
      onReset: () => setHeight(null),
    },
  };
}

/**
 * Stacked panel height remembered per panel on this device, so adding or
 * removing a series scales the chart instead of crushing its panels.
 */
export function useStackedChartHeight(
  screen: string,
  panelCount: number,
): { height: number; resize: ChartResize } {
  const wide = useMediaQuery(WIDE);
  const slider = useMediaQuery(SHOW_ZOOM_SLIDER);
  const [panelHeight, setPanelHeight] = useNumberPreference(
    `chart-height:${screen}`,
    MIN_PANEL_HEIGHT,
    MAX_PANEL_HEIGHT,
    wide ? PANEL_HEIGHT_WIDE : PANEL_HEIGHT,
  );
  const count = Math.max(1, panelCount);
  const chrome = stackedChrome(count, slider);
  return {
    height: stackedHeight(count, panelHeight, slider),
    resize: {
      min: stackedHeight(count, MIN_PANEL_HEIGHT, slider),
      max: stackedHeight(count, MAX_PANEL_HEIGHT, slider),
      onResize: (total) => setPanelHeight(Math.round((total - chrome) / count)),
      onReset: () => setPanelHeight(null),
    },
  };
}

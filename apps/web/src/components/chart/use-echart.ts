import type { ECharts, EChartsCoreOption } from "echarts/core";
import { useEffect, useLayoutEffect, useState } from "react";
import { useCurrentLanguage } from "../../i18n/index.ts";
import { echarts } from "./echarts.ts";
import { chartLocale } from "./locale.ts";
import { attachPinchZoom, currentWindow } from "./pinch.ts";
import type { Span } from "./range.ts";
import {
  attachTouchTooltip,
  hideTooltip,
  tooltipPlacement,
} from "./touch-tooltip.ts";

/**
 * Resizes `chart` synchronously when `el.clientWidth` or `options.height`
 * (defaulting to `el.clientHeight`) differs from the current chart size.
 * Flushes ZRender immediately unless `options.flush` is `false` (when a
 * subsequent `setOption` in the same frame will flush instead).
 */
export function resizeChartNow(
  chart: ECharts | null,
  el: HTMLElement | null,
  options?: { height?: number; flush?: boolean },
): void {
  if (!chart || !el || chart.isDisposed()) return;
  const width = el.clientWidth;
  const height = options?.height ?? el.clientHeight;
  if (width <= 0 || height <= 0) return;
  if (width === chart.getWidth() && height === chart.getHeight()) return;
  chart.resize({ width, height });
  if (options?.flush ?? true) chart.getZr().flush();
}

/**
 * An ECharts instance on `el`, sized to it, disposed with it.
 *
 * Page scrolling must keep working over a chart. ECharts' inside zoom calls
 * `preventDefault` on every wheel event over the plot, even when its zoom
 * needs a modifier key, so plain wheel events are stopped before they reach
 * the chart: the page scrolls, and ctrl+wheel (also a trackpad pinch) zooms.
 * Touch is handled by `touch-action: pan-y` on the element,
 * `preventDefaultMouseMove: false` on the inside zoom (see `zoomOptions`),
 * and our own pinch.
 */
export function useEChart(
  el: HTMLElement | null,
  /** Changing this (e.g. toggling the zoom slider) recreates the instance. */
  key?: unknown,
): ECharts | null {
  const [chart, setChart] = useState<ECharts | null>(null);
  const language = useCurrentLanguage();
  useEffect(() => {
    void key;
    if (!el) return;
    const instance = echarts.init(el, null, { locale: chartLocale(language) });
    instance.setOption({ tooltip: tooltipPlacement(el) });
    const resize = new ResizeObserver(() => {
      resizeChartNow(instance, el);
    });
    resize.observe(el);
    const wheel = (e: Event) => {
      if (!(e as WheelEvent).ctrlKey) e.stopPropagation();
    };
    el.addEventListener("wheel", wheel, { capture: true });
    el.addEventListener("mousewheel", wheel, { capture: true });
    const detachPinch = attachPinchZoom(el, instance);
    const detachTooltip = attachTouchTooltip(el, instance);
    setChart(instance);
    return () => {
      detachTooltip();
      detachPinch();
      resize.disconnect();
      el.removeEventListener("wheel", wheel, { capture: true });
      el.removeEventListener("mousewheel", wheel, { capture: true });
      instance.dispose();
      setChart(null);
    };
  }, [el, language, key]);
  return chart;
}

/**
 * Applies `option` whenever it changes, in a layout effect with a synchronous
 * flush so panel reflows and option updates paint in the same frame as a
 * resize without flashing the old layout. Series are replaced, not merged, so
 * a removed series disappears; the zoom range is kept, since options never
 * set one. A chart whose panels come and go with its series replaces
 * `panels` too: its grids, axes, and panel titles.
 */
export function useChartOption(
  chart: ECharts | null,
  option: EChartsCoreOption,
  panels = false,
) {
  useLayoutEffect(() => {
    if (!chart || chart.isDisposed()) return;
    chart.setOption(option, {
      replaceMerge: panels
        ? ["series", "grid", "xAxis", "yAxis", "title"]
        : ["series"],
    });
    chart.getZr().flush();
  }, [chart, option, panels]);
}

/**
 * The x range in view, in axis values; null before the first zoom. A zoom
 * reset for new data dispatches a zoom too, so the range follows the data.
 */
export function useVisibleRange(chart: ECharts | null): Span | null {
  const [range, setRange] = useState<Span | null>(null);
  useEffect(() => {
    if (!chart) return;
    const onZoom = () => {
      const w = currentWindow(chart);
      setRange(w ? { start: w.startValue, end: w.endValue } : null);
    };
    chart.on("datazoom", onZoom);
    return () => {
      if (!chart.isDisposed()) chart.off("datazoom", onZoom);
    };
  }, [chart]);
  return range;
}

/**
 * Whether the chart is zoomed in, and a way back to the full range. A new
 * `resetKey` (other data) also goes back to the full range and closes the
 * tooltip, which would describe the old data; so does a double click.
 */
export function useZoomReset(chart: ECharts | null, resetKey: string) {
  const [zoomed, setZoomed] = useState(false);
  const reset = () =>
    chart?.dispatchAction({ type: "dataZoom", start: 0, end: 100 });

  useEffect(() => {
    if (!chart) return;
    // The event carries percents or values, depending on what dispatched it.
    const onZoom = () => {
      const w = currentWindow(chart);
      setZoomed(!!w && (w.start > 0.01 || w.end < 99.99));
    };
    const onDoubleClick = () =>
      chart.dispatchAction({ type: "dataZoom", start: 0, end: 100 });
    chart.on("datazoom", onZoom);
    chart.getZr().on("dblclick", onDoubleClick);
    return () => {
      if (chart.isDisposed()) return;
      chart.off("datazoom", onZoom);
      chart.getZr().off("dblclick", onDoubleClick);
    };
  }, [chart]);

  useEffect(() => {
    if (!chart || !resetKey || chart.isDisposed()) return;
    chart.dispatchAction({ type: "dataZoom", start: 0, end: 100 });
    hideTooltip(chart);
  }, [chart, resetKey]);

  return { zoomed, reset };
}

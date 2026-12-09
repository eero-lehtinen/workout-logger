import type { TooltipComponentOption } from "echarts";
import type { ECharts } from "echarts/core";
import { zoomSpace } from "./layout.ts";

/** Finger travel, in px, that makes a touch a gesture rather than a tap. */
const TAP_SLOP = 10;

/**
 * Horizontal travel must exceed vertical travel by this factor to start a
 * scrub, so a slightly diagonal thumb scroll doesn't open the tooltip.
 */
const SCRUB_SLOPE = 1.25;

export type TouchMode = "pending" | "scrub" | "scroll" | "cancelled";

export interface TouchGesture {
  mode: TouchMode;
  /** The first finger started inside a plot grid, not on the margins or axes. */
  onPlot: boolean;
  startX: number;
  startY: number;
  /** Last y inside a plot grid, so slight vertical drift keeps a scrub alive. */
  plotY: number;
  lastX: number;
  lastY: number;
}

export function beginTouch(
  x: number,
  y: number,
  onPlot: boolean,
): TouchGesture {
  return {
    mode: "pending",
    onPlot,
    startX: x,
    startY: y,
    plotY: y,
    lastX: x,
    lastY: y,
  };
}

/**
 * Advances a single-finger plot touch. While movement stays within `TAP_SLOP`,
 * the gesture remains pending so vertical scrolls never flash a tooltip on
 * touchdown. Once travel passes `TAP_SLOP`, a clearly horizontal drag on the
 * plot becomes a scrub; anything else becomes a scroll.
 */
export function moveTouch(
  g: TouchGesture,
  x: number,
  y: number,
  onPlotNow: boolean,
): TouchGesture {
  const plotY = onPlotNow ? y : g.plotY;
  if (g.mode !== "pending") return { ...g, lastX: x, lastY: y, plotY };
  const dx = x - g.startX;
  const dy = y - g.startY;
  if (Math.hypot(dx, dy) <= TAP_SLOP) {
    return { ...g, lastX: x, lastY: y, plotY };
  }
  const mode: TouchMode =
    g.onPlot && Math.abs(dx) > Math.abs(dy) * SCRUB_SLOPE ? "scrub" : "scroll";
  return { ...g, mode, lastX: x, lastY: y, plotY };
}

/**
 * Touch handling for chart tooltips. Zrender maps every `touchstart` and
 * `touchmove` straight to `mousemove`, which flashes the tooltip whenever a
 * finger lands on a chart to scroll the page.
 *
 * Here touches outside the zoom slider are intercepted before zrender sees
 * them: a tap shows the tooltip on lift, a horizontal scrub on the plot shows
 * and tracks it until lift, and a vertical scroll, pinch, or page scroll hides
 * it without ever opening it. Touches on the slider pass through to zrender.
 */
export function attachTouchTooltip(el: HTMLElement, chart: ECharts) {
  const hide = () => hideTooltip(chart);
  let gesture: TouchGesture | null = null;
  let onSlider = false;

  const localPoint = (t: globalThis.Touch): [number, number] => {
    const box = el.getBoundingClientRect();
    return [t.clientX - box.left, t.clientY - box.top];
  };

  const touchStart = (e: TouchEvent) => {
    if (e.touches.length > 1) {
      if (gesture) {
        gesture = { ...gesture, mode: "cancelled" };
        e.stopPropagation();
      }
      hide();
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    const [x, y] = localPoint(t);
    const onPlot = isOnPlot(chart, x, y);
    if (!onPlot && isOnSlider(chart, el, y)) {
      gesture = null;
      onSlider = true;
      return;
    }
    onSlider = false;
    gesture = beginTouch(x, y, onPlot);
    e.stopPropagation();
  };

  const touchMove = (e: TouchEvent) => {
    if (onSlider || !gesture) return;
    e.stopPropagation();
    if (e.touches.length > 1) {
      gesture = { ...gesture, mode: "cancelled" };
      hide();
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    const [x, y] = localPoint(t);
    const prevMode = gesture.mode;
    gesture = moveTouch(gesture, x, y, isOnPlot(chart, x, y));
    if (gesture.mode === "scrub") {
      if (e.cancelable) e.preventDefault();
      showTooltipAt(chart, gesture.lastX, gesture.plotY);
    } else if (gesture.mode === "scroll" && prevMode === "pending") {
      hide();
    }
  };

  const touchCancel = (e: TouchEvent) => {
    if (onSlider) {
      onSlider = false;
      setTimeout(hide);
      return;
    }
    if (!gesture) return;
    e.stopPropagation();
    gesture = null;
    hide();
  };

  const pointerCancel = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    if (gesture) gesture = { ...gesture, mode: "cancelled" };
    hide();
  };

  const touchEnd = (e: TouchEvent) => {
    if (e.touches.length > 0) return;
    if (onSlider) {
      onSlider = false;
      setTimeout(hide);
      return;
    }
    if (!gesture) return;
    e.stopPropagation();
    const done = gesture;
    gesture = null;
    if (done.mode === "pending") {
      if (done.onPlot) showTooltipAt(chart, done.lastX, done.lastY);
      else hide();
    } else if (done.mode === "scroll" || done.mode === "cancelled") {
      hide();
    }
  };

  const onScroll = (e: Event) => {
    const target = e.target;
    if (
      target === document ||
      (target instanceof Node && target.contains(el))
    ) {
      if (gesture && gesture.mode === "pending") {
        gesture = { ...gesture, mode: "cancelled" };
      }
      hide();
    }
  };

  const pressOutside = (e: PointerEvent) => {
    if (!el.contains(e.target as Node)) hide();
  };

  const capturePassive = { capture: true, passive: true } as const;
  const captureActive = { capture: true, passive: false } as const;
  el.addEventListener("touchstart", touchStart, capturePassive);
  el.addEventListener("touchmove", touchMove, captureActive);
  el.addEventListener("touchend", touchEnd, capturePassive);
  el.addEventListener("touchcancel", touchCancel, capturePassive);
  el.addEventListener("pointercancel", pointerCancel, capturePassive);
  document.addEventListener("scroll", onScroll, capturePassive);
  document.addEventListener("pointerdown", pressOutside, { capture: true });
  chart.on("datazoom", hide);
  return () => {
    el.removeEventListener("touchstart", touchStart, capturePassive);
    el.removeEventListener("touchmove", touchMove, captureActive);
    el.removeEventListener("touchend", touchEnd, capturePassive);
    el.removeEventListener("touchcancel", touchCancel, capturePassive);
    el.removeEventListener("pointercancel", pointerCancel, capturePassive);
    document.removeEventListener("scroll", onScroll, capturePassive);
    document.removeEventListener("pointerdown", pressOutside, {
      capture: true,
    });
    if (!chart.isDisposed()) chart.off("datazoom", hide);
  };
}

/** Shows the axis tooltip and crosshair at `el`-local coordinates. */
function showTooltipAt(chart: ECharts, x: number, y: number) {
  if (chart.isDisposed()) return;
  chart.dispatchAction({
    type: "updateAxisPointer",
    currTrigger: "mousemove",
    x,
    y,
  });
}

/** Whether `[x, y]` lies inside any plot grid (including stacked panels). */
function isOnPlot(chart: ECharts, x: number, y: number): boolean {
  return chart.containPixel({ gridIndex: "all" }, [x, y]);
}

/** Whether `y` lies in the chart's bottom zoom-slider strip, if it has one. */
function isOnSlider(chart: ECharts, el: HTMLElement, y: number): boolean {
  const zooms = (chart.getOption() as { dataZoom?: { type?: string }[] })
    .dataZoom;
  return (
    !!zooms?.some((z) => z.type === "slider") &&
    y >= el.clientHeight - zoomSpace()
  );
}

/** The tooltip and its crosshair are separate: both must be hidden. */
export function hideTooltip(chart: ECharts) {
  if (chart.isDisposed()) return;
  chart.dispatchAction({ type: "hideTip" });
  chart.dispatchAction({ type: "updateAxisPointer", currTrigger: "leave" });
}

/** Horizontal clearance from the pointer: about half a fingertip. */
const SIDE_GAP = 28;
const ABOVE_GAP = 16;

/**
 * Where the tooltip goes, in px from the chart's top left: beside the
 * pointer on the side with more room, and above it where the chart has
 * room. A finger covers its touch point and everything below it, so the
 * tooltip is never placed below the pointer, nor across it unless there is
 * no other room. One too wide to go beside the pointer goes above it, past
 * the chart's top if need be, but not past `minTop`, where it would be
 * clipped.
 */
export function tooltipPosition(
  [x, y]: [number, number],
  [width, height]: [number, number],
  viewWidth: number,
  minTop: number,
): [number, number] {
  const above = y - height - ABOVE_GAP;
  const top = Math.max(0, minTop, above);
  const right = x + SIDE_GAP;
  const left = x - SIDE_GAP - width;
  const fitsRight = right + width <= viewWidth;
  const fitsLeft = left >= 0;
  if (fitsRight && (!fitsLeft || x < viewWidth / 2)) return [right, top];
  if (fitsLeft) return [left, top];
  return [
    Math.max(0, Math.min(x - width / 2, viewWidth - width)),
    Math.max(minTop, above),
  ];
}

/**
 * Tooltip options for the chart in `el`, set once at init and kept by later
 * merges. The tooltip stays in `el` and overflows it upwards. `appendTo`
 * would avoid clipping by the scroll container, but zrender 6 keeps reusing
 * the chart-to-container transform from before the chart last moved, so
 * the tooltip lands off by however far the screen has scrolled since.
 */
export function tooltipPlacement(el: HTMLElement): TooltipComponentOption {
  return {
    position: (point, _params, _dom, _rect, size) =>
      tooltipPosition(
        point,
        size.contentSize,
        size.viewSize[0],
        clipTop(el) - el.getBoundingClientRect().top,
      ),
  };
}

/** The top of the window or of the nearest ancestor that clips `el`. */
function clipTop(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).overflowY !== "visible")
      return Math.max(0, p.getBoundingClientRect().top);
  }
  return 0;
}

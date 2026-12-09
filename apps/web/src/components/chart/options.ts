import type {
  DataZoomComponentOption,
  GridComponentOption,
  TooltipComponentOption,
  XAXisComponentOption,
  YAXisComponentOption,
} from "echarts";
import { i18n } from "../../i18n/index.ts";
import { echarts } from "./echarts.ts";
import {
  finePointer,
  SLIDER_HEIGHT,
  showZoomSlider,
  zoomSpace,
} from "./layout.ts";
import type { ChartTheme } from "./theme.ts";

/* Shared look of every chart: the theme's tokens on ECharts' options. */

export const MIN_ZOOM_SPAN = 30 * 24 * 3600_000;

export const alpha = (color: string, a: number) =>
  echarts.color.modifyAlpha(color, a) ?? color;

export function axisText(theme: ChartTheme) {
  return {
    color: theme.colors["ink-muted"],
    fontFamily: theme.font,
    fontSize: 12,
  };
}

export function baseOption(theme: ChartTheme) {
  return {
    animation: false,
    textStyle: { fontFamily: theme.font },
  };
}

/** The plot area; `zoomable` leaves room for the slider when it is shown. */
export function grid(
  zoomable: boolean,
  slider = showZoomSlider(),
): GridComponentOption {
  return {
    left: 0,
    right: 4,
    top: 10,
    bottom: zoomable ? zoomSpace(slider) : 0,
    outerBoundsMode: "same",
    outerBoundsContain: "axisLabel",
  };
}

export function timeAxis(theme: ChartTheme): XAXisComponentOption {
  return {
    type: "time",
    min: "dataMin",
    max: "dataMax",
    axisLine: { lineStyle: { color: theme.rule } },
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: {
      ...axisText(theme),
      hideOverlap: true,
      // Zoomed to weeks, a bare "15" doesn't say which month.
      formatter: { day: i18n.t("ui.chart.axisDay") },
    },
    axisPointer: { snap: true },
  };
}

export function valueAxis(
  theme: ChartTheme,
  formatValue: (v: number) => string,
): YAXisComponentOption {
  return {
    type: "value",
    splitNumber: 4,
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: theme.rule, width: 1 } },
    axisLabel: { ...axisText(theme), formatter: (v: number) => formatValue(v) },
  };
}

export function tooltip(
  theme: ChartTheme,
  pointer: "line" | "shadow",
  compact = false,
): TooltipComponentOption {
  const maxWidth = compact ? 260 : 360;
  return {
    trigger: "axis",
    transitionDuration: 0,
    hideDelay: 0,
    backgroundColor: theme.raised,
    borderColor: theme.rule,
    borderWidth: 1,
    padding: compact ? [4, 8] : [6, 10],
    textStyle: {
      color: theme.colors.ink,
      fontFamily: theme.font,
      fontSize: compact ? 12 : 13,
      lineHeight: compact ? 16 : 19,
    },
    extraCssText: [
      "border-radius: 8px",
      "box-shadow: 0 2px 8px rgb(0 0 0 / 0.15)",
      "box-sizing: border-box",
      `max-width: min(${maxWidth}px, calc(100% - 16px))`,
    ].join("; "),
    axisPointer:
      pointer === "line"
        ? {
            type: "line",
            lineStyle: {
              color: theme.colors["ink-muted"],
              width: 1,
              type: "solid",
            },
          }
        : { type: "shadow", shadowStyle: { color: alpha(theme.rule, 0.5) } },
  };
}

/**
 * A bar with stubs above and below, like ECharts' default handle but wider,
 * in a 40-unit-tall box that `handleSize` scales to the slider's height.
 * ECharts hit-tests a handle by its bounding box, which includes the bare
 * moveTo points, so those widen the target to `hitHalfWidth` either side
 * without drawing anything.
 */
function handleIcon(hitHalfWidth: number) {
  const bar =
    "M-3,10a2,2,0,0,1,2-2h2a2,2,0,0,1,2,2v20a2,2,0,0,1-2,2h-2a2,2,0,0,1-2-2Z";
  const stubs = "M0,0V8M0,32V40";
  return `path://M${-hitHalfWidth},20M${hitHalfWidth},20${stubs}${bar}`;
}

/**
 * Ctrl+wheel zoom and mouse-drag pan; desktop viewports also get a slider
 * below the plot, while touch and narrow viewports keep that height for the
 * plot and rely on pinch zoom (`attachPinchZoom`). A one-finger drag must not
 * pan: it would fight the page's vertical scroll, so on touch screens it moves
 * the crosshair instead. `preventDefaultMouseMove: false` matters even then,
 * because ECharts calls `preventDefault` on a drag before checking
 * `moveOnMouseMove`.
 */
export function zoomOptions(
  theme: ChartTheme,
  xAxisIndex: number | number[] = 0,
  slider = showZoomSlider(),
): DataZoomComponentOption[] {
  const fine = finePointer();
  const ink = theme.colors.ink;
  const muted = theme.colors["ink-muted"];
  const inside: DataZoomComponentOption = {
    type: "inside",
    xAxisIndex,
    filterMode: "filter",
    zoomOnMouseWheel: "ctrl",
    moveOnMouseWheel: false,
    moveOnMouseMove: fine,
    preventDefaultMouseMove: false,
    minValueSpan: MIN_ZOOM_SPAN,
  };
  if (!slider) return [inside];
  return [
    inside,
    {
      type: "slider",
      xAxisIndex,
      filterMode: "filter",
      // A zoom re-renders the chart with a new trend, and that rebuilds the
      // handles from the last dispatched range. With the default 100 ms
      // throttle, that range trails the pointer and the handles lag behind.
      throttle: 0,
      height: SLIDER_HEIGHT,
      bottom: 2,
      // Room for half of each handle's hit area at the ends.
      left: 2,
      right: 6,
      // Brushing makes the filler inert and leaves only a thin strip along
      // its top edge for moving the window.
      brushSelect: false,
      showDetail: false,
      borderColor: theme.rule,
      borderRadius: 6,
      backgroundColor: "transparent",
      fillerColor: alpha(ink, 0.08),
      dataBackground: {
        lineStyle: { color: muted, width: 1, opacity: 0.5 },
        areaStyle: { opacity: 0 },
      },
      selectedDataBackground: {
        lineStyle: { color: ink, width: 1, opacity: 0.7 },
        areaStyle: { opacity: 0 },
      },
      handleIcon: handleIcon(14),
      handleSize: "100%",
      handleStyle: { color: theme.raised, borderColor: muted, borderWidth: 1 },
      emphasis: {
        handleStyle: { borderColor: ink },
      },
    },
  ];
}

/** HTML for a tooltip: a muted heading, then single-line rows that truncate to fit. */
export function tooltipHtml(
  theme: ChartTheme,
  heading: string,
  lines: {
    color?: string | undefined;
    label?: string | undefined;
    value: string;
    detail?: string | undefined;
  }[],
  compact = false,
) {
  const enc = echarts.format.encodeHTML;
  const muted = theme.colors["ink-muted"];
  const headStyle = compact
    ? `color:${muted};font-size:11px;line-height:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`
    : `color:${muted};font-size:12px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`;
  const dotSize = compact ? 7 : 8;
  const head = `<div style="${headStyle}">${enc(heading)}</div>`;
  const body = lines
    .map((l) => {
      const dot = l.color
        ? `<span style="display:inline-block;width:${dotSize}px;height:${dotSize}px;border-radius:999px;flex-shrink:0;align-self:center;background:${l.color}"></span>`
        : "";
      const label = l.label
        ? `<span style="min-width:0;flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${enc(l.label)}</span>`
        : "";
      const detail = l.detail
        ? `<span style="min-width:0;${l.label ? "flex:0 0 auto;max-width:55%;" : "flex:0 1 auto;"}overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${muted}">· ${enc(l.detail)}</span>`
        : "";
      return `<div style="display:flex;align-items:baseline;gap:5px;min-width:0;font-variant-numeric:tabular-nums">${dot}${label}<b style="flex-shrink:0;font-weight:600;white-space:nowrap">${enc(l.value)}</b>${detail}</div>`;
    })
    .join("");
  return head + body;
}

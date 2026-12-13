import { clsx } from "clsx";
import {
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { ChartHeight, ChartResize } from "./types.ts";

export const DEFAULT_HEIGHT = 260;

const KEY_STEP = 24;
const KEY_BIG_STEP = 72;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * The chart's box. A zoomable chart's axis labels don't say which year or
 * days are in view, so `range` states them in a row above the box. The zoom
 * reset button goes in that row too: `role="img"` can't contain controls,
 * and in the row it doesn't cover the plot.
 */
export function ChartFrame(props: {
  label: string;
  height: ChartHeight | undefined;
  /** Minimum height when `height === "fill"`; taller content scrolls vertically. */
  minHeight?: number | undefined;
  chartRef?: Ref<HTMLDivElement>;
  range?: string | undefined;
  onReset?: (() => void) | undefined;
  resize?: ChartResize | undefined;
  /**
   * Called synchronously before paint when the chart box height changes.
   * `live` is true during a rAF drag tick and false from the layout-effect sync.
   */
  onResizeCommit?: ((height?: number, live?: boolean) => void) | undefined;
}) {
  const { t } = useTranslation();
  const fill = props.height === "fill";
  const resizable = !fill && Boolean(props.resize);
  const baseHeight =
    typeof props.height === "number" ? props.height : DEFAULT_HEIGHT;
  const [dragging, setDragging] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const commitResize = useEffectEvent((height?: number, live?: boolean) => {
    props.onResizeCommit?.(height, live);
  });

  // Sync the DOM back to `baseHeight` and flush ECharts synchronously before
  // paint whenever no drag is active, even if `onResize` was cancelled,
  // ignored, or snapped to a nearby panel height.
  useLayoutEffect(() => {
    if (dragging && resizable) return;
    if (!fill && boxRef.current) {
      boxRef.current.style.height = `${baseHeight}px`;
    }
    commitResize(fill ? undefined : baseHeight, false);
  }, [fill, dragging, baseHeight, resizable]);

  const onDragStart = () => {
    setDragging(true);
  };

  // Updating the box height directly in rAF avoids React re-renders on every
  // pointermove while keeping the chart crisp at every frame with no release
  // flash.
  const onDragPreview = (height: number) => {
    if (boxRef.current) boxRef.current.style.height = `${height}px`;
    commitResize(height, true);
  };

  const onDragEnd = () => {
    setDragging(false);
  };

  const canvas = (
    <div
      ref={props.chartRef}
      role="img"
      aria-label={props.label}
      className="size-full touch-pan-y"
    />
  );
  const box =
    fill && props.minHeight !== undefined ? (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative h-full" style={{ minHeight: props.minHeight }}>
          {canvas}
        </div>
      </div>
    ) : (
      <div
        ref={boxRef}
        className={clsx("relative", fill && "min-h-0 flex-1")}
        style={fill ? undefined : { height: baseHeight }}
      >
        {canvas}
      </div>
    );
  const handle =
    !fill && props.resize ? (
      <ResizeHandle
        label={props.label}
        baseHeight={baseHeight}
        dragging={dragging}
        resize={props.resize}
        onDragStart={onDragStart}
        onDragPreview={onDragPreview}
        onDragEnd={onDragEnd}
      />
    ) : null;
  if (props.range === undefined && !props.onReset) {
    return handle ? (
      <>
        {box}
        {handle}
      </>
    ) : (
      box
    );
  }
  return (
    <>
      <div className="flex h-5 shrink-0 items-center justify-between gap-2 text-xs">
        <span className="tabular truncate text-ink-muted">{props.range}</span>
        {props.onReset && (
          // The row is 20 px; the pseudo-element makes a finger-sized target,
          // above the chart's top padding.
          <button
            type="button"
            className="relative z-10 shrink-0 font-medium text-ink underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3"
            onClick={props.onReset}
          >
            {t("ui.chart.showAll")}
          </button>
        )}
      </div>
      {box}
      {handle}
    </>
  );
}

interface DragState {
  pointerId: number;
  startY: number;
  startHeight: number;
  latestHeight: number;
  raf: number | null;
}

function cancelPending(state: DragState | null) {
  if (state?.raf != null) {
    cancelAnimationFrame(state.raf);
    state.raf = null;
  }
}

/**
 * Bottom drag grip for resizing a chart vertically. Only the centered grip
 * catches touch drags so vertical scrolling along either edge keeps working;
 * mice get the whole bottom edge.
 */
function ResizeHandle(props: {
  label: string;
  baseHeight: number;
  dragging: boolean;
  resize: ChartResize;
  onDragStart: () => void;
  onDragPreview: (height: number) => void;
  onDragEnd: () => void;
}) {
  const { t } = useTranslation();
  const { resize, baseHeight } = props;
  const drag = useRef<DragState | null>(null);
  const endDrag = useEffectEvent(() => props.onDragEnd());

  useEffect(
    () => () => {
      const state = drag.current;
      if (!state) return;
      cancelPending(state);
      drag.current = null;
      endDrag();
    },
    [],
  );

  const onPointerDown = (e: PointerEvent<HTMLHRElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests have no active pointer to capture.
    }
    drag.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: baseHeight,
      latestHeight: baseHeight,
      raf: null,
    };
    props.onDragStart();
  };

  const onPointerMove = (e: PointerEvent<HTMLHRElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const next = clamp(
      Math.round(state.startHeight + (e.clientY - state.startY)),
      resize.min,
      resize.max,
    );
    if (next === state.latestHeight) return;
    state.latestHeight = next;
    e.currentTarget.setAttribute("aria-valuenow", String(next));
    e.currentTarget.setAttribute(
      "aria-valuetext",
      t("ui.chart.heightPx", { height: next }),
    );
    if (state.raf === null) {
      state.raf = requestAnimationFrame(() => {
        state.raf = null;
        if (drag.current !== state) return;
        props.onDragPreview(state.latestHeight);
      });
    }
  };

  const finish = (e: PointerEvent<HTMLHRElement>, commit: boolean) => {
    const state = drag.current;
    if (!state || state.pointerId !== e.pointerId) return;
    cancelPending(state);
    drag.current = null;
    e.currentTarget.setAttribute("aria-valuenow", String(baseHeight));
    e.currentTarget.setAttribute(
      "aria-valuetext",
      t("ui.chart.heightPx", { height: baseHeight }),
    );
    const changed = commit && state.latestHeight !== state.startHeight;
    if (changed) {
      resize.onResize(state.latestHeight);
    }
    props.onDragEnd();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLHRElement>) => {
    const step = e.shiftKey ? KEY_BIG_STEP : KEY_STEP;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      resize.onResize(clamp(baseHeight + step, resize.min, resize.max));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      resize.onResize(clamp(baseHeight - step, resize.min, resize.max));
    } else if (e.key === "PageDown") {
      e.preventDefault();
      resize.onResize(clamp(baseHeight + KEY_BIG_STEP, resize.min, resize.max));
    } else if (e.key === "PageUp") {
      e.preventDefault();
      resize.onResize(clamp(baseHeight - KEY_BIG_STEP, resize.min, resize.max));
    } else if (e.key === "Home" && resize.onReset) {
      e.preventDefault();
      resize.onReset();
    }
  };

  return (
    <hr
      aria-orientation="horizontal"
      aria-label={t("ui.chart.resize", { label: props.label })}
      aria-valuenow={baseHeight}
      aria-valuemin={resize.min}
      aria-valuemax={resize.max}
      aria-valuetext={t("ui.chart.heightPx", { height: baseHeight })}
      tabIndex={0}
      title={t("ui.chart.resizeHint")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, true)}
      onPointerCancel={(e) => finish(e, false)}
      onDoubleClick={() => resize.onReset?.()}
      onKeyDown={onKeyDown}
      className={clsx(
        "mx-auto mt-1 flex h-6 w-24 cursor-row-resize touch-none items-center justify-center rounded-lg border-0 bg-transparent select-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ink pointer-fine:h-5 pointer-fine:w-full",
        "after:h-1 after:w-10 after:rounded-full after:transition-colors",
        props.dragging
          ? "after:bg-ink"
          : "after:bg-rule hover:after:bg-ink-muted focus-visible:after:bg-ink",
      )}
    />
  );
}

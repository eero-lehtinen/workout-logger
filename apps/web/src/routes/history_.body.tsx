import { createFileRoute } from "@tanstack/react-router";
import { BodyPage } from "../features/body/body-page.tsx";
import { rememberedView, seriesRefs } from "../features/body/chart/series.ts";

export const Route = createFileRoute("/history_/body")({
  loader: async ({ context }) => {
    const [views] = await context.preload(
      ["chartViews"],
      ["settings"],
      ["metrics", { pointsFrom: null }],
      ["metrics", {}],
      ["exercises"],
    );
    const view = rememberedView(views);
    if (view) {
      await context.preload(["seriesPoints", { series: seriesRefs(view) }]);
    }
  },
  component: BodyPage,
});

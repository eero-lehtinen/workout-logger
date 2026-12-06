import { createFileRoute } from "@tanstack/react-router";
import { MetricPage } from "../features/body/metric-page.tsx";

export const Route = createFileRoute("/history_/body_/$metricId")({
  loader: ({ context, params }) =>
    context.preload(
      ["settings"],
      ["metricDetail", { metricId: params.metricId }],
      ["metrics", {}],
    ),
  component: MetricPage,
});

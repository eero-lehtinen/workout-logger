import { createFileRoute } from "@tanstack/react-router";
import { BodyPage } from "../features/body/body-page.tsx";

export const Route = createFileRoute("/history_/body")({
  loader: ({ context }) =>
    context.preload(
      ["settings"],
      ["metrics", { pointsFrom: null }],
      ["metrics", {}],
    ),
  component: BodyPage,
});

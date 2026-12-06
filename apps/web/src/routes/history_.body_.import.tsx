import { createFileRoute } from "@tanstack/react-router";
import { ImportPage } from "../features/body/import/import-page.tsx";

export const Route = createFileRoute("/history_/body_/import")({
  loader: ({ context }) => context.preload(["settings"], ["metrics", {}]),
  component: ImportPage,
});

import { createFileRoute, redirect } from "@tanstack/react-router";

// 最初は「QRで送信」を開く。
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/send" });
  },
});

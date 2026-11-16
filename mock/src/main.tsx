import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import "./index.css";

// GitHub Pages は SPA フォールバックが無いので、URL はハッシュ（#/send）にする。
const router = createRouter({ routeTree, history: createHashHistory() });

declare module "@tanstack/react-router"
{
  interface Register
  {
    router: typeof router;
  }
}

const root = document.getElementById("root");
if(root == null) throw new Error("#root が見つかりません。");
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);

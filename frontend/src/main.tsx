import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import * as Photon from "photon";
import { CodeFormatContext } from "@/photon/CodeFormatContext";
import { routeTree } from "@/routeTree.gen";
import "@/index.css";

// 静的に置くと SPA のフォールバックが無いので、URL はハッシュ（#/send）にする。
const router = createRouter({ routeTree, history: createHashHistory() });

declare module "@tanstack/react-router"
{
  interface Register
  {
    router: typeof router;
  }
}

// 2次元コードの形式は、アプリ全体で1つ。wasm は自分で配り、CDN へ取りに行かない。
const codeFormat = new Photon.QrCodeFormat({ wasmUrl });

const root = document.getElementById("root");
if(root == null)
{
  throw new Error("#root が見つからない");
}
createRoot(root).render(
  <StrictMode>
    <CodeFormatContext value={codeFormat}>
      <RouterProvider router={router} />
    </CodeFormatContext>
  </StrictMode>
);

import { test, expect } from "@playwright/test";

// 光学ループバック：アプリの送信QR(#qr)を仮想カメラに流し、受信モードで復元できるか。
// getUserMedia を #qr の captureStream に差し替え、実機カメラ無しに
// getUserMedia → video → jsQR → 復号 の実経路を通す。

const fakeCamera = () =>
{
  const fake = {
    kind: "videoinput",
    deviceId: "fake",
    label: "fake camera",
    groupId: "fake",
    toJSON: () => ({}),
  } as MediaDeviceInfo;
  navigator.mediaDevices.enumerateDevices = async () => [fake];
  navigator.mediaDevices.getUserMedia = async () =>
  {
    const canvas = document.getElementById("qr") as HTMLCanvasElement;
    return (canvas as unknown as { captureStream(fps: number): MediaStream }).captureStream(10);
  };
};

test("送信QR → 仮想カメラ → 受信で復元できる", async ({ page }) =>
{
  await page.addInitScript(fakeCamera);
  await page.goto("/");
  await page.fill("#txt", "PhotonRelay e2e optical loopback / 光学ループバック ".repeat(6));
  await page.click("#sendStart");
  await page.click("#tabRecv");
  await page.click("#camStart");
  await expect(page.locator("#recvStats")).toContainText("完了", { timeout: 20000 });
  await expect(page.locator("#dl")).toBeEnabled();
});

// エンジンを固定しても復元できる（WASM は同梱配信、jsQR は最後の受け皿）。
for(const engine of ["wasm", "jsqr"])
{
  test(`検出エンジン ${engine} で復元できる`, async ({ page }) =>
  {
    await page.addInitScript(fakeCamera);
    await page.goto("/");
    await page.fill("#txt", "engine check / エンジン確認 ".repeat(6));
    await page.click("#sendStart");
    await page.click("#tabRecv");
    await page.selectOption("#engine", engine);
    await page.click("#camStart");
    await expect(page.locator("#recvStats")).toContainText("完了", { timeout: 20000 });
  });
}

test("画像ファイルを送って受信側でプレビューされる", async ({ page }) =>
{
  await page.addInitScript(fakeCamera);
  await page.goto("/");
  // 1x1 PNG を画像ファイルとしてセット。
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
    "base64",
  );
  await page.setInputFiles("#file", { name: "pic.png", mimeType: "image/png", buffer: png });
  await page.click("#sendStart");
  await page.click("#tabRecv");
  await page.click("#camStart");
  // 封筒のファイル名が往復し、画像プレビューが出る。
  await expect(page.locator("#recvStats")).toContainText("pic.png", { timeout: 20000 });
  await expect(page.locator("#recvImg")).toBeVisible();
});

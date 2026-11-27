import * as fs from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

// 送信画面の2次元コードを、偽のカメラ（canvas の captureStream）で受信画面に流し、届いたものを確かめる。
// 送信画面を撮った絵を、そのまま受信画面のカメラの映像にする。本物のカメラ（ピント・映り込み）は見ない。

// 届くまで待つ長さ（ミリ秒）。
const RECEIVE_TIMEOUT = 90_000;

declare global
{
  interface Window
  {
    // 偽のカメラに1コマ映す（PNG の data URL）。
    showFakeFrame: (dataUrl: string) => Promise<void>;
  }
}

test("貼り付けたテキストが、QR で受信画面に届く", async ({ context }) => {
  // 準備。
  const text = "PhotonRelay の E2E。日本語と記号 !@#$%^&*() も通す。";
  const { sender, receiver } = await openPages(context);
  await sender.evaluate((pasted) => {
    const data = new DataTransfer();
    data.setData("text/plain", pasted);
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
  }, text);

  // 実行。
  await relay(sender, receiver, "受信したテキスト.txt");

  // 確認。
  await expect(receiver.getByText(text)).toBeVisible();
});

test("選んだファイルが、名前と中身そのままで受信画面に届く", async ({ context }) => {
  // 準備。
  const data = randomBytes(20 * 1024);
  const { sender, receiver } = await openPages(context);
  await sender.locator("input[type=file]").setInputFiles({
    name: "sample.bin",
    mimeType: "application/octet-stream",
    buffer: data,
  });

  // 実行。
  await relay(sender, receiver, "sample.bin");
  const download = receiver.waitForEvent("download");
  await receiver.getByRole("button", { name: "保存", exact: true }).click();
  const saved = await download;

  // 確認。
  expect(saved.suggestedFilename()).toBe("sample.bin");
  expect(await fs.readFile(await saved.path())).toEqual(data);
});

interface Pages
{
  readonly sender: Page;
  readonly receiver: Page;
}

// 送信画面と、偽のカメラを付けた受信画面を開く。受信はもう始めておく。
async function openPages(context: BrowserContext): Promise<Pages>
{
  const sender = await context.newPage();
  await sender.goto("/#/send");
  const receiver = await context.newPage();
  await receiver.addInitScript(installFakeCamera);
  await receiver.goto("/#/receive");
  await receiver.getByRole("button", { name: "受信を開始" }).click();
  return { sender, receiver };
}

// 送信を始め、送信画面の QR を撮っては受信画面のカメラに映す。name が受信画面に出たら止める。
async function relay(sender: Page, receiver: Page, name: string): Promise<void>
{
  await sender.getByRole("button", { name: "送信を開始" }).click();
  // 送信中の左の欄（Stage）。2次元コードを並べた所だけを撮る。
  const stage = sender.locator(".aspect-square").first();
  const received = receiver.getByText(name, { exact: true });
  const deadline = Date.now() + RECEIVE_TIMEOUT;
  while(!(await received.isVisible()))
  {
    if(Date.now() > deadline)
    {
      throw new Error(`${RECEIVE_TIMEOUT}ms 待っても ${name} が届かない`);
    }
    const png = await stage.screenshot();
    const dataUrl = `data:image/png;base64,${png.toString("base64")}`;
    await receiver.evaluate((url) => window.showFakeFrame(url), dataUrl);
  }
}

// 受信画面に入れる偽のカメラ。ページの中で動く（addInitScript）。
// getUserMedia は canvas の映像を返す。カメラらしく、絵を少し小さくして灰色の地の真ん中に置く。
function installFakeCamera(): void
{
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 960;
  const context = canvas.getContext("2d");
  if(context == null)
  {
    throw new Error("canvas の 2d が使えない");
  }
  context.fillStyle = "#3c3c3c";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const device = {
    deviceId: "fake-camera",
    groupId: "fake-camera",
    kind: "videoinput",
    label: "偽のカメラ",
    toJSON: () => ({}),
  } as MediaDeviceInfo;
  // 止めると映像の線が終わるので、開くたびに新しく作る。
  navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(30);
  navigator.mediaDevices.enumerateDevices = async () => [device];
  window.showFakeFrame = async (dataUrl) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const scale = (canvas.height * 0.8) / image.height;
    const width = image.width * scale;
    const height = image.height * scale;
    const left = (canvas.width - width) / 2;
    const top = (canvas.height - height) / 2;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, left, top, width, height);
  };
}

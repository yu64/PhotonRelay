import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Python版の手順の画面（/python/manual）が流す QR を撮り、本物の stage-0（client/iso/stage0.py）に
// 偽のカメラ（e2e/fake_camera.py）で読ませる。SHA-256 が画面と一致し、照合に y と答えると zip を展開して、
// relay.py が起動するかを見る。
// uv を使うので、uv が無ければ飛ばす。初回は uv がライブラリを入れるのでネットにつなぐ。

const run = promisify(execFile);

// 手順の画面が QR を切り替える間（ミリ秒。src/boot/useBootSender.ts の BOOT_INTERVAL と同じ）。
// ページの時計を止めておき、撮るたびにこれだけ進めて、次のコマを出す。
const BOOT_INTERVAL = 300;

// これだけ撮っても最初の QR に戻らなければ、撮るのをやめて落とす（いつまでも撮り続けないように）。
const MAX_FRAMES = 2_000;

// 撮るときの画素の倍率。偽のカメラは絵を 0.6 倍に縮めるので、1 倍（QR の欄が 373px）では
// 細かい QR が縮めたあとに読めないことがある。2 倍で撮り、縮めても1つの点が数 px あるようにする。
test.use({ deviceScaleFactor: 2 });

const hasUv = spawnSync("uv", ["--version"]).status === 0;

test("手順の画面の QR から、stage-0 が本体を戻して relay.py が起動する", async ({ page }) => {
  test.skip(!hasUv, "uv が無い");
  test.setTimeout(300_000);
  // 準備。
  const root = path.dirname(test.info().config.configFile ?? "");
  const work = await fs.mkdtemp(path.join(os.tmpdir(), "photonrelay-boot-"));
  const frames = path.join(work, "frames");
  const pc = path.join(work, "iso-pc");
  await fs.mkdir(frames);
  await fs.mkdir(pc);
  await fs.copyFile(path.join(root, "..", "client", "iso", "stage0.py"), path.join(pc, "boot.py"));
  await page.clock.install();
  await page.goto("/#/python/manual");
  const expected = await readShownSha256(page);
  // install の時計は進み続けるので、ここで止める（このあとは runFor でだけ進む）。
  await page.clock.pauseAt(Date.now() + 1_000);

  // 実行。
  await page.getByRole("button", { name: "送信を開始" }).click();
  const shots = await captureLap(page);
  for(const [i, shot] of shots.entries())
  {
    await fs.writeFile(path.join(frames, `f${String(i).padStart(4, "0")}.png`), shot);
  }
  const env = { ...process.env, PYTHONIOENCODING: "utf-8" };
  const camera = path.join(root, "e2e", "fake_camera.py");
  const stage0Run = run(
    "uv",
    ["run", "--with", "opencv-python", "--with", "pyzbar", "python", camera, frames, "boot.py"],
    { cwd: pc, env }
  );
  stage0Run.child.stdin?.end("y\n");
  const stage0 = await stage0Run;
  const relay = await run("uv", ["run", "relay.py", "--help"], { cwd: pc, env });

  // 確認。
  expect(stage0.stdout.split(/\r?\n/)).toContain(expected);
  await expect(fs.access(path.join(pc, "photonrelay", "optical.py"))).resolves.toBeUndefined();
  expect(relay.stdout).toContain("receive");
  await fs.rm(work, { recursive: true, force: true });
});

// 手順3に出ている SHA-256（4文字ずつ区切って出しているのを、つなげて読む）。
async function readShownSha256(page: Page): Promise<string>
{
  const step = page.locator("section", { has: page.getByRole("heading", { name: /SHA-256/ }) });
  const hash = step.locator(".font-mono");
  await expect(hash).not.toContainText("計算中");
  const hex = (await hash.textContent() ?? "").replace(/[^0-9a-f]/g, "");
  expect(hex).toHaveLength(64);
  return hex;
}

// QR の欄を1コマずつ、1周分撮る。止めた時計を BOOT_INTERVAL ずつ進めて、出たコマを撮る。
// 時計を進めないあいだは次のコマが出ないので、撮るのが遅くてもコマを取りこぼさない。
// 最初の QR に戻ったら1周を撮り終えている。ゲージの文字（何周目か）も 2周目 になっているはず。
async function captureLap(page: Page): Promise<Buffer[]>
{
  const stage = page.locator(".aspect-square").first();
  const code = stage.locator("svg");
  const shots: Buffer[] = [];
  const markups: string[] = [];
  while(true)
  {
    const previous = markups.at(-1) ?? "";
    await expect.poll(
      () => code.evaluate((svg) => svg.outerHTML),
      { message: `${shots.length + 1} コマ目の QR が出ない` }
    ).not.toBe(previous);
    const markup = await code.evaluate((svg) => svg.outerHTML);
    if(markup === markups[0])
    {
      break;
    }
    if(shots.length >= MAX_FRAMES)
    {
      throw new Error(`${MAX_FRAMES} コマ撮っても最初の QR に戻らない`);
    }
    markups.push(markup);
    shots.push(await stage.screenshot());
    await page.clock.runFor(BOOT_INTERVAL);
  }
  // 撮り損ねていないか。1周の中で同じ QR が2度出ず、ページの数えた周と、撮った周がそろう。
  expect(new Set(markups).size, "1周の中で同じ QR が2度出た").toBe(markups.length);
  await expect(page.getByText("送信中　2周目"), "撮った枚数と、ページの数えた1周の枚数が違う").toBeVisible();
  return shots;
}

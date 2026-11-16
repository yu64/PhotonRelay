// PhotonRelay 静的Webアプリ。光学アップロード（QR表示）／光学ダウンロード（カメラ復号）／
// P2P（WebRTC: PeerJS ブローカー or QR署名）。コーデックは photonrelay と同一仕様の TS 実装。

import qrcode from "qrcode-generator";
import jsQR from "jsqr";
import { Peer } from "peerjs";
import type { DataConnection } from "peerjs";
import { QrPeer } from "./p2p";
import * as fountain from "./codec/fountain";
import * as frame from "./codec/frame";
import { bytesToB64, b64ToBytes } from "./codec/b64";
import { wrap, unwrap } from "./envelope";
import { createQrDetector } from "./QrDetector";
import type { QrDetector, QrEngine } from "./QrDetector";

const engineLabel: Record<QrEngine, string> = {
  native: "ネイティブ",
  wasm: "WASM(zxing)",
};

// =============================================================================
// MARK: 共通

function $<T extends HTMLElement>(id: string): T
{
  return document.getElementById(id) as T;
}

async function sha256hex(bytes: Uint8Array): Promise<string>
{
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function download(bytes: Uint8Array, name: string): void
{
  const url = URL.createObjectURL(new Blob([bytes as BufferSource]));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}

// 2D コンテキストを取る。取れない環境は続行できないので例外にする。
function get2d(
  canvas: HTMLCanvasElement,
  options?: CanvasRenderingContext2DSettings
): CanvasRenderingContext2D
{
  const ctx = canvas.getContext("2d", options);
  if(ctx == null) throw new Error("2D コンテキストを取得できません。");
  return ctx;
}

// 復元に要るユニーク枚数の目安。LT は K 枚では足りず、K が小さいほど割増が大きい。
// 実測の中央値（K=10:1.50, 142:1.30, 1000:1.16, 3000:1.13）に合わせた近似式。
// 運しだいで目安を超えることもある（上限ではない）。
function estimateNeed(k: number): number
{
  return Math.ceil(k * (1 + 0.87 * Math.pow(k, -0.24)));
}

// 転送速度を読みやすい単位で表す。
function fmtRate(bytesPerSec: number): string
{
  if(bytesPerSec >= 1024) return (bytesPerSec / 1024).toFixed(1) + " KB/s";
  return bytesPerSec.toFixed(0) + " B/s";
}

function drawQr(canvas: HTMLCanvasElement, text: string, px: number): void
{
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const size = (n + quiet * 2) * px;
  canvas.width = size;
  canvas.height = size;
  const ctx = get2d(canvas);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#000";
  for(let r = 0; r < n; r++)
  {
    for(let c = 0; c < n; c++)
    {
      if(qr.isDark(r, c))
      {
        ctx.fillRect((c + quiet) * px, (r + quiet) * px, px, px);
      }
    }
  }
}

// Otsu 二値化。ボケ/グレアの中間調を潰して QR のエッジを立てる（前処理）。
function otsuBinary(img: ImageData): ImageData
{
  const d = img.data;
  const n = img.width * img.height;
  const hist = new Uint32Array(256);
  const lum = new Uint8Array(n);
  for(let p = 0, i = 0; p < n; p++, i += 4)
  {
    const y = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    lum[p] = y;
    hist[y]++;
  }
  let sum = 0;
  for(let t = 0; t < 256; t++)
  {
    sum += t * hist[t];
  }
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let thr = 127;
  for(let t = 0; t < 256; t++)
  {
    wB += hist[t];
    if(wB === 0)
    {
      continue;
    }
    const wF = n - wB;
    if(wF === 0)
    {
      break;
    }
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if(v > maxVar)
    {
      maxVar = v;
      thr = t;
    }
  }
  const out = new ImageData(img.width, img.height);
  const od = out.data;
  for(let p = 0, i = 0; p < n; p++, i += 4)
  {
    const v = (lum[p] > thr ? 255 : 0);
    od[i] = v;
    od[i + 1] = v;
    od[i + 2] = v;
    od[i + 3] = 255;
  }
  return out;
}

// 複数QRをグリッドに並べて描く。ネイティブ/WASM は1フレームで全部読むので実効が枚数倍になる。
function drawQrGrid(canvas: HTMLCanvasElement, texts: string[], px: number, ecc: string): void
{
  const quiet = 4;
  const gap = 2 * px;  // セル間に足す余白（隣のQRと取り違えないように）。
  const qrs = texts.map((t) => {
    const q = qrcode(0, ecc);
    q.addData(t);
    q.make();
    return q;
  });
  const cols = Math.ceil(Math.sqrt(qrs.length));
  const rows = Math.ceil(qrs.length / cols);
  let maxN = 1;
  for(const q of qrs)
  {
    maxN = Math.max(maxN, q.getModuleCount());
  }
  const cell = (maxN + quiet * 2) * px;
  canvas.width = cell * cols + gap * (cols - 1);
  canvas.height = cell * rows + gap * (rows - 1);
  const ctx = get2d(canvas);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  qrs.forEach((qr, idx) => {
    const ox = (idx % cols) * (cell + gap);
    const oy = Math.floor(idx / cols) * (cell + gap);
    const n = qr.getModuleCount();
    const pad = Math.floor((cell - (n + quiet * 2) * px) / 2);  // セル内で中央寄せ。
    for(let r = 0; r < n; r++)
    {
      for(let c = 0; c < n; c++)
      {
        if(qr.isDark(r, c))
        {
          ctx.fillRect(ox + pad + (c + quiet) * px, oy + pad + (r + quiet) * px, px, px);
        }
      }
    }
  });
}

// =============================================================================
// MARK: タブ

type Mode = "send" | "recv" | "p2p";
const panels: Record<Mode, HTMLElement> = {
  send: $("sendPanel"),
  recv: $("recvPanel"),
  p2p: $("p2pPanel"),
};
const tabs: Record<Mode, HTMLElement> = {
  send: $("tabSend"),
  recv: $("tabRecv"),
  p2p: $("tabP2P"),
};

function setMode(mode: Mode): void
{
  (Object.keys(panels) as Mode[]).forEach((key) => {
    panels[key].classList.toggle("hidden", key !== mode);
    tabs[key].classList.toggle("on", key === mode);
  });
  if(mode !== "recv")
  {
    stopCamera();
  }
}
tabs.send.onclick = () => setMode("send");
tabs.recv.onclick = () => { setMode("recv"); void initCameras(); };
tabs.p2p.onclick = () => setMode("p2p");

// =============================================================================
// MARK: 光学アップロード（送信）

let sendTimer: number | null = null;

async function getSendData(): Promise<{ name: string; data: Uint8Array }>
{
  const file = $<HTMLInputElement>("file").files?.[0];
  if(file)
  {
    return { name: file.name, data: new Uint8Array(await file.arrayBuffer()) };
  }
  return { name: "", data: new TextEncoder().encode($<HTMLTextAreaElement>("txt").value) };
}

$("sendStart").onclick = async () => {
  stopSend();
  const { name, data: raw } = await getSendData();
  if(raw.length === 0)
  {
    return;
  }
  const blockSize = Math.max(16, parseInt($<HTMLInputElement>("block").value, 10) || 96);
  const fps = Math.max(1, parseInt($<HTMLInputElement>("fps").value, 10) || 6);
  const px = Math.max(2, parseInt($<HTMLInputElement>("px").value, 10) || 8);
  // ファイル名（拡張子）を封筒に入れて一緒に運ぶ。
  const encoder = new fountain.Encoder(wrap(name, raw), blockSize);
  const sessionId = Math.floor(Math.random() * 65536);
  const sha = await sha256hex(raw);
  const grid = Math.max(1, parseInt($<HTMLInputElement>("grid").value, 10) || 1);
  const ecc = $<HTMLSelectElement>("ecc").value || "M";
  // 理論出力＝QR数×fps×ブロック長。実測の描画レートと並べて、タイマー落ちを見える化する。
  const theory = grid * fps * blockSize;
  const lapSec = estimateNeed(encoder.k) / (grid * fps);
  const base =
    `元データ <b>${raw.length}</b> B${(name ? ` (${name})` : "")} / K=<b>${encoder.k}</b>`
    + ` / sha256 ${sha.slice(0, 16)}…`;
  $("sendStats").innerHTML = base;
  let seed = 0;
  let ticks = 0;
  let rateT = performance.now();
  const tick = () => {
    ticks++;
    const now = performance.now();
    if(now - rateT >= 1000)
    {
      const realFps = ticks * 1000 / (now - rateT);
      const out = fmtRate(realFps * grid * blockSize);
      $("sendStats").innerHTML = base
        + `<br>描画 <b>${realFps.toFixed(1)}</b>fps（設定 ${fps}）`
        + ` · 出力 <b>${out}</b>（理論 ${fmtRate(theory)}）`
        + ` · 復元の目安 ${estimateNeed(encoder.k)}枚 ≈ ${lapSec.toFixed(1)}s`;
      ticks = 0;
      rateT = now;
    }
    const texts: string[] = [];
    for(let i = 0; i < grid; i++)
    {
      const wire = frame.encode({
        type: frame.PacketType.DATA,
        session_id: sessionId,
        seed,
        k: encoder.k,
        total_len: encoder.totalLen,
        payload: encoder.symbol(seed),
      });
      seed++;
      texts.push(bytesToB64(wire));
    }
    drawQrGrid($<HTMLCanvasElement>("qr"), texts, px, ecc);
  };
  tick();
  sendTimer = window.setInterval(tick, 1000 / fps);
};
$("sendStop").onclick = stopSend;
// 全画面にすると QR が画面いっぱいに拡大され、カメラ側の1モジュールあたり画素が増える。
$("sendFull").onclick = () => void $("qr").requestFullscreen();

function stopSend(): void
{
  if(sendTimer !== null)
  {
    clearInterval(sendTimer);
    sendTimer = null;
  }
}

// =============================================================================
// MARK: 光学ダウンロード（受信）

let stream: MediaStream | null = null;
let scanning = false;
let decoder: fountain.Decoder | null = null;
let recvDone = false;
let scans = 0;
let hits = 0;
let scanLast = 0;
let scanFps = 0;
let workCanvas: HTMLCanvasElement | null = null;
let detector: QrDetector | null = null;
let currentSession = -1;
let seenSeeds = new Set<number>();
// 計測用。readsOk=CRC通過（重複込み）、readsBad=フレーム不正、dupReads=重複、
// recvStartT=最初のユニーク受信時刻、symbolBytes=1シンボルのペイロード長。
let readsOk = 0;
let readsBad = 0;
let dupReads = 0;
let recvStartT = 0;
let symbolBytes = 0;
// カメラ実フレームレート（rVFC の presentedFrames から算出）。
let camFps = 0;
let lastPresented = 0;
let lastPresentedT = 0;

// 転送単位の状態を初期化する（カメラ開始・リセット・新セッション検出で共通）。
function resetTransfer(): void
{
  decoder = null;
  recvDone = false;
  currentSession = -1;
  seenSeeds = new Set<number>();
  hits = 0;
  readsOk = 0;
  readsBad = 0;
  dupReads = 0;
  recvStartT = 0;
  symbolBytes = 0;
}

async function initCameras(): Promise<void>
{
  try
  {
    if(!stream)
    {
      const tmp = await navigator.mediaDevices.getUserMedia({ video: true });
      tmp.getTracks().forEach((t) => t.stop());
    }
    const devs = (await navigator.mediaDevices.enumerateDevices())
      .filter((d) => d.kind === "videoinput");
    const sel = $<HTMLSelectElement>("cam");
    sel.innerHTML = "";
    devs.forEach((d, i) => {
      const o = document.createElement("option");
      o.value = d.deviceId;
      o.textContent = d.label || ("カメラ " + (i + 1));
      sel.appendChild(o);
    });
  }
  catch(e)
  {
    $("recvStats").textContent = "カメラ列挙に失敗: " + (e as Error).message;
  }
}

$("camStart").onclick = async () => {
  stopCamera();
  const id = $<HTMLSelectElement>("cam").value;
  const video = $<HTMLVideoElement>("video");
  const vid: MediaTrackConstraints = (
    id
      ? { deviceId: { exact: id } }
      : { facingMode: { ideal: "environment" } }
  );
  const [resW, resH] = ($<HTMLSelectElement>("camRes").value || "1920x1080")
    .split("x").map((v) => parseInt(v, 10));
  vid.width = { ideal: resW || 1920 };
  vid.height = { ideal: resH || 1080 };
  // 連続オートフォーカス（対応カメラのみ。固定焦点なら距離で合わせる）。
  // focusMode は lib.dom の型に無いため、ここだけ型を広げる。
  const focus = { focusMode: "continuous" } as MediaTrackConstraintSet;
  vid.advanced = [focus];
  try
  {
    stream = await navigator.mediaDevices.getUserMedia({ video: vid });
    video.srcObject = stream;
    await video.play();
    scanning = true;
    scans = 0;
    scanLast = 0;
    scanFps = 0;
    camFps = 0;
    lastPresented = 0;
    lastPresentedT = 0;
    resetTransfer();
    // 自動ならネイティブ → WASM(zxing) → jsQR の順。指定時はそれだけを使う。
    const engine = $<HTMLSelectElement>("engine").value;
    detector = (engine === "jsqr" ? null : await createQrDetector(toQrEngine(engine)));
    void scanLoop();
  }
  catch(e)
  {
    $("recvStats").textContent = "カメラ起動失敗: " + (e as Error).message;
  }
};
$("camStop").onclick = stopCamera;

// 選択肢の値を検出エンジンに直す（"auto" などは指定なし）。
function toQrEngine(value: string): QrEngine | undefined
{
  if(value === "native" || value === "wasm") return value;
  return undefined;
}

function stopCamera(): void
{
  scanning = false;
  if(stream)
  {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
}

$("recvReset").onclick = () => {
  resetTransfer();
  $<HTMLElement>("prog").style.width = "0%";
  $<HTMLButtonElement>("dl").disabled = true;
  clearPreview();
  $("recvStats").textContent = "リセット。";
};

// jsQR 経路（ネイティブも WASM も使えない時）。~1000px へ縮小＋二値化フォールバック。
function scanWithJsQr(video: HTMLVideoElement): string | null
{
  if(!workCanvas)
  {
    workCanvas = document.createElement("canvas");
  }
  const scale = Math.min(1, 1000 / video.videoWidth);
  workCanvas.width = Math.round(video.videoWidth * scale);
  workCanvas.height = Math.round(video.videoHeight * scale);
  const ctx = get2d(workCanvas, { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, workCanvas.width, workCanvas.height);
  const img = ctx.getImageData(0, 0, workCanvas.width, workCanvas.height);
  const w = workCanvas.width;
  const h = workCanvas.height;
  const opts = { inversionAttempts: "dontInvert" as const };
  let res = jsQR(img.data, w, h, opts);
  if(!res && $<HTMLInputElement>("enhance").checked)
  {
    res = jsQR(otsuBinary(img).data, w, h, opts);
  }
  return (res ? res.data : null);
}

async function scanLoop(): Promise<void>
{
  if(!scanning)
  {
    return;
  }
  const video = $<HTMLVideoElement>("video");
  if(video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth)
  {
    let found = false;
    if(detector)
    {
      try
      {
        // 動画を直接読む。1フレームに複数QRがあれば全部返るので全部取り込む。
        for(const text of await detector.detect(video))
        {
          found = true;
          if(!recvDone)
          {
            onQr(text);
          }
        }
      }
      catch
      {
        detector = null;
      }
    }
    if(!detector)
    {
      const text = scanWithJsQr(video);
      if(text)
      {
        found = true;
        if(!recvDone)
        {
          onQr(text);
        }
      }
    }
    scans++;
    const now = performance.now();
    if(scanLast)
    {
      scanFps = scanFps * 0.85 + (1000 / (now - scanLast)) * 0.15;
    }
    scanLast = now;
    if(!recvDone)
    {
      $("recvStats").innerHTML = meterHtml(video, found);
    }
  }
  if(scanning)
  {
    scheduleScan(video);
  }
}

// rVFC があるか（無い環境では rAF で代用する）。
function hasRvfc(video: HTMLVideoElement): boolean
{
  return ("requestVideoFrameCallback" in video);
}

// rVFC があればカメラの新フレーム到着に合わせて走査する（同じフレームの二重走査を避ける）。
function scheduleScan(video: HTMLVideoElement): void
{
  if(!hasRvfc(video))
  {
    requestAnimationFrame(() => void scanLoop());
    return;
  }
  video.requestVideoFrameCallback((now, meta) => {
    updateCamFps(now, meta.presentedFrames);
    void scanLoop();
  });
}

// presentedFrames の増分からカメラ実fpsを出す（走査が追いつかず飛ばした分も数える）。
function updateCamFps(now: number, presented: number): void
{
  if(!lastPresentedT)
  {
    lastPresented = presented;
    lastPresentedT = now;
    return;
  }
  if(now - lastPresentedT < 500) return;
  const f = (presented - lastPresented) * 1000 / (now - lastPresentedT);
  camFps = (camFps ? camFps * 0.6 + f * 0.4 : f);
  lastPresented = presented;
  lastPresentedT = now;
}

// 受信メーター。読取の質（重複率・不正率）と実効速度・残り時間を並べる。
function meterHtml(video: HTMLVideoElement, found: boolean): string
{
  const engine = (detector ? engineLabel[detector.engine] : "jsQR");
  const sync = (hasRvfc(video) ? "rVFC" : "rAF");
  const foundHtml = (found ? "<span style=\"color:var(--ok)\">QR検出</span>" : "QR未検出");
  let html =
    `カメラ <b>${video.videoWidth}×${video.videoHeight}</b>（${engine}, ${sync}）`
    + (camFps ? ` · カメラ <b>${camFps.toFixed(0)}</b>fps` : "")
    + ` · 走査 <b>${scanFps.toFixed(0)}</b>fps · ${foundHtml}`;
  if(!decoder)
  {
    return html + (readsBad ? ` · 不正 ${readsBad}` : "");
  }
  const uniq = seenSeeds.size;
  const total = readsOk + readsBad;
  const need = estimateNeed(decoder.k);
  html += ` · 受信 <b>${uniq}</b> / 目安 ${need}枚（K=${decoder.k}）`;
  if(uniq > need)
  {
    html += " <span style=\"color:var(--warn)\">目安超え（LTは運で延びる。このまま続行）</span>";
  }
  if(total)
  {
    html += ` · 重複 ${(dupReads * 100 / total).toFixed(0)}%`;
    if(readsBad)
    {
      html += ` · 不正 ${(readsBad * 100 / total).toFixed(0)}%`;
    }
  }
  const elapsed = (recvStartT ? (performance.now() - recvStartT) / 1000 : 0);
  if(elapsed > 0.5)
  {
    const symRate = uniq / elapsed;
    html += ` · 実効 <b>${fmtRate(symRate * symbolBytes)}</b>`;
    const rest = need - uniq;
    if(rest > 0 && symRate > 0)
    {
      html += ` · 残り約 <b>${Math.ceil(rest / symRate)}</b>s`;
    }
  }
  return html;
}

function onQr(text: string): void
{
  let packet: frame.Packet;
  try
  {
    packet = frame.decode(b64ToBytes(text));
  }
  catch
  {
    readsBad++;  // 読めたが CRC/形式が不正（誤読）。
    return;
  }
  if(!decoder || packet.session_id !== currentSession)
  {
    // 新しい転送（セッション）を検出したらデコーダを作り直す。
    resetTransfer();
    currentSession = packet.session_id;
    decoder = new fountain.Decoder(packet.k, packet.total_len);
  }
  readsOk++;
  if(seenSeeds.has(packet.seed))
  {
    dupReads++;
    return;  // 同じ symbol の重複は捨てる（復号＝ユニーク数になる）。
  }
  if(!recvStartT)
  {
    recvStartT = performance.now();
    symbolBytes = packet.payload.length;
  }
  seenSeeds.add(packet.seed);
  hits++;
  const done = decoder.addSymbol(packet.seed, packet.payload);
  // LT は閾値付近まで復元が始まらないので、進捗は「受信ユニーク / 目安枚数」で見せる。
  const ratio = (done ? 1 : Math.min(0.99, seenSeeds.size / estimateNeed(decoder.k)));
  $<HTMLElement>("prog").style.width = (ratio * 100).toFixed(1) + "%";
  if(done)
  {
    void finishRecv();
  }
}

// UTF-8 として妥当ならテキスト、ダメなら null（バイナリ）。
function tryText(data: Uint8Array): string | null
{
  try
  {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  }
  catch
  {
    return null;
  }
}

let lastImgUrl: string | null = null;

// 画像ならそのMIMEを、違えば null（マジックバイト判定）。
function detectImageMime(b: Uint8Array): string | null
{
  if(b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
  {
    return "image/png";
  }
  if(b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
  {
    return "image/jpeg";
  }
  if(b.length > 3 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46)
  {
    return "image/gif";
  }
  if(b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
  {
    return "image/webp";
  }
  if(b.length > 2 && b[0] === 0x42 && b[1] === 0x4d)
  {
    return "image/bmp";
  }
  return null;
}

function clearPreview(): void
{
  const out = $<HTMLTextAreaElement>("recvOut");
  const img = $<HTMLImageElement>("recvImg");
  out.value = "";
  out.classList.add("hidden");
  img.classList.add("hidden");
  img.removeAttribute("src");
  if(lastImgUrl)
  {
    URL.revokeObjectURL(lastImgUrl);
    lastImgUrl = null;
  }
}

// 封筒に名前が無いときの保存名（画像なら拡張子、テキストなら .txt）。
function defaultFileName(mime: string | null, text: string | null): string
{
  if(mime != null) return "received." + mime.split("/")[1];
  if(text != null) return "received.txt";
  return "received.bin";
}

async function finishRecv(): Promise<void>
{
  // await 中に新セッションで状態が差し替わっても混ざらないよう、先に手元へ取る。
  const dec = decoder;
  if(dec == null) return;
  recvDone = true;
  const uniq = seenSeeds.size;
  const elapsed = (recvStartT ? (performance.now() - recvStartT) / 1000 : 0);
  const { name, data } = unwrap(dec.result());
  const sha = await sha256hex(data);
  const mime = detectImageMime(data);
  const text = (mime ? null : tryText(data));
  const fileName = name || defaultFileName(mime, text);
  const speed = (
    elapsed > 0
      ? ` / ${elapsed.toFixed(1)}s・平均 <b>${fmtRate(data.length / elapsed)}</b>`
        + `（${uniq}枚 = K×${(uniq / dec.k).toFixed(2)}）`
      : ""
  );
  $("recvStats").innerHTML =
    `完了 <b>${data.length}</b> B / <b>${fileName}</b> / sha256 ${sha.slice(0, 16)}…${speed}`;
  clearPreview();
  if(mime)
  {
    lastImgUrl = URL.createObjectURL(new Blob([data as BufferSource], { type: mime }));
    const img = $<HTMLImageElement>("recvImg");
    img.src = lastImgUrl;
    img.classList.remove("hidden");
  }
  else if(text !== null)
  {
    const out = $<HTMLTextAreaElement>("recvOut");
    out.value = text;
    out.classList.remove("hidden");
  }
  const dl = $<HTMLButtonElement>("dl");
  dl.disabled = false;
  dl.onclick = () => download(data, fileName);
}

// =============================================================================
// MARK: P2P（WebRTC: PeerJS ブローカー or QR署名）

let peer: Peer | null = null;
let conn: DataConnection | null = null;
let qrPeer: QrPeer | null = null;

let rxMeta: { name: string; size: number } | null = null;
let rxChunks: Uint8Array[] = [];
let rxGot = 0;

function p2pStatus(s: string): void
{
  $("p2pStats").textContent = s;
}

// 現在の経路（QR署名 or ブローカー）へ送る。制御はJSON文字列、チャンクはバイナリ。
function activeSend(data: string | ArrayBuffer): void
{
  if(qrPeer)
  {
    qrPeer.send(data);
  }
  else if(conn)
  {
    conn.send(data);
  }
}

async function sendSelectedFile(input: HTMLInputElement): Promise<void>
{
  const file = input.files?.[0];
  if(!file)
  {
    return;
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  activeSend(JSON.stringify({ kind: "meta", name: file.name, size: buf.length }));
  const chunk = 16 * 1024;
  for(let off = 0; off < buf.length; off += chunk)
  {
    activeSend(buf.slice(off, off + chunk).buffer);
    $<HTMLElement>("p2pProg").style.width =
      (100 * Math.min(off + chunk, buf.length) / buf.length) + "%";
    await new Promise((r) => setTimeout(r, 0));
  }
  activeSend(JSON.stringify({ kind: "done" }));
  p2pStatus(`送信完了 ${file.name}`);
}

function onP2PData(data: string | ArrayBuffer): void
{
  // 制御は文字列JSON、チャンクはバイナリ。
  if(typeof data === "string")
  {
    const m = JSON.parse(data) as { kind: string; name?: string; size?: number };
    if(m.kind === "meta")
    {
      rxMeta = { name: m.name ?? "received.bin", size: m.size ?? 0 };
      rxChunks = [];
      rxGot = 0;
      p2pStatus(`受信中 ${rxMeta.name}`);
      return;
    }
    if(m.kind === "done")
    {
      const total = new Uint8Array(rxGot);
      let off = 0;
      for(const c of rxChunks)
      {
        total.set(c, off);
        off += c.length;
      }
      const dl = $<HTMLButtonElement>("p2pDl");
      dl.disabled = false;
      dl.onclick = () => download(total, (rxMeta ? rxMeta.name : "received.bin"));
      p2pStatus(`受信完了 ${(rxMeta ? rxMeta.name : "")}（${rxGot} B）`);
      return;
    }
    return;
  }
  const u8 = new Uint8Array(data);
  rxChunks.push(u8);
  rxGot += u8.length;
  if(rxMeta)
  {
    $<HTMLElement>("p2pProg").style.width = (100 * rxGot / rxMeta.size) + "%";
  }
}

$("p2pSend").onclick = () => void sendSelectedFile($<HTMLInputElement>("p2pFile"));

// -----------------------------------------------------------------------------
// MARK: ブローカー（PeerJS）

// 準備済みの Peer を渡して onReady を呼ぶ（未接続なら open を待つ）。
function ensurePeer(onReady: (p: Peer) => void): void
{
  if(peer && peer.open)
  {
    onReady(peer);
    return;
  }
  if(!peer)
  {
    peer = new Peer();
    peer.on("open", (id) => { $<HTMLInputElement>("myId").value = id; });
    peer.on("connection", (c) => setupConn(c));
    peer.on("error", (e) => p2pStatus("PeerJS エラー: " + e.type));
  }
  const p = peer;
  p.on("open", () => onReady(p));
}

$("p2pCreate").onclick = () => ensurePeer(() => p2pStatus("ID発行済み。相手に伝えて接続を待つ。"));

$("p2pConnect").onclick = () => {
  const target = $<HTMLInputElement>("peerId").value.trim();
  if(!target)
  {
    return;
  }
  ensurePeer((p) => {
    setupConn(p.connect(target, { reliable: true }));
    p2pStatus("接続中…");
  });
};

function setupConn(c: DataConnection): void
{
  conn = c;
  qrPeer = null;
  c.on("open", () => {
    $<HTMLButtonElement>("p2pSend").disabled = false;
    p2pStatus("接続確立（ブローカー）。");
  });
  c.on("data", (d) => onP2PData(d as string | ArrayBuffer));
  c.on("close", () => p2pStatus("切断。"));
}

// -----------------------------------------------------------------------------
// MARK: QR署名（完全ローカル・カメラ持ち2端末）

let sdpSendTimer: number | null = null;
let sdpStream: MediaStream | null = null;
let sdpScanning = false;

function qrSig(s: string): void
{
  $("qrSigStats").textContent = s;
}

function bindQrPeer(p: QrPeer): void
{
  qrPeer = p;
  conn = null;
  p.onOpen = () => {
    $<HTMLButtonElement>("p2pSend").disabled = false;
    p2pStatus("接続確立（QR署名）。");
  };
  p.onData = (d) => onP2PData(d);
}

function opticalSendSdp(text: string): void
{
  stopSdpSend();
  const encoder = new fountain.Encoder(new TextEncoder().encode(text), 128);
  const sessionId = Math.floor(Math.random() * 65536);
  const canvas = $<HTMLCanvasElement>("sdpQr");
  let seed = 0;
  const tick = () => {
    const wire = frame.encode({
      type: frame.PacketType.DATA,
      session_id: sessionId,
      seed,
      k: encoder.k,
      total_len: encoder.totalLen,
      payload: encoder.symbol(seed),
    });
    seed++;
    drawQr(canvas, bytesToB64(wire), 5);
  };
  tick();
  sdpSendTimer = window.setInterval(tick, 150);
}

function stopSdpSend(): void
{
  if(sdpSendTimer !== null)
  {
    clearInterval(sdpSendTimer);
    sdpSendTimer = null;
  }
}

function stopSdpCam(): void
{
  sdpScanning = false;
  if(sdpStream)
  {
    sdpStream.getTracks().forEach((t) => t.stop());
    sdpStream = null;
  }
}

async function opticalReceiveSdp(): Promise<string>
{
  const video = $<HTMLVideoElement>("sdpVideo");
  sdpStream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });
  video.srcObject = sdpStream;
  await video.play();
  sdpScanning = true;
  const work = document.createElement("canvas");
  let dec: fountain.Decoder | null = null;
  return new Promise<string>((resolve) => {
    const loop = () => {
      if(!sdpScanning)
      {
        return;
      }
      requestAnimationFrame(loop);
      if(video.readyState !== video.HAVE_ENOUGH_DATA)
      {
        return;
      }
      const w = video.videoWidth;
      const h = video.videoHeight;
      if(!w || !h)
      {
        return;
      }
      work.width = w;
      work.height = h;
      const ctx = get2d(work, { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const res = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
      if(!res || !res.data)
      {
        return;
      }
      let packet: frame.Packet;
      try
      {
        packet = frame.decode(b64ToBytes(res.data));
      }
      catch
      {
        return;
      }
      if(!dec)
      {
        dec = new fountain.Decoder(packet.k, packet.total_len);
      }
      dec.addSymbol(packet.seed, packet.payload);
      qrSig(`QR署名: SDP受信 ${(dec.progress() * 100).toFixed(0)}%`);
      if(dec.isDone())
      {
        stopSdpCam();
        resolve(new TextDecoder().decode(dec.result()));
      }
    };
    loop();
  });
}

$("qrOffer").onclick = async () => {
  const p = new QrPeer();
  bindQrPeer(p);
  qrSig("QR署名(A): offer生成中…");
  opticalSendSdp(await p.createOffer());
  qrSig("QR署名(A): offerを表示中。相手に読ませ、answerをこのカメラへ向けて。");
  const answer = await opticalReceiveSdp();
  stopSdpSend();
  await p.acceptAnswer(answer);
  qrSig("QR署名(A): 接続待ち…");
};

$("qrAnswer").onclick = async () => {
  const p = new QrPeer();
  bindQrPeer(p);
  qrSig("QR署名(B): offerをカメラへ向けて…");
  const offer = await opticalReceiveSdp();
  qrSig("QR署名(B): answer生成中…");
  opticalSendSdp(await p.acceptOffer(offer));
  qrSig("QR署名(B): answerを表示中。相手に読ませて。");
};

$("qrStopCam").onclick = () => { stopSdpCam(); stopSdpSend(); };

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useCamera } from "@/receive/useCamera";
import type { CameraState } from "@/receive/useCamera";

// React に、act の中で動かしていると知らせる。
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// カメラの映像のトラックの偽物。end で、USB カメラを抜いたときのように終わらせる。
// 本物と同じく、stop では ended を起こさない。
class FakeTrack extends EventTarget
{
  public readonly kind = "video";
  public readyState: MediaStreamTrackState = "live";

  public stop(): void
  {
    this.readyState = "ended";
  }

  public end(): void
  {
    this.readyState = "ended";
    this.dispatchEvent(new Event("ended"));
  }

  public getSettings(): MediaTrackSettings
  {
    return {};
  }
}

class FakeStream
{
  public readonly track = new FakeTrack();

  public getTracks(): FakeTrack[]
  {
    return [this.track];
  }

  public getVideoTracks(): FakeTrack[]
  {
    return [this.track];
  }
}

// getUserMedia を頼まれた順に入れる。resolve で、開けたことにする。
const requests: { resolve: (stream: FakeStream) => void }[] = [];

let root: Root | null = null;
let state: CameraState | null = null;

interface ProbeProps
{
  readonly isActive: boolean;
  readonly deviceId: string | null;
}

function Probe(props: ProbeProps): null
{
  state = useCamera(props.isActive, props.deviceId, "HIGH");
  return null;
}

function current(): CameraState
{
  if(state == null)
  {
    throw new Error("まだ描いていない");
  }
  return state;
}

async function render(isActive: boolean, deviceId: string | null = null): Promise<void>
{
  await act(async () => root?.render(createElement(Probe, { isActive, deviceId })));
}

// 最後に頼まれた getUserMedia を開けたことにして、その映像を返す。
async function open(): Promise<FakeStream>
{
  const stream = new FakeStream();
  await act(async () => requests[requests.length - 1].resolve(stream));
  return stream;
}

describe("useCamera でカメラのトラックが終わったとき", () => {
  beforeEach(() => {
    requests.length = 0;
    state = null;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: () => new Promise<FakeStream>((resolve) => requests.push({ resolve })),
        enumerateDevices: () => Promise.resolve([]),
      },
    });
    root = createRoot(document.createElement("div"));
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
  });

  it("映像を外し、止まったことを案内する", async () => {
    await render(true);
    const stream = await open();

    await act(async () => stream.track.end());

    expect(current().stream).toBeNull();
    expect(current().error?.message).toContain("カメラが止まりました");
  });

  it("受信を止めたあとに古いトラックが終わっても変わらず、開始し直すと案内を消す", async () => {
    await render(true);
    const first = await open();
    await act(async () => first.track.end());

    await render(false);
    const stopped = current();
    await act(async () => first.track.end());
    const afterStopped = current();
    await render(true);
    const reopening = current();
    const second = await open();

    expect(stopped.error).toBeNull();
    expect(afterStopped.error).toBeNull();
    expect(reopening.error).toBeNull();
    expect(current().stream).toBe(second);
    expect(current().error).toBeNull();
  });

  it("カメラを切り替えたあとに古いトラックが終わっても、新しい映像のまま", async () => {
    await render(true, "front");
    const first = await open();
    await render(true, "back");
    const second = await open();

    await act(async () => first.track.end());

    expect(current().stream).toBe(second);
    expect(current().error).toBeNull();
  });
});

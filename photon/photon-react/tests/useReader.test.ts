import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { DataFormat, FrameEnvelopeFormat, TextDataFormat, type CodeFormat, type Detected } from "photon-core";
import { on, type ReadHandler } from "photon-react/on";
import { useReader } from "photon-react/useReader";

// 偽の2次元コード。detect のたびに、読ませたいものを1回分ずつ返す。
class FakeCode implements CodeFormat
{
  readonly detect = vi.fn(async (): Promise<readonly Detected[]> =>
  {
    const next = this.queue.shift();
    if(next instanceof Error || typeof next === "string")
    {
      throw next;
    }
    return (next ?? []).map((data, i) => ({ data, box: [{ x: i, y: 0 }, { x: i + 1, y: 0 }, { x: i + 1, y: 1 }, { x: i, y: 1 }] }));
  });

  private readonly queue: (readonly Uint8Array[] | Error | string)[] = [];

  draw(): never
  {
    throw new Error("使わない");
  }

  // 次の detect で返すもの。
  show(...next: (readonly Uint8Array[] | Error | string)[]): void
  {
    this.queue.push(...next);
  }
}

// read に渡す1コマ。偽の CodeFormat は中を見ない。
const IMAGE = {} as ImageBitmapSource;

// 送る側と同じように、形式で封筒に入れた断片。count を省くと、戻せる枚数より5枚多く（揃ったあとにも映り続ける分）。
function partsOf<T>(format: DataFormat<T, unknown>, content: T, count?: number): Uint8Array[]
{
  const { parts, completeCount } = format.envelope.split(format.encode(content), format.type);
  return parts.take(count ?? completeCount + 5).toArray();
}

// 封書（設計書 §9）の session_id（5〜6バイト目）。
function sessionOf(part: Uint8Array): number
{
  return (part[5] << 8) | part[6];
}

// partsOf と同じだが、others と別の送信になるまで作り直す（session_id は 16 ビットの乱数なので、たまに同じになる）。
function partsUnlike<T>(others: readonly Uint8Array[], format: DataFormat<T, unknown>, content: T, count?: number): Uint8Array[]
{
  const taken = new Set(others.map(sessionOf));
  for(;;)
  {
    const parts = partsOf(format, content, count);
    if(!taken.has(sessionOf(parts[0])))
    {
      return parts;
    }
  }
}

interface Props
{
  readonly handlers: readonly ReadHandler[];
  readonly isRunning: boolean;
  // 省くと render に渡したもの。
  readonly code?: FakeCode;
}

function render(code: FakeCode, initial: Props)
{
  let renders = 0;
  const hook = renderHook(
    (props: Props) =>
    {
      renders++;
      return useReader(props.handlers, { codeFormat: props.code ?? code, isRunning: props.isRunning });
    },
    { initialProps: initial }
  );
  return { ...hook, renders: () => renders };
}

// 1コマ読ませ、読み終わるまで待つ。
async function readFrame(state: { readonly current: { read(source: ImageBitmapSource): Promise<void> } }): Promise<void>
{
  await act(async () =>
  {
    await state.current.read(IMAGE);
  });
}

// 断片を1枚ずつ読ませる。
async function readAll(code: FakeCode, state: { readonly current: { read(source: ImageBitmapSource): Promise<void> } }, parts: readonly Uint8Array[]): Promise<void>
{
  for(const part of parts)
  {
    code.show([part]);
    await readFrame(state);
  }
}

const LONG_TEXT = "PhotonRelay ".repeat(200);

describe("useReader", () =>
{
  afterEach(() =>
  {
    cleanup();
    vi.restoreAllMocks();
  });

  it("揃ったら、形式で戻した値をハンドラに渡す", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(text))], isRunning: true });
    code.show(partsOf(DataFormat.TEXT, "hello", 1));
    await readFrame(result);
    expect(received).toEqual(["hello"]);
  });

  it("途中は進み具合を出し、揃ったら消す。揃ったあとに同じ送信が映っても二度は渡さない", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(text))], isRunning: true });
    const parts = partsOf(DataFormat.TEXT, LONG_TEXT);
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
    await readAll(code, result, parts.slice(0, 1));
    // LT は最初の1枚では1つも戻らないことが多いので、0 もありうる。
    const progress = result.current.getProgress(DataFormat.TEXT);
    expect(progress).not.toBeNull();
    expect(progress).toBeLessThan(1);
    await readAll(code, result, parts.slice(1));
    expect(received).toEqual([LONG_TEXT]);
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
  });

  it("1コマに1つの送信の断片が全部映っても、揃ったあとに途中が残らない", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(text))], isRunning: true });
    code.show(partsOf(DataFormat.TEXT, LONG_TEXT));
    await readFrame(result);
    expect(received).toEqual([LONG_TEXT]);
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
  });

  it("同じコマで、揃った送信のあとに同じ種類の別の送信が来たら、その途中は残す", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(text))], isRunning: true });
    const first = partsOf(DataFormat.TEXT, LONG_TEXT);
    const second = partsUnlike(first, DataFormat.TEXT, `${LONG_TEXT}!`, 1);
    await readAll(code, result, first.slice(0, -6));
    code.show([...first.slice(-6), ...second]);
    await readFrame(result);
    expect(received).toEqual([LONG_TEXT]);
    expect(result.current.getProgress(DataFormat.TEXT)).not.toBeNull();
  });

  it("同じ種類でも、封筒の設定が違う形式とは混ざらない", async () =>
  {
    const code = new FakeCode();
    const small = new TextDataFormat("photon.text", new FrameEnvelopeFormat(100));
    const byDefault: string[] = [];
    const bySmall: string[] = [];
    const { result } = render(code, {
      handlers: [on(DataFormat.TEXT, (text) => byDefault.push(text)), on(small, (text) => bySmall.push(text))],
      isRunning: true,
    });
    const parts = partsOf(small, LONG_TEXT);
    await readAll(code, result, parts.slice(0, 1));
    expect(result.current.getProgress(small)).not.toBeNull();
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
    await readAll(code, result, parts.slice(1));
    expect(bySmall).toEqual([LONG_TEXT]);
    expect(byDefault).toEqual([]);
  });

  it("1コマに映った全部を読み、位置を返す", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(text))], isRunning: true });
    const a = partsOf(DataFormat.TEXT, "a", 1);
    code.show([...a, ...partsUnlike(a, DataFormat.TEXT, "b", 1)]);
    await readFrame(result);
    expect(received.sort()).toEqual(["a", "b"]);
    expect(result.current.boxes).toHaveLength(2);
    expect(result.current.boxes[1][0]).toEqual({ x: 1, y: 0 });
  });

  it("ハンドラが投げても、同じコマで揃ったほかのものは渡し、投げたものは error にせず外へ出す", async () =>
  {
    const reported: unknown[] = [];
    vi.stubGlobal("reportError", (error: unknown) => reported.push(error));
    try
    {
      const code = new FakeCode();
      const received: string[] = [];
      const { result } = render(code, {
        handlers: [on(DataFormat.TEXT, (text) =>
        {
          if(text === "a")
          {
            throw new Error("ハンドラの失敗");
          }
          received.push(text);
        })],
        isRunning: true,
      });
      const a = partsOf(DataFormat.TEXT, "a", 1);
      code.show([...a, ...partsUnlike(a, DataFormat.TEXT, "b", 1)]);
      await readFrame(result);
      expect(received).toEqual(["b"]);
      expect(result.current.error).toBeNull();
      expect(reported).toHaveLength(1);
      expect((reported[0] as Error).message).toBe("ハンドラの失敗");
    }
    finally
    {
      vi.unstubAllGlobals();
    }
  });

  it("ハンドラを作り直して描き直しても、組み立ての途中を捨てず、揃ったときは最新のハンドラを呼ぶ", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const handlers = (): ReadHandler[] => [on(DataFormat.TEXT, (text) => received.push(`new:${text}`))];
    const { result, rerender } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(`old:${text}`))], isRunning: true });
    const parts = partsOf(DataFormat.TEXT, LONG_TEXT);
    await readAll(code, result, parts.slice(0, 1));
    const progress = result.current.getProgress(DataFormat.TEXT);
    rerender({ handlers: handlers(), isRunning: true });
    expect(result.current.getProgress(DataFormat.TEXT)).toBe(progress);
    for(const part of parts.slice(1))
    {
      await readAll(code, result, [part]);
      rerender({ handlers: handlers(), isRunning: true });
    }
    expect(received).toEqual([`new:${LONG_TEXT}`]);
  });

  it("動いているあいだに受け取る種類を足すと、その種類も届く", async () =>
  {
    const code = new FakeCode();
    const received: string[] = [];
    const text = on(DataFormat.TEXT, (value) => received.push(value));
    const { result, rerender } = render(code, { handlers: [text], isRunning: true });
    rerender({ handlers: [text, on(DataFormat.FILE, (file) => received.push(file.name))], isRunning: true });
    code.show(partsOf(DataFormat.FILE, { name: "a.txt", data: new Uint8Array([1, 2, 3]) }, 1));
    await readFrame(result);
    expect(received).toEqual(["a.txt"]);
  });

  it.each<[string, DataFormat<string, number>]>([
    ["同じ封筒", DataFormat.TEXT],
    ["違う封筒", new TextDataFormat("photon.text", new FrameEnvelopeFormat(100))],
  ])("ハンドラの並びを入れ替えただけなら、組み立ての途中を捨てない（%sの形式どうし）", async (_, other) =>
  {
    const code = new FakeCode();
    const text = on(DataFormat.TEXT, () => undefined);
    // 同じ封筒の場合は、種類の違う FILE と入れ替える。
    const second = (other === DataFormat.TEXT ? on(DataFormat.FILE, () => undefined) : on(other, () => undefined));
    const { result, rerender } = render(code, { handlers: [text, second], isRunning: true });
    await readAll(code, result, partsOf(DataFormat.TEXT, LONG_TEXT, 1));
    const progress = result.current.getProgress(DataFormat.TEXT);
    expect(progress).not.toBeNull();
    rerender({ handlers: [second, text], isRunning: true });
    expect(result.current.getProgress(DataFormat.TEXT)).toBe(progress);
  });

  it("codeFormat を変えると、組み立ての途中は残したまま、次の read から新しいもので読む", async () =>
  {
    const code = new FakeCode();
    const handlers = [on(DataFormat.TEXT, () => undefined)];
    const { result, rerender } = render(code, { handlers, isRunning: true });
    await readAll(code, result, partsOf(DataFormat.TEXT, LONG_TEXT, 1));
    const progress = result.current.getProgress(DataFormat.TEXT);
    const other = new FakeCode();
    rerender({ handlers, isRunning: true, code: other });
    await readFrame(result);
    expect(code.detect).toHaveBeenCalledTimes(1);
    expect(other.detect).toHaveBeenCalledTimes(1);
    expect(result.current.getProgress(DataFormat.TEXT)).toBe(progress);
  });

  it("読んでいるあいだにハンドラを差し替えたら、揃ったときは新しいハンドラを呼ぶ", async () =>
  {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) =>
    {
      finish = resolve;
    }));
    const received: string[] = [];
    const { result, rerender } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(`old:${text}`))], isRunning: true });
    let pending: Promise<void> = Promise.resolve();
    act(() =>
    {
      pending = result.current.read(IMAGE);
    });
    rerender({ handlers: [on(DataFormat.TEXT, (text) => received.push(`new:${text}`))], isRunning: true });
    await act(async () =>
    {
      finish(partsOf(DataFormat.TEXT, "hello", 1).map((data) => ({ data, box: [] })));
      await pending;
    });
    expect(received).toEqual(["new:hello"]);
  });

  it("止めると読まず、途中も消える。また動かすと、同じ断片から集め直す", async () =>
  {
    const code = new FakeCode();
    const { result, rerender } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    const [part] = partsOf(DataFormat.TEXT, LONG_TEXT, 1);
    await readAll(code, result, [part]);
    expect(result.current.getProgress(DataFormat.TEXT)).not.toBeNull();
    expect(result.current.boxes).toHaveLength(1);
    rerender({ handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: false });
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
    expect(result.current.boxes).toEqual([]);
    await readFrame(result);
    expect(code.detect).toHaveBeenCalledTimes(1);
    rerender({ handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
    // merger を作り直したので、同じ断片も新しく読む（使い回すと「もう読んだ」で skip になる）。
    await readAll(code, result, [part]);
    expect(result.current.getProgress(DataFormat.TEXT)).not.toBeNull();
  });

  it.each<[string, readonly Uint8Array[] | Error]>([
    ["何も映らないコマ", []],
    ["読み取りの失敗", new Error("読めない")],
  ])("動かし直したあとの%sでは、前の受信の進み具合を引き継がない", async (_, next) =>
  {
    const code = new FakeCode();
    const handlers = [on(DataFormat.TEXT, () => undefined)];
    const { result, rerender } = render(code, { handlers, isRunning: true });
    await readAll(code, result, partsOf(DataFormat.TEXT, LONG_TEXT, 1));
    expect(result.current.getProgress(DataFormat.TEXT)).not.toBeNull();
    rerender({ handlers, isRunning: false });
    rerender({ handlers, isRunning: true });
    code.show(next);
    await readFrame(result);
    expect(result.current.getProgress(DataFormat.TEXT)).toBeNull();
  });

  it("前の read の途中に呼ばれた read は読まない", async () =>
  {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) =>
    {
      finish = resolve;
    }));
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    let first: Promise<void> = Promise.resolve();
    await act(async () =>
    {
      first = result.current.read(IMAGE);
      await result.current.read(IMAGE);
    });
    expect(code.detect).toHaveBeenCalledTimes(1);
    await act(async () =>
    {
      finish([]);
      await first;
    });
    await readFrame(result);
    expect(code.detect).toHaveBeenCalledTimes(2);
  });

  it("読んでいるあいだに止めて動かし直したら、その read の結果は捨てる", async () =>
  {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) =>
    {
      finish = resolve;
    }));
    const received: string[] = [];
    const handlers = [on(DataFormat.TEXT, (text) => received.push(text))];
    const { result, rerender } = render(code, { handlers, isRunning: true });
    let pending: Promise<void> = Promise.resolve();
    act(() =>
    {
      pending = result.current.read(IMAGE);
    });
    rerender({ handlers, isRunning: false });
    rerender({ handlers, isRunning: true });
    const [part] = partsOf(DataFormat.TEXT, "hello", 1);
    await act(async () =>
    {
      finish([{ data: part, box: [] }]);
      await pending;
    });
    expect(received).toEqual([]);
    expect(result.current.boxes).toEqual([]);
  });

  it("読んでいるあいだに止めて動かし直したら、その read の失敗も error に出さない", async () =>
  {
    let fail: (reason: unknown) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((_, reject) =>
    {
      fail = reject;
    }));
    const handlers = [on(DataFormat.TEXT, () => undefined)];
    const { result, rerender } = render(code, { handlers, isRunning: true });
    let pending: Promise<void> = Promise.resolve();
    act(() =>
    {
      pending = result.current.read(IMAGE);
    });
    rerender({ handlers, isRunning: false });
    rerender({ handlers, isRunning: true });
    await act(async () =>
    {
      fail(new Error("前の読み取りの失敗"));
      await pending;
    });
    expect(result.current.error).toBeNull();
  });

  it("外したあとに読み終わった read は、ハンドラを呼ばない", async () =>
  {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) =>
    {
      finish = resolve;
    }));
    const received: string[] = [];
    const { result, unmount } = render(code, { handlers: [on(DataFormat.TEXT, (text) => received.push(text))], isRunning: true });
    const pending = result.current.read(IMAGE);
    unmount();
    finish(partsOf(DataFormat.TEXT, "hello", 1).map((data) => ({ data, box: [] })));
    await pending;
    expect(received).toEqual([]);
  });

  it("読み取りに失敗したら error に出し、次に読めたら null に戻す", async () =>
  {
    const code = new FakeCode();
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    code.show(new Error("wasm が読めない"));
    await readFrame(result);
    expect(result.current.error?.message).toBe("wasm が読めない");
    code.show("文字列で投げた");
    await readFrame(result);
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe("文字列で投げた");
    code.show([]);
    await readFrame(result);
    expect(result.current.error).toBeNull();
  });

  it("何も映らないコマのあとに失敗し、また何も映らなければ、error を null に戻す", async () =>
  {
    const code = new FakeCode();
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    code.show([], new Error("読めない"), []);
    await readFrame(result);
    await readFrame(result);
    expect(result.current.error?.message).toBe("読めない");
    await readFrame(result);
    expect(result.current.error).toBeNull();
  });

  it("何も映らないコマが続くあいだは描き直さない", async () =>
  {
    const code = new FakeCode();
    const { result, renders } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    await readFrame(result);
    const before = renders();
    await readFrame(result);
    await readFrame(result);
    await readFrame(result);
    expect(renders()).toBe(before);
  });

  it("枠が出たコマのすぐ後に何も映らないコマを読んだら、枠を消す", async () =>
  {
    const code = new FakeCode();
    const { result } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    await readFrame(result);
    // 1つ目の結果が画面に出る前に、2つ目を読み終える。
    code.show(partsOf(DataFormat.TEXT, LONG_TEXT, 1), []);
    await act(async () =>
    {
      await result.current.read(IMAGE);
      await result.current.read(IMAGE);
    });
    expect(result.current.boxes).toEqual([]);
  });

  it("read はずっと同じ関数", () =>
  {
    const code = new FakeCode();
    const { result, rerender } = render(code, { handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    const read = result.current.read;
    rerender({ handlers: [on(DataFormat.FILE, () => undefined)], isRunning: false });
    rerender({ handlers: [on(DataFormat.TEXT, () => undefined)], isRunning: true });
    expect(result.current.read).toBe(read);
  });
});

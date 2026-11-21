import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { DataFormat, FrameEnvelopeFormat, TextDataFormat } from "photon-core";
import type { CodeFormat, Detected } from "photon-core";
import { on } from "photon-react/on";
import type { ReadListener } from "photon-react/on";
import { useReader } from "photon-react/useReader";
import type { ReaderState } from "photon-react/useReader";

// #############################################################################
// MARK: テストの道具

interface Props
{
  readonly handlers: readonly ReadListener[];
  readonly enabled: boolean;
  // 省くと render に渡したもの。
  readonly code?: FakeCode;
}

// renderHook の result。
interface ReaderResult
{
  readonly current: ReaderState;
}

// read に渡す1コマ。偽の CodeFormat は中を見ない。
const EmptyImage: ImageBitmapSource = new Blob();

const LongText = "PhotonRelay ".repeat(200);

// 送る側と同じように、形式で封筒に入れた断片。
// count を省くと、戻せる枚数より5枚多く（揃ったあとにも映り続ける分）。
function partsOf<T>(
  format: DataFormat<T, unknown>,
  content: T,
  count?: number
): Uint8Array[]
{
  const body = format.encode(content);
  const { parts, completeCount } = format.envelope.split(body, format.type);
  return parts.take(count ?? completeCount + 5).toArray();
}

// 封書（設計書 §9）の session_id（5〜6バイト目）。
function sessionOf(part: Uint8Array): number
{
  return (part[5] << 8) | part[6];
}

// partsOf と同じだが、others と別の送信になるまで作り直す。
// sessionId は 16 ビットの乱数なので、たまに同じになる。
function partsUnlike<T>(
  others: readonly Uint8Array[],
  format: DataFormat<T, unknown>,
  content: T,
  count?: number
): Uint8Array[]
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

function render(code: FakeCode, initial: Props)
{
  let renders = 0;
  const hook = renderHook(
    (props: Props) => {
      renders++;
      return useReader(
        props.handlers,
        {
          codeFormat: props.code ?? code,
          enabled: props.enabled,
        }
      );
    },
    { initialProps: initial }
  );
  return { ...hook, renders: () => renders };
}

// 1コマ読ませ、読み終わるまで待つ。
async function readFrame(state: ReaderResult): Promise<boolean>
{
  let isRead = false;
  await act(async () => {
    isRead = await state.current.read(EmptyImage);
  });
  return isRead;
}

// 断片を1枚ずつ読ませる。
async function readAll(
  code: FakeCode,
  state: ReaderResult,
  parts: readonly Uint8Array[]
): Promise<void>
{
  for(const part of parts)
  {
    code.show([part]);
    await readFrame(state);
  }
}

// #############################################################################
// MARK: テスト

describe("useReader", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // MARK: 組み立てと進み具合

  it("揃ったら、形式で戻した値をハンドラに渡す", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(text))],
        enabled: true,
      }
    );
    code.show(partsOf(DataFormat.Text, "hello", 1));

    await readFrame(result);

    expect(received).toEqual(["hello"]);
  });

  it("途中は進み具合を出し、揃ったら消す。揃ったあとに同じ送信が映っても二度は渡さない", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(text))],
        enabled: true,
      }
    );
    const parts = partsOf(DataFormat.Text, LongText);

    expect(result.current.getProgress(DataFormat.Text)).toBeNull();

    await readAll(code, result, parts.slice(0, 1));

    // LT は最初の1枚では1つも戻らないことが多いので、0 もありうる。
    const progress = result.current.getProgress(DataFormat.Text);
    expect(progress).not.toBeNull();
    expect(progress).toBeLessThan(1);

    await readAll(code, result, parts.slice(1));

    expect(received).toEqual([LongText]);
    expect(result.current.getProgress(DataFormat.Text)).toBeNull();
  });

  it("1コマに1つの送信の断片が全部映っても、揃ったあとに途中が残らない", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(text))],
        enabled: true,
      }
    );
    code.show(partsOf(DataFormat.Text, LongText));

    await readFrame(result);

    expect(received).toEqual([LongText]);
    expect(result.current.getProgress(DataFormat.Text)).toBeNull();
  });

  it("同じコマで、揃った送信のあとに同じ種類の別の送信が来たら、その途中は残す", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(text))],
        enabled: true,
      }
    );
    const first = partsOf(DataFormat.Text, LongText);
    const second = partsUnlike(first, DataFormat.Text, `${LongText}!`, 1);
    await readAll(code, result, first.slice(0, -6));
    code.show([...first.slice(-6), ...second]);

    await readFrame(result);

    expect(received).toEqual([LongText]);
    expect(result.current.getProgress(DataFormat.Text)).not.toBeNull();
  });

  it("同じ種類でも、封筒の設定が違う形式とは混ざらない", async () => {
    const code = new FakeCode();
    const smallFrame = new FrameEnvelopeFormat(100);
    const small = new TextDataFormat("photon.text", smallFrame);
    const byDefault: string[] = [];
    const bySmall: string[] = [];
    const { result } = render(
      code,
      {
        handlers: [
          on(DataFormat.Text, (text) => byDefault.push(text)),
          on(small, (text) => bySmall.push(text)),
        ],
        enabled: true,
      }
    );
    const parts = partsOf(small, LongText);

    await readAll(code, result, parts.slice(0, 1));

    expect(result.current.getProgress(small)).not.toBeNull();
    expect(result.current.getProgress(DataFormat.Text)).toBeNull();

    await readAll(code, result, parts.slice(1));

    expect(bySmall).toEqual([LongText]);
    expect(byDefault).toEqual([]);
  });

  it("1コマに映った全部を読み、位置を返す", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(text))],
        enabled: true,
      }
    );
    const a = partsOf(DataFormat.Text, "a", 1);
    code.show([...a, ...partsUnlike(a, DataFormat.Text, "b", 1)]);

    await readFrame(result);

    expect(received.sort()).toEqual(["a", "b"]);
    expect(result.current.boxes).toHaveLength(2);
    expect(result.current.boxes[1][0]).toEqual({ x: 1, y: 0 });
  });

  // ===========================================================================
  // MARK: ハンドラと codeFormat

  it("ハンドラが投げても、同じコマで揃ったほかのものは渡し、投げたものは error にせず外へ出す", async () => {
    const reported: unknown[] = [];
    vi.stubGlobal("reportError", (error: unknown) => reported.push(error));
    try
    {
      const code = new FakeCode();
      const received: string[] = [];
      const { result } = render(
        code,
        {
          handlers: [on(DataFormat.Text, (text) => {
            if(text === "a")
            {
              throw new Error("ハンドラの失敗");
            }
            received.push(text);
          })],
          enabled: true,
        }
      );
      const a = partsOf(DataFormat.Text, "a", 1);
      code.show([...a, ...partsUnlike(a, DataFormat.Text, "b", 1)]);

      const isRead = await readFrame(result);

      expect(isRead).toBe(true);
      expect(received).toEqual(["b"]);
      expect(result.current.error).toBeNull();
      expect(reported).toHaveLength(1);
      expect(reported[0]).toBeInstanceOf(Error);
      expect(reported[0]).toHaveProperty("message", "ハンドラの失敗");
    }
    finally
    {
      vi.unstubAllGlobals();
    }
  });

  it("ハンドラを作り直して描き直しても、組み立ての途中を捨てず、揃ったときは最新のハンドラを呼ぶ", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    function handlers(): ReadListener[]
    {
      return [
        on(DataFormat.Text, (text) => received.push(`new:${text}`)),
      ];
    }
    const { result, rerender } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(`old:${text}`))],
        enabled: true,
      }
    );
    const parts = partsOf(DataFormat.Text, LongText);
    await readAll(code, result, parts.slice(0, 1));
    const progress = result.current.getProgress(DataFormat.Text);

    rerender({ handlers: handlers(), enabled: true });

    expect(result.current.getProgress(DataFormat.Text)).toBe(progress);

    for(const part of parts.slice(1))
    {
      await readAll(code, result, [part]);
      rerender({ handlers: handlers(), enabled: true });
    }

    expect(received).toEqual([`new:${LongText}`]);
  });

  it("動いているあいだに受け取る種類を足すと、その種類も届く", async () => {
    const code = new FakeCode();
    const received: string[] = [];
    const text = on(DataFormat.Text, (value) => received.push(value));
    const { result, rerender } = render(
      code,
      {
        handlers: [text],
        enabled: true,
      }
    );
    const file = on(DataFormat.File, (value) => received.push(value.name));
    const content = { name: "a.txt", data: new Uint8Array([1, 2, 3]) };

    rerender({ handlers: [text, file], enabled: true });
    code.show(partsOf(DataFormat.File, content, 1));
    await readFrame(result);

    expect(received).toEqual(["a.txt"]);
  });

  const smallFrame = new FrameEnvelopeFormat(100);
  const orderCases: [string, DataFormat<string, number>][] = [
    ["同じ封筒", DataFormat.Text],
    ["違う封筒", new TextDataFormat("photon.text", smallFrame)],
  ];
  it.each(orderCases)("ハンドラの並びを入れ替えただけなら、組み立ての途中を捨てない（%sの形式どうし）", async (_, other) => {
    const code = new FakeCode();
    const text = on(DataFormat.Text, () => undefined);
    // 同じ封筒の場合は、種類の違う File と入れ替える。
    const second = (
      other === DataFormat.Text
        ? on(DataFormat.File, () => undefined)
        : on(other, () => undefined)
    );
    const { result, rerender } = render(
      code,
      {
        handlers: [text, second],
        enabled: true,
      }
    );
    await readAll(code, result, partsOf(DataFormat.Text, LongText, 1));
    const progress = result.current.getProgress(DataFormat.Text);

    expect(progress).not.toBeNull();

    rerender({ handlers: [second, text], enabled: true });

    expect(result.current.getProgress(DataFormat.Text)).toBe(progress);
  });

  it("codeFormat を変えると、組み立ての途中は残したまま、次の read から新しいもので読む", async () => {
    const code = new FakeCode();
    const handlers = [on(DataFormat.Text, () => undefined)];
    const { result, rerender } = render(code, { handlers, enabled: true });
    await readAll(code, result, partsOf(DataFormat.Text, LongText, 1));
    const progress = result.current.getProgress(DataFormat.Text);
    const other = new FakeCode();

    rerender({ handlers, enabled: true, code: other });
    await readFrame(result);

    expect(code.detect).toHaveBeenCalledTimes(1);
    expect(other.detect).toHaveBeenCalledTimes(1);
    expect(result.current.getProgress(DataFormat.Text)).toBe(progress);
  });

  it("読んでいるあいだにハンドラを差し替えたら、揃ったときは新しいハンドラを呼ぶ", async () => {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const received: string[] = [];
    const { result, rerender } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(`old:${text}`))],
        enabled: true,
      }
    );

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.read(EmptyImage);
    });
    rerender({
      handlers: [on(DataFormat.Text, (text) => received.push(`new:${text}`))],
      enabled: true,
    });
    await act(async () => {
      const parts = partsOf(DataFormat.Text, "hello", 1);
      finish(parts.map((data) => ({ data, box: [] })));
      await pending;
    });

    expect(received).toEqual(["new:hello"]);
  });

  // ===========================================================================
  // MARK: enabled

  it("止めると読まず、途中も消える。また動かすと、同じ断片から集め直す", async () => {
    const code = new FakeCode();
    const { result, rerender } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );
    const [part] = partsOf(DataFormat.Text, LongText, 1);

    await readAll(code, result, [part]);

    expect(result.current.getProgress(DataFormat.Text)).not.toBeNull();
    expect(result.current.boxes).toHaveLength(1);

    rerender({
      handlers: [on(DataFormat.Text, () => undefined)],
      enabled: false,
    });

    expect(result.current.getProgress(DataFormat.Text)).toBeNull();
    expect(result.current.boxes).toEqual([]);

    const isRead = await readFrame(result);

    expect(isRead).toBe(false);
    expect(code.detect).toHaveBeenCalledTimes(1);

    rerender({
      handlers: [on(DataFormat.Text, () => undefined)],
      enabled: true,
    });

    expect(result.current.getProgress(DataFormat.Text)).toBeNull();

    // merger を作り直したので、同じ断片も新しく読む。
    // 使い回すと「もう読んだ」で skip になる。
    await readAll(code, result, [part]);

    expect(result.current.getProgress(DataFormat.Text)).not.toBeNull();
  });

  const restartCases: [string, readonly Uint8Array[] | Error][] = [
    ["何も映らないコマ", []],
    ["読み取りの失敗", new Error("読めない")],
  ];
  it.each(restartCases)("動かし直したあとの%sでは、前の受信の進み具合を引き継がない", async (_, next) => {
    const code = new FakeCode();
    const handlers = [on(DataFormat.Text, () => undefined)];
    const { result, rerender } = render(code, { handlers, enabled: true });
    await readAll(code, result, partsOf(DataFormat.Text, LongText, 1));

    expect(result.current.getProgress(DataFormat.Text)).not.toBeNull();

    rerender({ handlers, enabled: false });
    rerender({ handlers, enabled: true });
    code.show(next);
    await readFrame(result);

    expect(result.current.getProgress(DataFormat.Text)).toBeNull();
  });

  // ===========================================================================
  // MARK: read の重なり

  it("前の read の途中に呼ばれた read は読まない", async () => {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );

    let first: Promise<boolean> = Promise.resolve(false);
    let isSecondRead = true;
    await act(async () => {
      first = result.current.read(EmptyImage);
      isSecondRead = await result.current.read(EmptyImage);
    });

    expect(isSecondRead).toBe(false);
    expect(code.detect).toHaveBeenCalledTimes(1);

    let isFirstRead = false;
    await act(async () => {
      finish([]);
      isFirstRead = await first;
    });
    const isThirdRead = await readFrame(result);

    expect(isFirstRead).toBe(true);
    expect(isThirdRead).toBe(true);
    expect(code.detect).toHaveBeenCalledTimes(2);
  });

  it("読んでいるあいだに止めて動かし直したら、その read の結果は捨てる", async () => {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const received: string[] = [];
    const handlers = [on(DataFormat.Text, (text) => received.push(text))];
    const { result, rerender } = render(code, { handlers, enabled: true });
    const [part] = partsOf(DataFormat.Text, "hello", 1);

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.read(EmptyImage);
    });
    rerender({ handlers, enabled: false });
    rerender({ handlers, enabled: true });
    const isRestartRead = await readFrame(result);

    // 動かし直しても、前の read が終わるまでは読まない。
    expect(isRestartRead).toBe(false);
    expect(code.detect).toHaveBeenCalledTimes(1);

    let isRead = true;
    await act(async () => {
      finish([{ data: part, box: [] }]);
      isRead = await pending;
    });

    expect(isRead).toBe(false);
    expect(received).toEqual([]);
    expect(result.current.boxes).toEqual([]);
  });

  it("読んでいるあいだに止めて動かし直したら、その read の失敗も error に出さない", async () => {
    let fail: (reason: unknown) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((_, reject) => {
      fail = reject;
    }));
    const handlers = [on(DataFormat.Text, () => undefined)];
    const { result, rerender } = render(code, { handlers, enabled: true });

    let pending: Promise<boolean> = Promise.resolve(false);
    act(() => {
      pending = result.current.read(EmptyImage);
    });
    rerender({ handlers, enabled: false });
    rerender({ handlers, enabled: true });
    let isRead = true;
    await act(async () => {
      fail(new Error("前の読み取りの失敗"));
      isRead = await pending;
    });

    expect(isRead).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("外したあとに読み終わった read は、ハンドラを呼ばない", async () => {
    let finish: (value: readonly Detected[]) => void = () => undefined;
    const code = new FakeCode();
    code.detect.mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve;
    }));
    const received: string[] = [];
    const { result, unmount } = render(
      code,
      {
        handlers: [on(DataFormat.Text, (text) => received.push(text))],
        enabled: true,
      }
    );
    const parts = partsOf(DataFormat.Text, "hello", 1);

    const pending = result.current.read(EmptyImage);
    unmount();
    finish(parts.map((data) => ({ data, box: [] })));
    const isRead = await pending;

    expect(isRead).toBe(false);
    expect(received).toEqual([]);
  });

  // ===========================================================================
  // MARK: error

  it("読み取りに失敗したら error に出し、次に読めたら null に戻す", async () => {
    const code = new FakeCode();
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );
    code.show(new Error("wasm が読めない"));

    const isRead = await readFrame(result);

    expect(isRead).toBe(true);
    expect(result.current.error?.message).toBe("wasm が読めない");

    code.show("文字列で投げた");
    await readFrame(result);

    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe("文字列で投げた");

    code.show([]);
    await readFrame(result);

    expect(result.current.error).toBeNull();
  });

  it("何も映らないコマのあとに失敗し、また何も映らなければ、error を null に戻す", async () => {
    const code = new FakeCode();
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );
    code.show([], new Error("読めない"), []);

    await readFrame(result);
    await readFrame(result);

    expect(result.current.error?.message).toBe("読めない");

    await readFrame(result);

    expect(result.current.error).toBeNull();
  });

  // ===========================================================================
  // MARK: 描き直し

  it("何も映らないコマが続くあいだは描き直さない", async () => {
    const code = new FakeCode();
    const { result, renders } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );
    await readFrame(result);
    const before = renders();

    const isFirstRead = await readFrame(result);
    const isSecondRead = await readFrame(result);
    const isThirdRead = await readFrame(result);

    expect(isFirstRead).toBe(true);
    expect(isSecondRead).toBe(true);
    expect(isThirdRead).toBe(true);
    expect(renders()).toBe(before);
  });

  it("枠が出たコマのすぐ後に何も映らないコマを読んだら、枠を消す", async () => {
    const code = new FakeCode();
    const { result } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );
    await readFrame(result);
    // 1つ目の結果が画面に出る前に、2つ目を読み終える。
    code.show(partsOf(DataFormat.Text, LongText, 1), []);

    await act(async () => {
      await result.current.read(EmptyImage);
      await result.current.read(EmptyImage);
    });

    expect(result.current.boxes).toEqual([]);
  });

  it("read はずっと同じ関数", () => {
    const code = new FakeCode();
    const { result, rerender } = render(
      code,
      {
        handlers: [on(DataFormat.Text, () => undefined)],
        enabled: true,
      }
    );
    const read = result.current.read;

    rerender({
      handlers: [on(DataFormat.File, () => undefined)],
      enabled: false,
    });
    rerender({
      handlers: [on(DataFormat.Text, () => undefined)],
      enabled: true,
    });

    expect(result.current.read).toBe(read);
  });
});

// #############################################################################
// MARK: 偽の2次元コード

// 偽の2次元コード。detect のたびに、読ませたいものを1回分ずつ返す。
class FakeCode implements CodeFormat
{
  public readonly detect = vi.fn(async (): Promise<readonly Detected[]> => {
    const next = this.queue.shift();
    if(next instanceof Error || typeof next === "string")
    {
      throw next;
    }
    return (next ?? []).map((data, i) => ({
      data,
      box: [
        { x: i, y: 0 },
        { x: i + 1, y: 0 },
        { x: i + 1, y: 1 },
        { x: i, y: 1 },
      ],
    }));
  });

  private readonly queue: (readonly Uint8Array[] | Error | string)[] = [];

  public draw(): never
  {
    throw new Error("使わない");
  }

  // 次の detect で返すもの。
  public show(...next: (readonly Uint8Array[] | Error | string)[]): void
  {
    this.queue.push(...next);
  }
}

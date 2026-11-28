import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { DataFormat, EnvelopeFormat, TextDataFormat } from "photon-core";
import type { CodeFormat, SvgImage } from "photon-core";
import * as Base45 from "photon-core/util/Base45";
import { useSender } from "photon-react/useSender";

interface Props
{
  readonly content: string | null;
  readonly isRunning: boolean;
  readonly sheetSize?: number;
  readonly interval?: number;
  readonly codeFormat?: CodeFormat;
  // 省くと DataFormat.TEXT。
  readonly dataFormat?: DataFormat<string, unknown>;
}

// バイト列を16進の文字列にする。
function hexOf(bytes: Uint8Array): string
{
  return [...bytes]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// 封書のバイト列を16進にして絵の代わりにする。読み取りはしない。
// FRAME の断片は封書を base45 の文字にしたものなので、封書に戻してから16進にする。
const codeFormat: CodeFormat = {
  draw(data)
  {
    const letter = Base45.decode(new TextDecoder().decode(data));
    if(letter == null)
    {
      throw new Error("FRAME の断片でない");
    }
    return { markup: hexOf(letter) };
  },
  async detect()
  {
    return [];
  },
};

// markedCodeFormat が絵の頭に付ける印。
const MARK = "marked:";

// 絵の頭に印を付ける CodeFormat。どちらで描いたかを見分ける。
const markedCodeFormat: CodeFormat = {
  draw(data)
  {
    return { markup: `${MARK}${codeFormat.draw(data).markup}` };
  },
  detect: codeFormat.detect,
};

// 封書（設計書 §9）の session_id。5〜6バイト目で、16進なので位置は2倍。
function sessionOf(image: SvgImage): string
{
  return image.markup.slice(5 * 2, 7 * 2);
}

// 封書（設計書 §9）の seed。7〜10バイト目で、16進なので位置は2倍。
function seedOf(image: SvgImage): number
{
  return parseInt(image.markup.slice(7 * 2, 11 * 2), 16);
}

// onRender には、描画のたびに出している分を渡す。
function render(
  initial: Props,
  onRender?: (sheet: readonly SvgImage[]) => void
)
{
  return renderHook(
    (props: Props) => {
      const state = useSender(
        props.content,
        props.dataFormat ?? DataFormat.TEXT,
        {
          codeFormat: props.codeFormat ?? codeFormat,
          sheetSize: props.sheetSize ?? 4,
          interval: props.interval ?? 100,
          isRunning: props.isRunning,
        }
      );
      onRender?.(state.sheet);
      return state;
    },
    { initialProps: initial }
  );
}

describe("useSender", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    // 偽のタイマーで張った interval を、偽のタイマーのうちに片付ける。
    cleanup();
    vi.useRealTimers();
  });

  it("content が null なら何も出さない", () => {
    const { result } = render({ content: null, isRunning: true });

    expect(result.current.sheet).toEqual([]);
  });

  it("止まっているあいだは何も出さない", () => {
    const { result } = render({ content: "hello", isRunning: false });

    expect(result.current.sheet).toEqual([]);
  });

  it("動かすとすぐに sheetSize 枚を出し、interval ごとに続きへ切り替える", () => {
    const { result } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 3,
    });

    expect(result.current.sheet.map(seedOf)).toEqual([0, 1, 2]);

    act(() => {
      vi.advanceTimersByTime(99);
    });

    expect(result.current.sheet.map(seedOf)).toEqual([0, 1, 2]);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(result.current.sheet.map(seedOf)).toEqual([3, 4, 5]);
  });

  it("止めてまた動かすと、同じ送信の続きから出す", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 2,
    });
    const first = result.current.sheet;

    rerender({ content: "hello", isRunning: false, sheetSize: 2 });

    expect(result.current.sheet).toEqual([]);

    rerender({ content: "hello", isRunning: true, sheetSize: 2 });

    expect(result.current.sheet.map(seedOf)).toEqual([2, 3]);
    expect(result.current.sheet.map(sessionOf)).toEqual(first.map(sessionOf));
  });

  it("止めてまた動かした直後の描画でも、止める前の絵は出さない", () => {
    const rendered: (readonly SvgImage[])[] = [];
    const { rerender } = render(
      { content: "hello", isRunning: true, sheetSize: 2 },
      (sheet) => rendered.push(sheet)
    );
    rerender({ content: "hello", isRunning: false, sheetSize: 2 });
    const before = rendered.length;

    rerender({ content: "hello", isRunning: true, sheetSize: 2 });

    const after = rendered.slice(before);
    expect(after.length).toBeGreaterThan(0);
    for(const sheet of after)
    {
      expect(sheet.map(seedOf)).not.toEqual([0, 1]);
    }
  });

  it("同じ値で描き直しても、送信は作り直さない", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
    });
    const session = sessionOf(result.current.sheet[0]);

    rerender({ content: "hello", isRunning: true, sheetSize: 1 });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(sessionOf(result.current.sheet[0])).toBe(session);
    expect(seedOf(result.current.sheet[0])).toBe(1);
  });

  it("content が変わったら、別の送信を最初から出す", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
    });
    // sessionId は乱数なので、たまたま同じになることがある。
    // 中身（"world"）が入っていることで見る。
    const worldHex = hexOf(new TextEncoder().encode("world"));
    act(() => {
      vi.advanceTimersByTime(300);
    });

    rerender({ content: "world", isRunning: true, sheetSize: 1 });

    expect(seedOf(result.current.sheet[0])).toBe(0);
    expect(result.current.sheet[0].markup).toContain(worldHex);
  });

  it("content が変わった直後の描画でも、前の送信の絵は出さない", () => {
    const rendered: (readonly SvgImage[])[] = [];
    const { rerender } = render(
      { content: "hello", isRunning: true, sheetSize: 1 },
      (sheet) => rendered.push(sheet)
    );
    const helloHex = hexOf(new TextEncoder().encode("hello"));
    const before = rendered.length;

    rerender({ content: "world", isRunning: true, sheetSize: 1 });

    const after = rendered.slice(before);
    expect(after.length).toBeGreaterThan(0);
    for(const sheet of after)
    {
      const hasHello = sheet.some((image) => image.markup.includes(helloHex));
      expect(hasHello).toBe(false);
    }
  });

  it("止めたあとと外したあとは、タイマーを残さない", () => {
    const { result, rerender, unmount } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
    });

    expect(vi.getTimerCount()).toBe(1);

    rerender({ content: "hello", isRunning: false, sheetSize: 1 });

    expect(vi.getTimerCount()).toBe(0);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.sheet).toEqual([]);

    rerender({ content: "hello", isRunning: true, sheetSize: 1 });

    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("動いているあいだに interval を変えると、新しい間隔で切り替える", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
      interval: 100,
    });

    rerender({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
      interval: 500,
    });
    const seed = seedOf(result.current.sheet[0]);
    act(() => {
      vi.advanceTimersByTime(499);
    });

    expect(seedOf(result.current.sheet[0])).toBe(seed);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(seedOf(result.current.sheet[0])).toBe(seed + 1);
  });

  it("動いているあいだに sheetSize を変えると、新しい枚数で出す", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
    });

    rerender({ content: "hello", isRunning: true, sheetSize: 3 });

    expect(result.current.sheet).toHaveLength(3);

    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(result.current.sheet).toHaveLength(3);
  });

  it("codeFormat が変わったら、新しい codeFormat で送信を作り直す", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
    });

    rerender({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
      codeFormat: markedCodeFormat,
    });

    const markup = result.current.sheet[0].markup.slice(MARK.length);
    expect(result.current.sheet[0].markup.startsWith(MARK)).toBe(true);
    expect(seedOf({ markup })).toBe(0);
  });

  it("dataFormat が変わったら、別の送信を最初から出す", () => {
    const other = new TextDataFormat("app.other", EnvelopeFormat.FRAME);
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
    });
    act(() => {
      vi.advanceTimersByTime(300);
    });

    rerender({
      content: "hello",
      isRunning: true,
      sheetSize: 1,
      dataFormat: other,
    });

    expect(seedOf(result.current.sheet[0])).toBe(0);
  });

  it("sheetSize が 1 以上の整数でなければ、投げずに何も出さない", () => {
    for(const sheetSize of [0, 1.5, Number.NaN])
    {
      const { result } = render({
        content: "hello",
        isRunning: true,
        sheetSize,
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(result.current.sheet).toEqual([]);
      cleanup();
    }
  });

  it("interval が 0 より大きい有限の数でなければ、投げずに何も出さない", () => {
    for(const interval of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
    {
      const { result } = render({
        content: "hello",
        isRunning: true,
        interval,
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(result.current.sheet).toEqual([]);
      cleanup();
    }
  });

  it("正しくない値を直せば、出し始める", () => {
    const { result, rerender } = render({
      content: "hello",
      isRunning: true,
      sheetSize: 0,
    });

    rerender({ content: "hello", isRunning: true, sheetSize: 2 });

    expect(result.current.sheet.map(seedOf)).toEqual([0, 1]);
  });
});

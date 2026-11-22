import { useEffect, useMemo, useState } from "react";
import { createCodes } from "photon-core";
import type { CodeFormat, DataFormat, SvgImage } from "photon-core";

// 送る側には進み具合を出さない。
// 噴水符号の絵は終わりなく新しく、何周目という区切りが無い。
export interface SenderState
{
  // 今出している分。content が null か停止中なら空。
  // markup は CodeFormat が作った SVG の文字列。
  // QrCodeFormat の SVG には送る中身の文字は入らない（マス目の座標だけ）。
  // なので、そのまま DOM に入れてよい。
  readonly sheet: readonly SvgImage[];
}

// 出している絵と、それがどの送信の絵か。
interface Shown
{
  readonly codes: IteratorObject<SvgImage>;
  readonly sheet: readonly SvgImage[];
}

// photon-core の createCodes で作った絵を、
// interval ごとに sheetSize 枚ずつ切り替えて出す。
// 作り直すと送信が別のもの（sessionId が変わる）になり、
// 受信側の集めかけが無駄になる。
// createCodes は content・dataFormat・codeFormat のどれかが変わったときだけ呼ぶ。
// 止めてまた動かしたときは、同じ送信の続きから出す。
// 受信側の集めかけはそのまま使える。
// content・dataFormat・codeFormat は参照で比べる。
// 描画のたびに新しいオブジェクトを作って渡すと、毎回送信を作り直してしまう。
// 受信側はいつまでも揃わず、描き直しも止まらない。
// state か useMemo で同じものを保って渡す。
// interval はミリ秒。
export function useSender<TContent, TProgress>(
  content: TContent | null,
  dataFormat: DataFormat<TContent, TProgress>,
  options: {
    readonly codeFormat: CodeFormat;
    readonly sheetSize: number;
    readonly interval: number;
    readonly isRunning: boolean;
  }
): SenderState
{
  const { codeFormat, sheetSize, interval, isRunning } = options;
  if(!Number.isInteger(sheetSize) || sheetSize < 1)
  {
    throw new Error(`sheetSize は 1 以上の整数にする（${sheetSize}）`);
  }
  if(!Number.isFinite(interval) || interval <= 0)
  {
    throw new Error(`interval は 0 より大きい数にする（${interval}）`);
  }
  // React は useMemo の結果を捨てて作り直してもよいことになっている。
  // それでも、今は捨てないものとして使う。
  // 捨てられると送信が作り直され、受信側の集めかけが無駄になる。
  const codes = useMemo(
    () => (
      content === null
        ? null
        : createCodes(content, dataFormat, codeFormat).codes
    ),
    [content, dataFormat, codeFormat]
  );
  // どの送信の絵かも一緒に持ち、
  // 送信が変わった直後に前の絵を出さないようにする。
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    if(codes === null || !isRunning)
    {
      return;
    }
    const show = (): void => {
      setShown({ codes, sheet: takeNext(codes, sheetSize) });
    };
    show();
    const timer = setInterval(show, interval);
    return () => {
      clearInterval(timer);
    };
  }, [codes, sheetSize, interval, isRunning]);
  const isShowing = isRunning && shown !== null && shown.codes === codes;
  return { sheet: (isShowing ? shown.sheet : EMPTY) };
}

const EMPTY: readonly SvgImage[] = [];

// 続きから count 枚。
// take は使い終わると元の iterator を閉じてしまうので、next で取る。
function takeNext(codes: IteratorObject<SvgImage>, count: number): SvgImage[]
{
  const sheet: SvgImage[] = [];
  for(let i = 0; i < count; i++)
  {
    const next = codes.next();
    if(next.done === true)
    {
      break;
    }
    sheet.push(next.value);
  }
  return sheet;
}

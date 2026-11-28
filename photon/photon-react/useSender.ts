import { useEffect, useMemo, useState } from "react";
import { createCodes } from "photon-core";
import type { CodeFormat, DataFormat, SvgImage } from "photon-core";

// 送る側には進み具合を出さない。
// 噴水符号の絵は終わりなく新しく、何周目という区切りが無い。
export interface SenderState
{
  // 今出している分。content が null か停止中、
  // sheetSize か interval が正しくないなら空。
  // markup は CodeFormat.draw が作った SVG の文字列。
  // 送る中身の文字を入れないのが SvgImage の約束なので、
  // そのまま DOM に入れてよい。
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
  // sheetSize は 1 以上の整数、interval は 0 より大きい数のときだけ出す。
  // 設定の入力欄の値をそのまま渡しても、画面ごと落ちないよう、
  // 例外にはせず、止めているのと同じく何も出さない。
  const isValid = Number.isInteger(sheetSize) && sheetSize >= 1
    && Number.isFinite(interval) && interval > 0;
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
    if(codes === null || !isRunning || !isValid)
    {
      // 止めたら出していた絵を消す。残すと、また動かした最初の描画で
      // 止める前の絵（同じ参照）をもう一度返し、使う側が新しい絵と数えてしまう。
      setShown(null);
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
  }, [codes, sheetSize, interval, isRunning, isValid]);
  const isShowing = isRunning && isValid && shown !== null && shown.codes === codes;
  return { sheet: (isShowing ? shown.sheet : EMPTY_SHEET) };
}

const EMPTY_SHEET: readonly SvgImage[] = [];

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

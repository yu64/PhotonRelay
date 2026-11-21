import type { DataFormat } from "photon-core";

// useReader に渡す、読み取りの受け持ち1件。
// format は送る側と同じもの（同じ種類・同じ設定の封筒）にする。
// 設定の違う封筒の封書は skip され、何も届かない。
// 値の型は on の中で閉じるので、ここには型引数が要らない。
export interface ReadListener
{
  readonly format: DataFormat<unknown, unknown>;
  // 揃った本体を decode して、値があればハンドラに渡す。
  // どの形式の本体かは、useReader が選んでから渡す。
  // 選ぶのは「どの封筒の merger から揃ったか」と、封筒に書かれた種類で。
  receive(body: Uint8Array): void;
}

// 形式と、その形式の値を受け取るハンドラを組にする。
// 描画のたびに作り直してよい（useReader は封筒と種類で見る）。
export function on<TContent, TProgress>(
  format: DataFormat<TContent, TProgress>,
  handle: (content: TContent) => void
): ReadListener
{
  return {
    format,
    receive(body)
    {
      const content = format.decode(body);
      if(content !== null)
      {
        handle(content);
      }
    },
  };
}

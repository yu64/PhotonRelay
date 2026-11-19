import type { DataFormat } from "photon-core";

// useReader に渡す、読み取りの受け持ち1件。
// 値の型は on の中で閉じるので、ここには型引数が要らない。
export interface ReadHandler
{
  readonly format: DataFormat<unknown, unknown>;
  // 揃った本体を decode して、値があればハンドラに渡す。どの形式の本体かは、useReader が封筒に書かれた種類で選んでから渡す。
  receive(body: Uint8Array): void;
}

// 形式と、その形式の値を受け取るハンドラを組にする。
export function on<TContent, TProgress>(
  format: DataFormat<TContent, TProgress>,
  handle: (content: TContent) => void
): ReadHandler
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

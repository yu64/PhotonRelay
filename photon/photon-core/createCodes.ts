import type { CodeFormat, SvgImage } from "photon-core/CodeFormat";
import type { DataFormat } from "photon-core/DataFormat";

export interface CodeResult
{
  // 2次元コードの絵。終わりなく出てくる。
  readonly codes: IteratorObject<SvgImage>;
  // 先頭からこの枚数が全部届けば、必ず戻せる。
  readonly completeCount: number;
}

// 値から、2次元コードの絵を1枚ずつ作る。
// 時間は知らない（切り替えて見せるのは photon-react の useSender）。
// 封筒によっては（FRAME など）呼ぶたびに別の送信になる。
// 同じ送信を続けたいときは、返したものを使い回す。
export function createCodes<TContent, TProgress>(
  content: TContent,
  dataFormat: DataFormat<TContent, TProgress>,
  codeFormat: CodeFormat
): CodeResult
{
  const body = dataFormat.encode(content);
  const split = dataFormat.envelope.split(body, dataFormat.type);
  // completeCount は、封筒によっては数えるのが重いので、読んだときに初めて封筒に聞く。
  return {
    codes: split.parts.map((part) => codeFormat.draw(part)),
    get completeCount()
    {
      return split.completeCount;
    },
  };
}

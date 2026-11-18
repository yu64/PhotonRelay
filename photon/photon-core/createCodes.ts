import type { CodeFormat, SvgImage } from "photon-core/CodeFormat";
import type { DataFormat } from "photon-core/DataFormat";

export interface CodeResult
{
  // 2次元コードの絵。終わりなく出てくる。
  readonly codes: IteratorObject<SvgImage>;
  // 先頭からこの枚数が全部届けば、必ず戻せる。
  readonly completeCount: number;
}

// 値から、2次元コードの絵を1枚ずつ作る。時間は知らない（切り替えて見せるのは photon-react の useSender）。
export function createCodes<TContent, TProgress>(
  _content: TContent,
  _dataFormat: DataFormat<TContent, TProgress>,
  _codeFormat: CodeFormat
): CodeResult
{
  throw new Error("未実装");
}

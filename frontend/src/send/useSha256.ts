import { useEffect, useState } from "react";
import { toSha256HexOrUnavailable } from "@/util/HashUtil";
import type { Sha256Hex } from "@/util/HashUtil";

interface Computed
{
  readonly data: Uint8Array<ArrayBuffer>;
  readonly hex: Sha256Hex;
}

// data の SHA-256。計算が終わるまでと、data が null のあいだは null。
// 計算できなかったときは SHA256_UNAVAILABLE（null のままにすると「計算中…」が続くため）。
// data は参照で比べるので、state などで同じものを保って渡す。
export function useSha256(data: Uint8Array<ArrayBuffer> | null): Sha256Hex | null
{
  const [computed, setComputed] = useState<Computed | null>(null);
  useEffect(() => {
    if(data == null)
    {
      return;
    }
    let isCurrent = true;
    void toSha256HexOrUnavailable(data).then((hex) => {
      if(isCurrent)
      {
        setComputed({ data, hex });
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [data]);
  // 前の data の値を出さない。
  return (computed != null && computed.data === data ? computed.hex : null);
}

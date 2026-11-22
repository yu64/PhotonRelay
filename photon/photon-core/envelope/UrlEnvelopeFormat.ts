import type {
  EnvelopeFormat,
  MergeResult,
  SplitResult,
} from "photon-core/EnvelopeFormat";
import * as Base64 from "photon-core/util/Base64";

// URL の封筒。<baseUrl>#<dataType>/<本体の base64url> の形にする。
// Photon 以外のカメラで読んでも、アプリが開くようにするため。
// 1枚で必ず戻せるので completeCount は 1、途中の状態は無い。
// baseUrl で始まらない URL、知らない種類、一度戻した URL は、
// 新しく読むものが無いので skip にする。
// 種類の名前に / や # が入っても区切りを壊さないよう、
// 名前は encodeURIComponent で書く。
export class UrlEnvelopeFormat implements EnvelopeFormat<null>
{
  public readonly baseUrl: string;

  public constructor(baseUrl: string)
  {
    this.baseUrl = baseUrl;
  }

  public split(body: Uint8Array, dataType: string): SplitResult
  {
    const name = encodeURIComponent(dataType);
    const data = Base64.encodeUrl(body);
    const url = `${this.baseUrl}#${name}/${data}`;
    const part = new TextEncoder().encode(url);
    return {
      parts: repeat(part),
      completeCount: 1,
    };
  }

  public createMerger(
    dataTypes: readonly string[]
  ): (part: Uint8Array) => MergeResult<null>
  {
    const prefix = `${this.baseUrl}#`;
    // 同じ2次元コードは映っている間ずっと読める。
    // なので、一度戻したものは二度目から読まない。
    // 直前の1つだけでなく全部を覚えるのは、1枚で揃うため。
    // 切り替わりの1コマに前の絵が混ざっただけで、前のものがもう一度揃ってしまう。
    // 同じものを送り直して読ませたいときは、merger を作り直す
    // （useReader なら enabled を false にして true に戻す）。
    const finished = new Set<string>();
    return (part) => {
      const parsed = tryParse(part, prefix);
      if(parsed == null || !dataTypes.includes(parsed.dataType))
      {
        return { type: "skip" };
      }
      const { url, dataType, body } = parsed;
      if(finished.has(url))
      {
        return { type: "skip" };
      }
      finished.add(url);
      return { type: "finish", dataType, body };
    };
  }
}

// 読めた中身を、prefix に続く <dataType>/<本体の base64url> の形として読む。
// この形でなければ null。
function tryParse(
  part: Uint8Array,
  prefix: string
): { url: string; dataType: string; body: Uint8Array } | null
{
  const url = tryDecodeUtf8(part);
  if(url == null || !url.startsWith(prefix))
  {
    return null;
  }
  const rest = url.slice(prefix.length);
  const slash = rest.indexOf("/");
  if(slash < 0)
  {
    return null;
  }
  const dataType = tryDecodeUriComponent(rest.slice(0, slash));
  const body = Base64.decodeUrl(rest.slice(slash + 1));
  if(dataType == null || body == null)
  {
    return null;
  }
  return { url, dataType, body };
}

// 同じものを終わりなく。
function* repeat(part: Uint8Array): Generator<Uint8Array, never, undefined>
{
  for(;;)
  {
    yield part;
  }
}

function tryDecodeUtf8(bytes: Uint8Array): string | null
{
  try
  {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
  catch
  {
    return null;
  }
}

function tryDecodeUriComponent(text: string): string | null
{
  try
  {
    return decodeURIComponent(text);
  }
  catch
  {
    return null;
  }
}

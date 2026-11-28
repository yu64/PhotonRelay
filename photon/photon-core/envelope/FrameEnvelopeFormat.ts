import type {
  EnvelopeFormat,
  MergeResult,
  SplitResult,
} from "photon-core/EnvelopeFormat";
import type { Letter as LetterData } from "photon-core/envelope/Letter";
import * as LubyTransform from "photon-core/envelope/LubyTransform";
import * as Letter from "photon-core/envelope/Letter";
import * as Base45 from "photon-core/util/Base45";
import { crc32 } from "photon-core/util/crc32";

// 届いた封書を、同じ種類・同じ送信ごとにまとめて組み立てる。
interface Session
{
  readonly sessionId: number;
  readonly decoder: LubyTransform.LtDecoder;
  readonly seeds: Set<number>;
}

// FRAME の組み立ての途中。
// LT は終わり近くで一気に block が戻るので、戻せた block の割合では進み具合が分からない。
// なので、読めた枚数と、要る枚数の目安を返す。
export interface FrameProgress
{
  // この送信で読めた封書の数。同じ seed の重なりは数えない。
  readonly readCount: number;
  // 戻すのに要る枚数の目安。送る側の completeCount と同じく、K だけから数える。
  // seed 0 から順に読んだときの枚数なので、飛び飛びに読むカメラでは前後する。
  // 目安を超えても揃わないことも、届く前に揃うこともある。
  readonly completeCount: number;
}

// 送れる本体の大きさと block の数（k）の上限。
// 送る側も読む側も、これを超えたら扱わない。
// 読む側は、封書のヘッダの totalLen と k から復号の入れ物を作る。
// 上限が無いと、細工した1枚の封書で巨大な配列を作らされ、画面が固まる。
// 今の復号は k の2乗に比例して遅く、実用の上限は 1MB くらい。
// なので、上限はそれより十分大きく、作る配列が小さく済む大きさにする。
// Python の受信（receiver.MAX_BODY_LENGTH・MAX_BLOCK_COUNT）もこの値を使う。
// Python の値とは parity/ のテストで照らし合わせる。
export const MAX_BODY_LENGTH = 16 * 1024 * 1024;
export const MAX_BLOCK_COUNT = 65536;

// 送れる大きさの上限（バイト）。送る側が、送るもの（封筒に包む前）をこれで止める。
// 今の復号は大きいほど急に遅くなり、1MB くらいが実用の上限（設計書 §10 の未決）。
// Web の送信画面も Python の送信（optical.MAX_SEND_LENGTH）もこの値を使う。
// Python の値とは parity/ のテストで照らし合わせる。
export const MAX_SEND_LENGTH = 1024 * 1024;

// フレームの封筒。
// LT 符号（LubyTransform）で分割し、1枚ずつ Letter のヘッダーと CRC で包む。
// 1通に入れる本体の量（blockSize）は封筒の設定。
// 設定が違えば別の封筒で、merger は自分の blockSize の封書だけを読む。
// 封書には blockSize を書かず、payload の長さで見分ける。
// 送る側と読む側で同じ設定の封筒を使う。
// 封筒は1回作って使い回す（作り直すと merger も作り直しになる）。
// 送る側は、1つの種類につき1度に1つの送信だけを映す。
// 作り直したら、前の送信は映さない。
// merger は種類ごとに1つの送信だけを組み立て、違う送信の封書が来たら乗り換える。
// この決まりを外れたとき（古い送信が映り込む、2台が同時に送る）は、
// 揃わないことがあるが、それでよい。
// completeCount は、K（block の数）だけから数える。
// 数えるのは LubyTransform の countToComplete。
// K が大きいと重い（1MB で 100ms 近い）ので、completeCount を読んだときに初めて数え、K ごとに覚えておく。
// 絵だけを使う送る側では数えず、読む側でも封書を読むコマの中では数えない。
// 中身の種類は、名前の crc32（4バイト）にして封書ごとのヘッダーに書く。
// 途中の状態は FrameProgress（読めた枚数と、要る枚数の目安）。
// 封書はバイナリなので、base45 の文字（ASCII のバイト列）にして断片にする（理由は Base45.ts）。
// 2次元コードの側は、受け取った文字をそのまま入れればよい。
export class FrameEnvelopeFormat implements EnvelopeFormat<FrameProgress>
{
  // 1通の封書に入れる本体のバイト数。
  // 小さくすると2次元コードが疎になり、読みやすくなる。
  public readonly blockSize: number;
  // K ごとの、数えた completeCount。送る側と読む側で使い回す。
  private readonly completeCountDict = new Map<number, number>();

  public constructor(blockSize: number)
  {
    if(!Number.isInteger(blockSize) || blockSize < 1)
    {
      throw new Error(`blockSize は 1 以上の整数にする（${blockSize}）`);
    }
    this.blockSize = blockSize;
  }

  public split(body: Uint8Array, dataType: string): SplitResult
  {
    if(body.length > MAX_BODY_LENGTH)
    {
      throw new Error(
        `本体が大きすぎる（${body.length} バイト。上限は ${MAX_BODY_LENGTH} バイト）`
      );
    }
    const encoder = new LubyTransform.LtEncoder(body, this.blockSize);
    if(encoder.k > MAX_BLOCK_COUNT)
    {
      throw new Error(
        `block が多すぎる（${encoder.k} 個。上限は ${MAX_BLOCK_COUNT} 個）`
      );
    }
    const dataTypeHash = hashDataType(dataType);
    const sessionId = randomSessionId();
    const toPart = (seed: number): Uint8Array => toText(Letter.encode({
      dataType: dataTypeHash,
      sessionId,
      seed,
      k: encoder.k,
      totalLen: encoder.totalLen,
      payload: encoder.createSymbol(seed),
    }));
    const k = encoder.k;
    const countToComplete = (): number => this.countToComplete(k);
    return {
      parts: seeds().map(toPart),
      get completeCount()
      {
        return countToComplete();
      },
    };
  }

  public createMerger(
    dataTypes: readonly string[]
  ): (part: Uint8Array) => MergeResult<FrameProgress>
  {
    const dataTypeDict = createDataTypeDict(dataTypes);
    // 種類ごとの、いま組み立てている送信。
    // 同じ種類の新しい送信が来たら、前の送信（送る側が作り直した）の途中を捨てる。
    const sessionDict = new Map<number, Session>();
    // 種類ごとの、直前に揃えたか捨てた送信の sessionId。
    // 印だけ残し、その封書はもう読まない。
    // 揃ったあとも映り続ける絵や、
    // 送信の切り替わりの1コマに混ざった前の絵を読まないため。
    // 直前の1つだけにするのは、sessionId（16ビットの乱数）が、
    // 昔の送信とたまたま同じになった新しい送信を読み落とさないため。
    // 直前の送信とたまたま同じ番号になった新しい送信は揃わない。
    // そうなるのは、送信1回ごとに 1/65536。
    const closedDict = new Map<number, number>();
    return (part) => {
      const letter = tryDecode(part);
      if(letter == null || !isWellFormed(letter, this.blockSize))
      {
        return { type: "skip" };
      }
      const dataType = dataTypeDict.get(letter.dataType);
      if(dataType == null)
      {
        return { type: "skip" };
      }
      if(closedDict.get(letter.dataType) === letter.sessionId)
      {
        return { type: "skip" };
      }
      let session = sessionDict.get(letter.dataType);
      if(session == null || session.sessionId !== letter.sessionId)
      {
        if(session != null)
        {
          closedDict.set(letter.dataType, session.sessionId);
        }
        session = {
          sessionId: letter.sessionId,
          decoder: new LubyTransform.LtDecoder(letter.k, letter.totalLen),
          seeds: new Set(),
        };
        sessionDict.set(letter.dataType, session);
      }
      // 同じ seed の重複と、同じ送信なのに長さの食い違うものは読まない。
      if(
        session.seeds.has(letter.seed)
        || session.decoder.totalLen !== letter.totalLen
      )
      {
        return { type: "skip" };
      }
      session.seeds.add(letter.seed);
      if(session.decoder.addSymbol(letter.seed, letter.payload))
      {
        sessionDict.delete(letter.dataType);
        closedDict.set(letter.dataType, letter.sessionId);
        return {
          type: "finish",
          dataType,
          body: session.decoder.getResult(),
        };
      }
      const k = letter.k;
      const countToComplete = (): number => this.countToComplete(k);
      return {
        type: "reading",
        dataType,
        progress: {
          readCount: session.seeds.size,
          get completeCount()
          {
            return countToComplete();
          },
        },
      };
    };
  }

  // seed 0 から順に何枚あれば戻せるか。同じ K は1回だけ数える。
  private countToComplete(k: number): number
  {
    const known = this.completeCountDict.get(k);
    if(known != null)
    {
      return known;
    }
    const count = LubyTransform.countToComplete(k);
    this.completeCountDict.set(k, count);
    return count;
  }
}

// 中身の種類の名前を、封書に書く crc32 から引けるようにする。
// crc32 が同じになる2つの名前は、封書の上で見分けられないので例外。
function createDataTypeDict(
  dataTypes: readonly string[]
): Map<number, string>
{
  const dataTypeDict = new Map<number, string>();
  for(const dataType of dataTypes)
  {
    const hash = hashDataType(dataType);
    const other = dataTypeDict.get(hash);
    if(other != null && other !== dataType)
    {
      throw new Error(
        `中身の種類 "${other}" と "${dataType}" は、封書の上で見分けられない（crc32 が同じ）`
      );
    }
    dataTypeDict.set(hash, dataType);
  }
  return dataTypeDict;
}

// この封筒の正しい送信から出てくる形か。
// payload は blockSize ちょうどで、k は totalLen から決まり、どちらも上限の中にある。
// 別の blockSize の封筒の封書や、k が totalLen と食い違う封書、
// 上限を超える封書を、ここで落とす。
function isWellFormed(letter: LetterData, blockSize: number): boolean
{
  return letter.payload.length === blockSize
    && letter.totalLen <= MAX_BODY_LENGTH
    && letter.k <= MAX_BLOCK_COUNT
    && letter.k === LubyTransform.countBlocks(letter.totalLen, blockSize);
}

function hashDataType(dataType: string): number
{
  return crc32(new TextEncoder().encode(dataType));
}

function randomSessionId(): number
{
  return crypto.getRandomValues(new Uint16Array(1))[0];
}

// 0 から順に、終わりなく。
function* seeds(): Generator<number, never, undefined>
{
  for(let seed = 0; ; seed = (seed + 1) >>> 0)
  {
    yield seed;
  }
}

// 封書を base45 の文字にし、ASCII のバイト列で返す。
function toText(letter: Uint8Array): Uint8Array
{
  return new TextEncoder().encode(Base45.encode(letter));
}

// 断片を base45 から戻し、封書として読む。
// base45 で戻せないもの（ほかの用途の2次元コード）や、封書として壊れているものは null。
function tryDecode(part: Uint8Array): LetterData | null
{
  const letter = Base45.decode(new TextDecoder().decode(part));
  if(letter == null)
  {
    return null;
  }
  try
  {
    return Letter.decode(letter);
  }
  catch
  {
    return null;
  }
}

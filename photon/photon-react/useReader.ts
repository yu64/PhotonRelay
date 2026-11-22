import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  CodeFormat,
  DataFormat,
  Detected,
  EnvelopeFormat,
  MergeResult,
  Point,
} from "photon-core";
import type { ReadListener } from "photon-react/on";

// =============================================================================
// MARK: 公開する型

export interface ReaderState
{
  // 最後に読み終えたコマで読めた2次元コードの位置。緑の枠を描く。
  // 座標は read に渡した画像の画素（video なら videoWidth × videoHeight）。
  // 点は左上・右上・右下・左下の順（CodeFormat の Detected.box のまま）。
  readonly boxes: readonly (readonly Point[])[];
  // 最後の読み取りの失敗（wasm が読めない、など）。次に読めたら null に戻る。
  readonly error: Error | null;
  // 渡した形式の、組み立ての途中。形式の封筒と種類の組で引く。
  // 途中のものが無ければ null。
  // 値の意味は封筒が決める（FRAME は戻せた block の割合 0〜1）。
  // 送る側が止まっても、値は残ったままになる。
  getProgress<TProgress>(
    format: DataFormat<unknown, TProgress>
  ): TProgress | null;
  // 1コマ分の画像を読む。参照はずっと同じなので、effect の依存に入れてよい。
  // 最後まで読んだら（何も映らなくても、失敗しても）true、
  // 読まなかったら false を返す。
  // 失敗しても投げない（error に出し、true を返す）。
  // enabled が false のあいだと、前の read の途中は、何もせずに false を返す。
  // 読んでいるあいだに止めた・作り直した・外したときの結果も、捨てて false を返す。
  // video のコマなら false は気にせず次のコマを渡せばよい。
  // 画像を何枚か続けて渡すときは、前の read を await してから次を渡す。
  // そうすれば、前の read の途中で false にはならない。
  // そのときの false は止めた・作り直した・外したときなので、渡し直さずに打ち切る。
  // 作り直したときは集めかけが消えているので、最初の画像から渡し直す。
  // enabled を変えた直後は、画面に出るまで前の値のまま動く。
  // setEnabled(true) のすぐあとや、子の layout effect から呼ぶと false になる。
  // effect か requestVideoFrameCallback から呼ぶ。
  // 動かし直した直後も、前の read が終わるまでは読まない。
  // 同じ codeFormat の detect を2つ同時に走らせないため。
  // まだ映っていない video を渡すと読み取りに失敗し、error に出る。
  // video の requestVideoFrameCallback から呼べば起きない。
  // QR が見つかったかは、次の描画の boxes と error を見る。
  read(source: ImageBitmapSource): Promise<boolean>;
}

// =============================================================================
// MARK: 内部の型と定数

interface Merger
{
  readonly envelope: EnvelopeFormat<unknown>;
  readonly merge: (part: Uint8Array) => MergeResult<unknown>;
}

// setResult で頼んだ結果が、どの merger の組の、枠もエラーも無いものか。
interface Requested
{
  readonly mergers: readonly Merger[];
  readonly isEmpty: boolean;
}

interface Latest
{
  readonly handlers: readonly ReadListener[];
  readonly codeFormat: CodeFormat;
  readonly mergers: readonly Merger[] | null;
}

// 封筒ごと、種類ごとの、組み立ての途中。
type Progress = ReadonlyMap<
  EnvelopeFormat<unknown>,
  ReadonlyMap<string, unknown>
>;

interface ReadResult
{
  readonly mergers: readonly Merger[];
  readonly boxes: readonly (readonly Point[])[];
  readonly error: Error | null;
  readonly progress: ReadProgress;
}

// merger が skip 以外を返したもの。
// 同じ種類でも封筒が違えば別のハンドラなので、どの封筒の merger からかを付ける。
interface Merged
{
  readonly envelope: EnvelopeFormat<unknown>;
  readonly result: Exclude<MergeResult<unknown>, { readonly type: "skip" }>;
}

// 封筒ごとに受け取る種類をまとめたもの。
interface EnvelopeGroup
{
  readonly envelope: EnvelopeFormat<unknown>;
  // 重ねず、並べ替えたもの。
  readonly dataTypes: readonly string[];
}

const NO_BOXES: readonly (readonly Point[])[] = [];

// =============================================================================
// MARK: フック

// read で渡された1コマごとに、読めた中身を全部の封筒の merger に渡す。
// 揃ったら、その封筒を使い種類が合うハンドラを呼ぶ。
// カメラの映像からコマを拾って read に渡すのは画面の仕事。
// ほかの hook と video を分け合えるよう、ここでは video を持たない。
// 同じ種類を設定の違う封筒に入れた形式を両方渡せば、
// どちらの設定で送られても読める。
// 封筒が違えば別のハンドラ。
// merger は封筒ごとに1つ（同じ封筒を使う形式どうしで共有する）。
// 作り直すのは、enabled が切り替わったときか、
// 封筒そのものか受け取る種類が変わったときだけ。
// enabled は受信の区切り。
// true のあいだだけ read が読み、false にすると集めかけを捨てる。
// 時間では何も進まないので、送る側の isRunning とは役目が違う。
// 一時停止ではない。
// 集めかけを残して止めたいなら、
// enabled は true のままにして read を呼ばなければよい。
// handlers は描画のたびに on(...) で作り直してよい。
// 封筒と種類が同じなら、merger はそのまま。
// enabled を false にして true に戻す（止めて動かし直す）と merger を作り直す。
// なので、まだ映っている送信はもう一度揃い、同じ中身がもう一度ハンドラに届く。
// 送信の決まり（設計書 §7）を外れたとき（2つ以上前の送信が映り込む、など）も、
// もう一度届くことがある。
export function useReader(
  handlers: readonly ReadListener[],
  options: {
    readonly codeFormat: CodeFormat;
    readonly enabled: boolean;
  }
): ReaderState
{
  const { codeFormat, enabled } = options;
  const groups = useEnvelopeGroups(handlers);
  // React は useMemo の結果を捨てて作り直してもよいことになっている。
  // それでも、今は捨てないものとして使う。
  // 捨てられると、集めかけが消えるだけでなく、
  // まだ映っている同じ送信がもう一度揃い、同じ中身がハンドラに二度届く。
  const mergers = useMemo(
    () => (
      enabled
        ? groups.map((group): Merger => ({
          envelope: group.envelope,
          merge: group.envelope.createMerger(group.dataTypes),
        }))
        : null
    ),
    [groups, enabled]
  );
  // read から引く、画面に出したときの値。
  // 描画から反映までのあいだに揃ったときは、1つ前のハンドラを呼ぶ。
  // 外したときと作り直すあいだは merger を null にして、
  // 読み終わった古い read の結果を捨てさせる。
  // 毎回の描画の値を写すので、依存は付けない。
  // 後片付けも描画のたびに走り、すぐ次の値で上書きされる。
  const latest = useRef<Latest>({ handlers, codeFormat, mergers: null });
  useLayoutEffect(() => {
    latest.current = { handlers, codeFormat, mergers };
    return () => {
      latest.current = { ...latest.current, mergers: null };
    };
  });
  const isBusy = useRef(false);
  // どの merger の組の結果かも一緒に持ち、
  // 作り直した直後に前の結果を出さないようにする。
  const [result, setResult] = useState<ReadResult | null>(null);
  // 最後に setResult で頼んだ結果が、どの merger の組の、枠もエラーも無いものか。
  // 何も変わらないときに setResult を呼ばないために見る。
  // 同じ値を返しても、React は1回描き直すことがある。
  // 画面に出たものではなく頼んだものを見る。
  // 出る前に次の read が終わっても、前の枠を消し忘れない。
  const requested = useRef<Requested | null>(null);
  const read = useCallback(async (
    source: ImageBitmapSource
  ): Promise<boolean> => {
    // running は、この read を始めたときの merger の組。
    const { mergers: running, codeFormat } = latest.current;
    if(running === null || isBusy.current)
    {
      return false;
    }
    isBusy.current = true;
    let found: readonly Detected[];
    try
    {
      found = await codeFormat.detect(source);
    }
    catch(e)
    {
      if(latest.current.mergers !== running)
      {
        return false;
      }
      const error = (e instanceof Error ? e : new Error(String(e)));
      requested.current = { mergers: running, isEmpty: false };
      setResult((previous) => ({
        mergers: running,
        boxes: NO_BOXES,
        error,
        progress: getPreviousProgress(previous, running),
      }));
      return true;
    }
    finally
    {
      isBusy.current = false;
    }
    // 読んでいるあいだに止めた、作り直した、外した。
    if(latest.current.mergers !== running)
    {
      return false;
    }
    const merged = mergeAll(running, found);
    // 何も映らないコマが続くあいだは、描き直さない。
    const last = requested.current;
    const isNothingNew = found.length === 0
      && last !== null
      && last.mergers === running
      && last.isEmpty;
    if(!isNothingNew)
    {
      requested.current = { mergers: running, isEmpty: found.length === 0 };
      setResult((previous) => ({
        mergers: running,
        boxes: found.map((detected) => detected.box),
        error: null,
        progress: getPreviousProgress(previous, running).update(merged),
      }));
    }
    fireReceive(merged, latest.current.handlers);
    return true;
  }, []);
  const current = (
    mergers !== null && result !== null && result.mergers === mergers
      ? result
      : null
  );
  return {
    boxes: current?.boxes ?? NO_BOXES,
    error: current?.error ?? null,
    getProgress<TProgress>(
      format: DataFormat<unknown, TProgress>
    ): TProgress | null
    {
      return current?.progress.get(format) ?? null;
    },
    read,
  };
}

// =============================================================================
// MARK: 内部の処理

// 読めた中身を全部の merger に渡し、skip 以外を届いた順に並べる。
// 順番を残すのは、同じコマで、揃った送信のあとに同じ種類の別の送信が来ても、
// そちらの途中を消さないため。
function mergeAll(
  mergers: readonly Merger[],
  found: readonly Detected[]
): Merged[]
{
  const merged: Merged[] = [];
  for(const detected of found)
  {
    for(const merger of mergers)
    {
      const result = merger.merge(detected.data);
      if(result.type !== "skip")
      {
        merged.push({ envelope: merger.envelope, result });
      }
    }
  }
  return merged;
}

// 揃ったものを、封筒と種類が合うハンドラに渡す。
// ハンドラが投げても、同じコマで揃ったほかのものは渡す。
// 投げたものは読み取りの失敗（error）にせず、外へ出す。
function fireReceive(
  merged: readonly Merged[],
  handlers: readonly ReadListener[]
): void
{
  for(const { envelope, result } of merged)
  {
    if(result.type !== "finish")
    {
      continue;
    }
    for(const handler of handlers)
    {
      if(
        handler.format.envelope === envelope
        && handler.format.type === result.dataType
      )
      {
        try
        {
          handler.receive(result.body);
        }
        catch(e)
        {
          reportUncaught(e);
        }
      }
    }
  }
}

// 同じ merger の組の、前の途中。
function getPreviousProgress(
  previous: ReadResult | null,
  mergers: readonly Merger[]
): ReadProgress
{
  return (
    previous !== null && previous.mergers === mergers
      ? previous.progress
      : new ReadProgress(new Map())
  );
}

// handlers を封筒ごとにまとめる。
// handlers は描画のたびに作り直されることが多い。
// なので、封筒と種類が画面に出したときと同じなら、そのときのものを返し、
// merger を作り直させない。
// 比べる相手は画面に出したあとで書き換える。
// 描画の中で書くと、捨てられた描画の値と比べてしまう。
function useEnvelopeGroups(
  handlers: readonly ReadListener[]
): readonly EnvelopeGroup[]
{
  const next = groupByEnvelope(handlers);
  const committed = useRef(next);
  const groups = (
    isSameGroups(committed.current, next) ? committed.current : next
  );
  useLayoutEffect(() => {
    committed.current = groups;
  });
  return groups;
}

function groupByEnvelope(
  handlers: readonly ReadListener[]
): readonly EnvelopeGroup[]
{
  const typesDict = new Map<EnvelopeFormat<unknown>, Set<string>>();
  for(const handler of handlers)
  {
    const types = typesDict.get(handler.format.envelope) ?? new Set<string>();
    types.add(handler.format.type);
    typesDict.set(handler.format.envelope, types);
  }
  return [...typesDict].map(([envelope, types]) => ({
    envelope,
    dataTypes: [...types].sort(),
  }));
}

// 封筒と受け取る種類が同じか。
// 並びは見ない（handlers の並べ替えだけで merger を作り直さない）。
function isSameGroups(
  a: readonly EnvelopeGroup[],
  b: readonly EnvelopeGroup[]
): boolean
{
  if(a.length !== b.length)
  {
    return false;
  }
  const dataTypesDict = new Map(
    b.map((group) => [group.envelope, group.dataTypes])
  );
  return a.every((group) => {
    const dataTypes = dataTypesDict.get(group.envelope);
    return dataTypes !== undefined
      && dataTypes.length === group.dataTypes.length
      && dataTypes.every((dataType, i) => dataType === group.dataTypes[i]);
  });
}

// 投げられたものを、React の外で、捕まえられなかった例外として出す。
// reportError の無い環境では、マイクロタスクで投げ直す。
function reportUncaught(error: unknown): void
{
  if(typeof globalThis.reportError === "function")
  {
    globalThis.reportError(error);
    return;
  }
  queueMicrotask(() => {
    throw error;
  });
}

// =============================================================================
// MARK: 組み立ての途中

// 封筒ごと、種類ごとの、組み立ての途中。
// 値の型は形式ごとに違うので中では unknown で持ち、get で形式の型にして返す。
// 値を書くのは update だけで、書くときの封筒と種類は merger が揃えたもの。
// なので、形式の封筒と種類で引いた値は、その形式の途中の値になっている。
class ReadProgress
{
  private readonly progressDict: Progress;

  public constructor(progressDict: Progress)
  {
    this.progressDict = progressDict;
  }

  // 形式の封筒と種類の組で引く。途中のものが無ければ null。
  public get<TProgress>(
    format: DataFormat<unknown, TProgress>
  ): TProgress | null
  {
    const progress = this.progressDict.get(format.envelope)?.get(format.type);
    return (progress == null ? null : progress as TProgress);
  }

  // 届いた順に、途中のものは書き、揃ったものは消す。
  // 前の Map は変えずに、新しい Map を作る。
  public update(merged: readonly Merged[]): ReadProgress
  {
    if(merged.length === 0)
    {
      return this;
    }
    const nextDict = new Map<EnvelopeFormat<unknown>, Map<string, unknown>>();
    for(const [envelope, typeDict] of this.progressDict)
    {
      nextDict.set(envelope, new Map(typeDict));
    }
    for(const { envelope, result } of merged)
    {
      let typeDict = nextDict.get(envelope);
      if(typeDict === undefined)
      {
        typeDict = new Map();
        nextDict.set(envelope, typeDict);
      }
      if(result.type === "reading")
      {
        typeDict.set(result.dataType, result.progress);
      }
      else
      {
        typeDict.delete(result.dataType);
      }
    }
    return new ReadProgress(nextDict);
  }
}

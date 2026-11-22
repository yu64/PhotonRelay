import { useLayoutEffect, useRef } from "react";
import type { EnvelopeFormat } from "photon-core";
import type { ReadListener } from "photon-react/on";

// =============================================================================
// MARK: 公開する型

// 封筒ごとに受け取る種類をまとめたもの。
export interface EnvelopeGroup
{
  readonly envelope: EnvelopeFormat<unknown>;
  // 重ねず、並べ替えたもの。
  readonly dataTypes: readonly string[];
}

// =============================================================================
// MARK: フック

// handlers を封筒ごとにまとめる。
// handlers は描画のたびに作り直されることが多い。
// なので、封筒と種類が画面に出したときと同じなら、そのときのものを返し、
// merger を作り直させない。
// 比べる相手は画面に出したあとで書き換える。
// 描画の中で書くと、捨てられた描画の値と比べてしまう。
export function useEnvelopeGroups(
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

// =============================================================================
// MARK: 内部の処理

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

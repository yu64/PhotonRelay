import { createContext, useContext } from "react";
import type { CodeFormat } from "photon";

// 2次元コードの形式。main.tsx で1回だけ作って、ここから配る。
// 作り直すと送信が別のものになり、受信側の集めかけが無駄になるため（QrCodeFormat を参照）。
export const CodeFormatContext = createContext<CodeFormat | null>(null);

export function useCodeFormat(): CodeFormat
{
  const codeFormat = useContext(CodeFormatContext);
  if(codeFormat == null)
  {
    throw new Error("CodeFormatContext の外で使っている");
  }
  return codeFormat;
}

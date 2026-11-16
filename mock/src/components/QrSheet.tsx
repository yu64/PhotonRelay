import qrcode from "qrcode-generator";

type Props = {
  count: number;
  seed?: number;
  hits?: readonly boolean[];
};

// 本物の QR を格子状に描く（中身はダミー）。hits を渡すと、読めた QR に緑の印を重ねる。
export function QrSheet({ count, seed = 0, hits }: Props)
{
  const cols = Math.ceil(Math.sqrt(count));
  return (
    <div
      className="grid gap-[clamp(6px,3vw,20px)] bg-white p-[clamp(8px,3vw,20px)]"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: count }, (_, i) => (
        <QrCode
          key={i}
          text={`PhotonRelay mock ${seed + i} `.repeat(4)}
          hit={hits?.[i] ?? false}
        />
      ))}
    </div>
  );
}

type QrCodeProps = {
  text: string;
  hit: boolean;
};

function QrCode({ text, hit }: QrCodeProps)
{
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const rects: string[] = [];
  for(let r = 0; r < n; r++)
  {
    for(let c = 0; c < n; c++)
    {
      if(qr.isDark(r, c)) rects.push(`M${c} ${r}h1v1h-1z`);
    }
  }
  return (
    <div
      className={(
        hit
          ? "rounded-sm outline-4 outline-offset-2 outline-ok-strong"
          : "rounded-sm"
      )}
    >
      <svg
        viewBox={`0 0 ${n} ${n}`}
        className="block aspect-square w-full"
        shapeRendering="crispEdges"
      >
        <path
          d={rects.join("")}
          fill="#111"
        />
      </svg>
    </div>
  );
}

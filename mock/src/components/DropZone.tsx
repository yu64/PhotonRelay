type Props = {
  note?: string;
  compact?: boolean;
  fill?: boolean;
};

// fill は親の大きさいっぱいに広げる（送信画面で QR と同じ場所・同じ大きさに置くため）。
export function DropZone({ note, compact = false, fill = false }: Props)
{
  const size = (fill ? "flex h-full flex-col items-center justify-center px-4" : (compact ? "px-4 py-4" : "px-4 py-8"));
  return (
    <div className={`rounded-lg border border-dashed border-mute/60 text-center text-sm text-sub ${size}`}>
      <p>ファイルをドラッグ、またはクリックして選択</p>
      {note != null && <p className="mt-1 text-xs text-mute">{note}</p>}
    </div>
  );
}

import { useState } from "react";
import { IconBug, IconX } from "@tabler/icons-react";
import { mockScreens } from "../mockScreens";

// モック確認用。左下のボタンから、全画面・全状態へ飛べる一覧を開く。本実装には入れない。
export function DebugMenu()
{
  const [open, setOpen] = useState(false);
  const here = window.location.hash.slice(1);
  return (
    <div className="fixed bottom-4 left-4 z-50 text-sm">
      {open && (
        <ul className="mb-2 max-h-[70dvh] w-72 overflow-y-auto rounded-lg border border-line bg-panel py-1 shadow-lg">
          {mockScreens.map((s) => (
            <li key={s.name}>
              <a
                href={"#" + s.path}
                className={(s.path === here ? "block px-3 py-1.5 text-accent" : "block px-3 py-1.5 text-ink hover:bg-line/50")}
                onClick={() => setOpen(false)}
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        aria-label="画面一覧（デバッグ用）"
        title="画面一覧（デバッグ用）"
        className="rounded-full border border-line bg-panel p-2.5 text-sub shadow-md"
        onClick={() => setOpen(!open)}
      >
        {(open ? <IconX size={18} /> : <IconBug size={18} />)}
      </button>
    </div>
  );
}

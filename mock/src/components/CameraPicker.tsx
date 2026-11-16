import { useState } from "react";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";

type Props = {
  cameras: readonly string[];
  initialOpen?: boolean;
};

// カメラ名はブラウザが返すものをそのまま出す（言い換えるとレンズの区別が消える）。
// 1台しかなければ選ぶ必要がないので、名前を出すだけにする。
export function CameraPicker({ cameras, initialOpen = false }: Props)
{
  const [open, setOpen] = useState(initialOpen);
  const [current, setCurrent] = useState(0);
  const name = cameras[current] ?? "";
  if(cameras.length <= 1)
  {
    return (
      <span className="max-w-56 truncate rounded-md border border-line px-2 py-1 text-xs text-sub">
        {name}
      </span>
    );
  }
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        title={name}
        className="inline-flex max-w-56 items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-xs text-sub"
        onClick={() => setOpen(!open)}
      >
        <span className="truncate">{name}</span>
        <IconChevronDown
          size={14}
          className="shrink-0"
        />
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute left-0 z-10 mt-1 min-w-full rounded-lg border border-line bg-page py-1 text-sm shadow-lg"
        >
          {cameras.map((c, i) => (
            <li
              key={c}
              role="option"
              aria-selected={i === current}
            >
              <button
                type="button"
                className="flex w-full items-center gap-2 whitespace-nowrap px-3 py-1.5 text-left"
                onClick={() => {
                  setCurrent(i);
                  setOpen(false);
                }}
              >
                <IconCheck
                  size={14}
                  className={(i === current ? "text-accent" : "invisible")}
                />
                {c}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

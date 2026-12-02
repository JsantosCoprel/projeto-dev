import { useState } from "react";
import { Smile, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const EMOJIS =
  "🚀 ✅ ⚠️ 🐛 🔥 💡 📌 📝 📅 ⏳ 🔒 🔧 ⚙️ 🧪 📦 🎯 ⭐ 💬 👀 👍 🙌 🎉 📊 📈 🧩 🛠️ 🔗 📎 🗂️ 💻 🖥️ 📱 🌐 🔍 🧠 ❗ ❓ 🟢 🟡 🔴 🔵 🟣".split(" ");

export function EmojiPickerField({
  value,
  onChange,
  size = "default",
  clearable,
  className,
}: {
  value: string | null | undefined;
  onChange: (v: string) => void;
  size?: "sm" | "default";
  clearable?: boolean;
  className?: string;
  [key: string]: unknown;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center justify-center rounded-md border bg-background hover:bg-accent",
            size === "sm" ? "h-8 w-8 text-base" : "h-10 w-10 text-lg",
            className,
          )}
        >
          {value ? value : <Smile className="h-4 w-4 text-muted-foreground" />}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="start">
        <div className="grid grid-cols-8 gap-1">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              className="rounded p-1 text-lg hover:bg-accent"
              onClick={() => {
                onChange(e);
                setOpen(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
        {clearable && value ? (
          <button
            type="button"
            className="mt-2 flex w-full items-center justify-center gap-1 rounded border py-1 text-xs text-muted-foreground hover:bg-accent"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            <X className="h-3 w-3" /> Remover emoji
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

'use client';

import { Smile } from 'lucide-react';
import { useRef, useState } from 'react';
import { IconButton } from '@/components/ui/icon-button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const GROUPS: [title: string, emoji: string][] = [
  ['Faces', '😀 😄 😅 😂 🙂 😉 😊 😍 😘 😎 🤩 🥳 🤔 😐 😮 😢 😭 😡 😴 🤒'],
  ['Hands', '👍 👎 👌 👋 🙏 👏 🙌 🤝 💪 ✌️ 🤞 👉 👆 🫶'],
  ['Hearts and signs', '❤️ 🧡 💛 💚 💙 💜 💯 ✅ ❌ ⚠️ ❗ ❓ ⭐ 🔥 ✨ 🎉'],
  ['Things', '📍 📞 📷 📦 🚚 🛒 💳 💰 🧾 📅 ⏰ 🔑 🏠 🚗 🎁 ☕ 🌹 ☀️ 🌧️ 🔧'],
];

export function EmojiMenu({ onPick }: { onPick: (emoji: string) => void }): JSX.Element {
  const [open, setOpen] = useState(false);
  /** Then the cursor goes back to the text instead of to this button. */
  const picked = useRef(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton label="Add an emoji">
          <Smile className="h-4 w-4" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Emoji"
        className="thin-scroll max-h-[300px] w-[292px] touch:w-[340px] overflow-y-auto"
        onCloseAutoFocus={(e) => {
          if (picked.current) e.preventDefault();
          picked.current = false;
        }}
      >
        {GROUPS.map(([title, emoji]) => (
          <div key={title} role="group" aria-label={title}>
            <div className="menu-title">{title}</div>
            <div className="grid grid-cols-8">
              {emoji.split(' ').map((e) => (
                <button
                  key={e}
                  type="button"
                  className="grid h-[34px] touch:h-10 place-items-center rounded-lg text-xl leading-none hover:bg-[var(--fill-strong)]"
                  onClick={() => {
                    setOpen(false);
                    picked.current = true;
                    onPick(e);
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

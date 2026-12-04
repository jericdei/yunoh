"use client";

import { AVATAR_COLORS, AVATAR_EMOJIS, LIMITS, lastEmoji } from "@yunoh/shared";
import { Shuffle } from "lucide-react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/cn";
import { isValidName, type Profile, randomAvatar } from "@/lib/profile";

interface ProfileEditorProps {
  value: Profile;
  onChange: (profile: Profile) => void;
}

export function ProfileEditor({ value, onChange }: ProfileEditorProps) {
  const setAvatar = (patch: Partial<Profile["avatar"]>) =>
    onChange({ ...value, avatar: { ...value.avatar, ...patch } });

  const nameOk = isValidName(value.name);
  const isCustomEmoji = !(AVATAR_EMOJIS as readonly string[]).includes(value.avatar.emoji);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <button
          type="button"
          title="Randomize avatar"
          onClick={() => setAvatar(randomAvatar())}
          className="group relative cursor-pointer transition hover:scale-105 active:scale-95"
        >
          <AvatarBadge avatar={value.avatar} size="lg" className="animate-wiggle" />
          <span className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full bg-felt-800 ring-2 ring-felt-950 transition group-hover:rotate-180">
            <Shuffle className="size-4" />
          </span>
        </button>
        <label className="flex-1 space-y-2">
          <span className="text-sm font-semibold text-white/60">
            Your name <span className="text-coral">*</span>
          </span>
          <Input
            value={value.name}
            maxLength={LIMITS.nameLength}
            placeholder="Card Shark"
            required
            aria-invalid={!nameOk}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
          {!nameOk && <span className="block text-xs text-white/50">Pick a name to start playing.</span>}
        </label>
      </div>

      <div className="grid grid-cols-8 gap-1.5">
        {AVATAR_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => setAvatar({ emoji })}
            className={cn(
              "aspect-square cursor-pointer rounded-xl text-xl transition hover:scale-110 hover:bg-white/10",
              value.avatar.emoji === emoji && "bg-white/15 ring-2 ring-sun",
            )}
          >
            {emoji}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-3">
        <span className="text-sm font-semibold text-white/60">Or any emoji</span>
        <input
          // Shows your custom pick; typing (or pasting) keeps just the last emoji entered.
          value={isCustomEmoji ? value.avatar.emoji : ""}
          onChange={(e) => {
            const emoji = lastEmoji(e.target.value);
            if (emoji) setAvatar({ emoji });
          }}
          placeholder="😎"
          aria-label="Custom avatar emoji"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className={cn(
            "h-11 w-16 rounded-xl border border-white/10 bg-black/30 text-center text-2xl outline-none placeholder:opacity-30 focus:border-sun/60",
            isCustomEmoji && "ring-2 ring-sun",
          )}
        />
        <span className="text-xs text-white/40">Use your emoji keyboard</span>
      </label>

      <div className="flex justify-between gap-2">
        {AVATAR_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Color ${color}`}
            onClick={() => setAvatar({ color })}
            className={cn(
              "size-7 cursor-pointer rounded-full transition hover:scale-110",
              value.avatar.color === color && "ring-2 ring-white ring-offset-2 ring-offset-felt-900",
            )}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
    </div>
  );
}

"use client";

import { useT } from "@/lib/i18n/client";
import { Camera, Loader2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { saveAvatarAction } from "@/app/(app)/profile/actions";
import { Avatar } from "@/components/profile/avatar";

/** Profile photo: picked, cropped to a square and shrunk in the browser, then stored. */
export function AvatarUpload({ name, image }: { name: string; image: string | null }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState(image);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function pick(file: File) {
    setError(null);
    const img = await createImageBitmap(file).catch(() => null);
    if (!img) return setError("Image illisible.");
    const size = 256;
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    canvas
      .getContext("2d")!
      .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    const data = canvas.toDataURL("image/jpeg", 0.85);
    setSrc(data);
    start(async () => {
      const r = await saveAvatarAction(data);
      if (!r.ok) setError(r.message);
    });
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="group relative rounded-full focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none"
        aria-label={t("Changer la photo de profil")}
      >
        <Avatar name={name} image={src} className="size-20 text-2xl" />
        <span className="absolute inset-0 grid place-items-center rounded-full bg-foreground/45 text-background opacity-0 transition-opacity group-hover:opacity-100">
          {pending ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
        </span>
      </button>
      <div className="text-sm">
        <button type="button" onClick={() => input.current?.click()} className="font-medium hover:underline">
          {src ? t("Changer la photo") : t("Ajouter une photo")}
        </button>
        <p className="text-xs text-muted-foreground">{t("Recadrée en carré automatiquement.")}</p>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

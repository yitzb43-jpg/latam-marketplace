"use client";
import { useRef, useState } from "react";
import { preparePhotoUpload } from "@/app/actions/supplier";
import { useT } from "@/lib/i18n/client";

// Picks a product photo, makes a large and a small copy right in the browser, and sends both
// straight to photo storage. The form then only carries the photo's name.
export function PhotoField({ current }: { current: string | null }) {
  const t = useT();
  const [state, setState] = useState<"empty" | "busy" | "done" | "failed">("empty");
  const [photo, setPhoto] = useState({ name: "", preview: "" });
  const latest = useRef(0);

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    const mine = ++latest.current;
    setPhoto({ name: "", preview: "" });
    input.setCustomValidity("");
    if (!file) return setState("empty");
    setState("busy");
    input.setCustomValidity(t("Your photo is still uploading. Please wait a moment."));
    try {
      const image = await load(file);
      const [large, small, spot] = await Promise.all([shrink(image, 1600), shrink(image, 480), preparePhotoUpload()]);
      if ("error" in spot) throw new Error(spot.error);
      await Promise.all([send(spot.large, large), send(spot.small, small)]);
      if (mine !== latest.current) return; // another photo was picked meanwhile
      setPhoto({ name: spot.name, preview: image.src });
      setState("done");
    } catch {
      if (mine !== latest.current) return;
      input.value = "";
      setState("failed");
    }
    input.setCustomValidity("");
  }

  const shown = photo.preview || current;
  return (
    <div className="flex flex-col gap-2">
      <label className="label">{t("Photo")}<input type="file" accept="image/*" onChange={(e) => pick(e.currentTarget)} className="field" /></label>
      <input type="hidden" name="photo" value={photo.name} />
      {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the photo just picked */}
      {shown && <img src={shown} alt="" className={`aspect-[4/3] w-40 rounded-[10px] object-cover ${state === "busy" ? "opacity-40" : ""}`} />}
      <p role="status" className={`text-sm ${state === "failed" ? "font-semibold text-rust" : "text-muted"}`}>
        {state === "busy" ? t("Uploading your photo…")
          : state === "done" ? t("Photo ready. Save the product to use it.")
          : state === "failed" ? t("That photo didn't work. Please try again or pick another one.")
          : current ? t("Leave empty to keep the current photo.") : t("Any size is fine. We make it smaller for you.")}
      </p>
    </div>
  );
}

function load(file: File) {
  return new Promise<HTMLImageElement>((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => fail(new Error("not a photo"));
    image.src = URL.createObjectURL(file);
  });
}

// JPEG, because Safari can't make WebP.
function shrink(image: HTMLImageElement, longest: number) {
  const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff"; // behind see-through logos
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/jpeg", 0.8));
}

async function send(url: string, photo: Blob) {
  const response = await fetch(url, { method: "PUT", body: photo, headers: { "content-type": "image/jpeg", "cache-control": "max-age=31536000" } });
  if (!response.ok) throw new Error(`upload failed: ${response.status}`);
}

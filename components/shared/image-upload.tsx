"use client";

import * as React from "react";
import { ImagePlus, Link2, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  compressImageClientSide,
  formatFileSize,
} from "@/lib/image-compression";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ImageUpload({
  value,
  onChange,
  purpose = "cover",
  eventId,
  label = "Upload Image",
}: {
  value: string;
  onChange: (url: string, publicId?: string) => void;
  purpose?: "cover" | "receipt" | "avatar";
  eventId?: string;
  label?: string;
}) {
  const [uploading, setUploading] = React.useState(false);
  const [statusLabel, setStatusLabel] = React.useState("");
  const [showUrlInput, setShowUrlInput] = React.useState(false);
  const [urlDraft, setUrlDraft] = React.useState(value);
  const fileRef = React.useRef<HTMLInputElement>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    setUploading(true);
    setStatusLabel("Compressing...");
    try {
      const { file, originalBytes, compressedBytes, format } =
        await compressImageClientSide(rawFile, purpose);

      setStatusLabel("Uploading...");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("purpose", purpose);
      if (eventId) fd.append("eventId", eventId);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        url?: string;
        publicId?: string;
        error?: string;
      };

      if (!res.ok || !data.url) {
        toast.error(data.error ?? "Failed to upload image");
        setShowUrlInput(true);
        return;
      }

      onChange(data.url, data.publicId);
      setUrlDraft(data.url);
      toast.success(
        `Uploaded ${format.toUpperCase()} (${formatFileSize(originalBytes)} → ${formatFileSize(compressedBytes)})`,
      );
    } catch {
      toast.error("Could not compress or upload image");
    } finally {
      setUploading(false);
      setStatusLabel("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function applyUrl() {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      onChange("", "");
      setShowUrlInput(false);
      return;
    }
    try {
      new URL(trimmed);
      onChange(trimmed, "");
      setShowUrlInput(false);
    } catch {
      toast.error("Enter a valid HTTPS image URL");
    }
  }

  return (
    <div className="space-y-2.5">
      <input
        ref={fileRef}
        type="file"
        accept="image/avif,image/webp,image/jpeg,image/png,image/gif"
        onChange={handleFileChange}
        className="hidden"
      />

      {value ? (
        <div className="relative overflow-hidden rounded-xl border border-border bg-zinc-900/60">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt="Uploaded preview"
            className="h-40 w-full object-cover"
          />
          <div className="absolute right-2 top-2 flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              Replace
            </Button>
            <Button
              type="button"
              size="icon"
              variant="destructive"
              className="h-8 w-8"
              onClick={() => {
                onChange("", "");
                setUrlDraft("");
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            ) : (
              <ImagePlus className="h-4 w-4 text-primary" />
            )}
            {uploading ? statusLabel || "Uploading..." : label}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowUrlInput((prev) => !prev)}
          >
            <Link2 className="h-3.5 w-3.5" />
            Use Image URL
          </Button>
        </div>
      )}

      {showUrlInput && (
        <div className="flex gap-2">
          <Input
            placeholder="https://images.unsplash.com/..."
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
          />
          <Button type="button" size="sm" variant="secondary" onClick={applyUrl}>
            Apply
          </Button>
        </div>
      )}
    </div>
  );
}

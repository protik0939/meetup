import { NextResponse } from "next/server";
import {
  getSession,
  getEventMembership,
  isSuperAdmin,
} from "@/lib/permissions";
import {
  isCloudinaryConfigured,
  uploadImageToCloudinary,
  validateImageFile,
} from "@/lib/cloudinary";

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session?.user) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 },
      );
    }
    if (!session.user.emailVerified) {
      return NextResponse.json(
        { error: "Email verification required" },
        { status: 403 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const purpose = String(formData.get("purpose") ?? "cover");
    const eventId = formData.get("eventId")
      ? String(formData.get("eventId"))
      : null;

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No image file provided" },
        { status: 400 },
      );
    }

    const fileError = validateImageFile(file);
    if (fileError) {
      return NextResponse.json({ error: fileError }, { status: 400 });
    }

    if (eventId) {
      const membership = await getEventMembership(
        eventId,
        session.user.id,
        isSuperAdmin(session.user),
      );
      if (!membership) {
        return NextResponse.json(
          { error: "You do not have permission to upload files to this event." },
          { status: 403 },
        );
      }
    }

    if (!isCloudinaryConfigured()) {
      return NextResponse.json(
        {
          error:
            "Cloudinary credentials are not configured in .env. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET, or paste a direct image URL.",
        },
        { status: 503 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safePurpose =
      purpose === "receipt"
        ? "receipts"
        : purpose === "avatar"
          ? "avatars"
          : purpose === "chat"
            ? "chat"
            : "covers";
    const folder = eventId
      ? `meetup/events/${eventId}/${safePurpose}`
      : `meetup/users/${session.user.id}/${safePurpose}`;

    const uploaded = await uploadImageToCloudinary({
      buffer,
      mimeType: file.type,
      folder,
    });

    return NextResponse.json(uploaded);
  } catch (err) {
    console.error("[Upload API]", err);
    return NextResponse.json(
      { error: "Upload failed. Check Cloudinary configuration." },
      { status: 500 },
    );
  }
}

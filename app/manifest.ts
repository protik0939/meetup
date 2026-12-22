import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Meetuplex — Universal Event Management Platform",
    short_name: "Meetuplex",
    description:
      "Plan, collaborate, split finances, assign tasks, run polls, and manage any event—even offline.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#0b0c0f",
    theme_color: "#f97316",
    categories: ["productivity", "social", "lifestyle"],
    icons: [
      { src: "/pwa/icon-72x72.png", sizes: "72x72", type: "image/png" },
      { src: "/pwa/icon-96x96.png", sizes: "96x96", type: "image/png" },
      { src: "/pwa/icon-128x128.png", sizes: "128x128", type: "image/png" },
      { src: "/pwa/icon-144x144.png", sizes: "144x144", type: "image/png" },
      { src: "/pwa/icon-152x152.png", sizes: "152x152", type: "image/png" },
      { src: "/pwa/icon-180x180.png", sizes: "180x180", type: "image/png" },
      { src: "/pwa/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/pwa/icon-384x384.png", sizes: "384x384", type: "image/png" },
      { src: "/pwa/icon-512x512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/pwa/maskable-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa/maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "My Dashboard",
        short_name: "Dashboard",
        url: "/dashboard",
        icons: [{ src: "/pwa/icon-192x192.png", sizes: "192x192" }],
      },
      {
        name: "Create Event",
        short_name: "New Event",
        url: "/events/new",
        icons: [{ src: "/pwa/icon-192x192.png", sizes: "192x192" }],
      },
      {
        name: "My Profile",
        short_name: "Profile",
        url: "/profile",
        icons: [{ src: "/pwa/icon-192x192.png", sizes: "192x192" }],
      },
    ],
    screenshots: [
      {
        src: "/pwa/screenshot-wide.png",
        sizes: "1280x720",
        type: "image/png",
        form_factor: "wide",
        label: "Meetuplex Universal Event Workspace",
      },
      {
        src: "/pwa/screenshot-mobile.png",
        sizes: "540x960",
        type: "image/png",
        form_factor: "narrow",
        label: "Meetuplex Mobile Experience",
      },
    ],
  };
}

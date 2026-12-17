import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Embat: avisa el port", short_name: "Embat", start_url: "/avisa", display: "standalone", background_color: "#1b2c74", theme_color: "#1b2c74", lang: "ca", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
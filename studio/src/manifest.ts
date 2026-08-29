/** Mirrors the StoreManifest that `goldie manifest` writes to out/store.json. */

export type Theme = {
  background: string;
  headlineColor: string;
  subheadColor: string;
  fontFamily: string;
  /** Fraction of the frame height reserved for copy above the device. */
  copyHeightRatio: number;
  /** Fraction of the frame width the device bezel occupies. */
  deviceWidthRatio: number;
};

/** Mirrors Decoration in src/config.ts; image `src` values are urls under out/web. */
export type Decoration =
  | {
      kind: "badge";
      text: Record<string, string>;
      position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
      background?: string;
      color?: string;
    }
  | { kind: "image"; src: string; x: number; y: number; width: number; rotate?: number };

export type LayoutEntry = { key: string; label: string; description: string; span: number };
export type TemplateEntry = { key: string; label: string; description: string; sequence: string[] };

export type DeviceEntry = {
  key: string;
  label: string;
  simulatorName: string;
  screenshot: { width: number; height: number };
  preview: { width: number; height: number };
};

export type DesignScene = {
  id: string;
  headline: Record<string, string>;
  subhead?: Record<string, string>;
  layout?: string;
  secondScene?: string;
  decorations?: Decoration[];
};

export type BundledFont = {
  key: string;
  family: string;
  fallback: string;
  faces: Array<{ weight: number; url: string }>;
};

export type DeviceCaptures = {
  screenshots: Array<{ sceneId: string; url: string }>;
  clips: Array<{ segmentId: string; url: string; durationSeconds: number }> | null;
};

export type Design = {
  theme: Theme;
  /** null when the config points at custom bezel art. */
  frameVariant: string | null;
  frameVariants: string[];
  customFrameUrl: string | null;
  /** Bundled typefaces with the @font-face sources to declare. */
  fonts: BundledFont[];
  layouts: LayoutEntry[];
  templates: TemplateEntry[];
  /** The theme's template: a built-in key, null for none, or the config's custom sequence. */
  template: string | string[] | null;
  /** The theme's default layout key. */
  layout: string;
  screenOnly: boolean;
  decorations: Decoration[];
  scenes: DesignScene[];
  preview: {
    sceneId: string;
    segments: Array<{ id: string }>;
  } | null;
  /** Raw capture urls per device key; a device is absent until `goldie capture` ran. */
  captures: Record<string, DeviceCaptures>;
};

export type StoreManifest = {
  generatedAt: string;
  app: {
    name: string;
    subtitle: Record<string, string>;
    developer: string;
    category: string;
    rating: number;
    ratingCount: string;
    ageRating: string;
    price: string;
    description: Record<string, string>;
  };
  devices: DeviceEntry[];
  locales: string[];
  design: Design;
};

/**
 * The site's base path: "/" in dev and `goldie studio`, the repo subpath
 * (e.g. "/goldie/") on a static deployment like GitHub Pages. Manifest
 * asset urls are relative and resolve against the page, but a few places
 * need the absolute prefix.
 */
export const BASE_URL = import.meta.env.BASE_URL;

/** True for a static deployment (GitHub Pages): no studio API behind it. */
export const STATIC_MODE = !!import.meta.env.VITE_GOLDIE_STATIC;

export async function loadManifest(): Promise<StoreManifest> {
  const res = await fetch(`${BASE_URL}store.json`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(
      "No out/store.json. Generate the assets first:  goldie all  (or  goldie manifest)",
    );
  }
  const manifest: StoreManifest = await res.json();
  if (!manifest.design?.fonts || !manifest.design.layouts) {
    throw new Error("out/store.json predates browser-side composition. Re-run: goldie manifest");
  }

  // Raw captures keep their names across a re-capture, so the manifest's
  // timestamp becomes a cache-buster - a capture followed by a manifest
  // reload shows new pixels.
  const v = `?v=${Date.parse(manifest.generatedAt) || 0}`;
  for (const captures of Object.values(manifest.design.captures)) {
    for (const shot of captures.screenshots) shot.url += v;
    for (const clip of captures.clips ?? []) clip.url += v;
  }
  return manifest;
}

/** The design choices saved on disk next to the config; see src/studio-server.ts. */
export type SavedDesign = {
  background?: string;
  frame?: string;
  fontFamily?: string;
  /** Copy edited in the lightbox, per screenshot scene id, then locale. */
  copy?: Record<string, SceneCopy>;
  /** Screenshot scene ids in the order the tiles were dragged into. */
  order?: string[];
  /** A built-in template key, or "" for none. */
  template?: string;
  /** Default layout key for scenes the template does not cover. */
  layout?: string;
  screenOnly?: boolean;
  /** Layout overrides per screenshot scene id. */
  sceneLayouts?: Record<string, string>;
};

/** Mirrors BlockStyle in src/config.ts: one copy block's styling overrides. */
export type BlockStyle = {
  color?: string;
  weight?: number;
  italic?: boolean;
  scale?: number;
};

/** Mirrors SceneTextStyle in src/config.ts. */
export type SceneTextStyle = {
  headline?: BlockStyle;
  subhead?: BlockStyle;
};

export type SceneCopy = {
  headline?: Record<string, string>;
  subhead?: Record<string, string>;
  /** Per-block styling edited in the lightbox's text panel. */
  style?: SceneTextStyle;
};

export async function loadDesign(): Promise<SavedDesign> {
  try {
    const res = await fetch("/api/design", { cache: "no-store" });
    if (!res.ok) return {};
    const parsed = await res.json();
    return parsed && typeof parsed === "object" ? (parsed as SavedDesign) : {};
  } catch {
    return {}; // a static build has no API; the config's values stand
  }
}

export async function saveDesign(design: SavedDesign): Promise<void> {
  const res = await fetch("/api/design", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(design),
  });
  if (!res.ok) throw new Error(`Saving goldie.design.json failed: ${await res.text()}`);
}

/**
 * Uploads an image as the scene's raw capture for a device; the server
 * normalizes it, regenerates store.json and streams CLI output back. The
 * caller re-fetches the manifest afterwards, so the tile shows the upload.
 */
export async function uploadCapture(device: string, sceneId: string, file: File): Promise<void> {
  const res = await fetch(
    `/api/upload?device=${encodeURIComponent(device)}&scene=${encodeURIComponent(sceneId)}`,
    {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    },
  );
  if (!res.ok) throw new Error((await res.text()) || `Upload failed (${res.status})`);
  const text = await res.text();
  if (!text.trimEnd().endsWith("[done]")) throw new Error(text.trim());
}

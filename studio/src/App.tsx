import { useEffect, useRef, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { Strip } from "./components/Strip";
import { useHistory } from "./lib/useHistory";
import {
  type BlockStyle,
  type BundledFont,
  type Design,
  loadDesign,
  loadManifest,
  type SavedDesign,
  type SceneCopy,
  STATIC_MODE,
  type StoreManifest,
  saveDesign,
  uploadCapture,
} from "./manifest";

/** Sentinel for the config's own layout sequence, which the studio can show but not edit. */
export const CUSTOM_TEMPLATE = "__custom__";

/** How long the design must sit still before it is written to disk. */
const SAVE_DEBOUNCE_MS = 500;

export function App() {
  const [loaded, setLoaded] = useState<{ manifest: StoreManifest; design: SavedDesign } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([loadManifest(), loadDesign()])
      .then(([manifest, design]) => setLoaded({ manifest, design }))
      .catch((e: Error) => setError(e.message));
  }, []);

  /** Re-fetches store.json after an upload, so the strip shows the new capture. */
  const refresh = () =>
    loadManifest().then((manifest) => setLoaded((prev) => (prev ? { ...prev, manifest } : prev)));

  if (error) return <Empty message={error} />;
  if (!loaded) return <Empty message="Loading…" />;
  return <Loaded manifest={loaded.manifest} saved={loaded.design} onRefresh={refresh} />;
}

/**
 * All design state lives here as plain React state: the strip composites the
 * scenes in the browser, so a background or frame change repaints instantly.
 * The CLI only runs when the sidebar's Export button asks for the final files.
 *
 * Two things survive a reload. The design choices (background, frame, font,
 * layout and screen-only mode, per-scene layout overrides, copy edited in the
 * lightbox, the order tiles were dragged into)
 * are written to goldie.design.json next to the config, debounced, so the
 * CLI picks them up too. The view choices (device, locale, dark) only matter
 * here and live in localStorage under the app's name. Either falls back to
 * the config when a stored value no longer applies (a device or frame
 * variant removed from the config, for instance).
 */
function Loaded({
  manifest,
  saved,
  onRefresh,
}: {
  manifest: StoreManifest;
  saved: SavedDesign;
  onRefresh: () => Promise<void>;
}) {
  const design = manifest.design;
  const view = loadView(manifest.app.name);
  const [device, setDevice] = useState(
    manifest.devices.some((d) => d.key === view.device)
      ? (view.device as string)
      : (manifest.devices[0]?.key ?? ""),
  );
  const [locale, setLocale] = useState(
    view.locale && manifest.locales.includes(view.locale)
      ? view.locale
      : (manifest.locales[0] ?? ""),
  );
  const [dark, setDark] = useState(
    new URLSearchParams(window.location.search).get("dark") === "1" || view.dark === true,
  );
  const knownLayout = (key: string | undefined) =>
    key && design.layouts.some((l) => l.key === key) ? key : undefined;
  const { state, set } = useHistory<DesignState>(() => ({
    background: saved.background ?? design.theme.background,
    frame:
      saved.frame && design.frameVariants.includes(saved.frame)
        ? saved.frame
        : (design.frameVariant ?? ""),
    fontFamily: saved.fontFamily ?? design.theme.fontFamily,
    copy: saved.copy ?? {},
    layout: knownLayout(saved.layout) ?? design.layout,
    template: initialTemplate(design, saved),
    screenOnly: saved.screenOnly ?? design.screenOnly,
    sceneLayouts: initialSceneLayouts(design, saved, knownLayout),
    order: initialOrder(design, saved),
  }));
  const { background, frame, fontFamily, copy, layout, template, screenOnly, sceneLayouts, order } =
    state;
  // Each setter names its field so a burst of edits to one control (a drag
  // on the gradient picker) collapses into a single undo step.
  const field =
    <K extends keyof DesignState>(key: K) =>
    (value: DesignState[K]) =>
      set(key, (prev) => ({ ...prev, [key]: value }));
  const setBackground = field("background");
  const setFrame = field("frame");
  const setFontFamily = field("fontFamily");
  const setLayout = field("layout");
  // Picking a template replaces the strip's layout sequence, so any per-scene
  // overrides made against the previous one are dropped with it.
  const setTemplate = (value: string) =>
    set("template", (prev) => ({ ...prev, template: value, sceneLayouts: {} }));
  const setScreenOnly = field("screenOnly");
  const setOrder = field("order");
  // Per-scene layout overrides; a scene absent there follows the default above.
  const setSceneLayout = (sceneId: string, key: string | undefined) =>
    set("sceneLayouts", (prev) => {
      const next = { ...prev.sceneLayouts };
      if (key) next[sceneId] = key;
      else delete next[sceneId];
      return { ...prev, sceneLayouts: next };
    });
  const setSceneCopy = (sceneId: string, fieldName: "headline" | "subhead", text: string) =>
    set(`copy:${sceneId}:${fieldName}`, (prev) => ({
      ...prev,
      copy: {
        ...prev.copy,
        [sceneId]: {
          ...prev.copy[sceneId],
          [fieldName]: { ...prev.copy[sceneId]?.[fieldName], [locale]: text },
        },
      },
    }));
  // Per-block copy styling (color, weight, italic, size) from the lightbox's
  // text panel; patches merge into the scene's saved style.
  const setSceneStyle = (sceneId: string, block: "headline" | "subhead", patch: BlockStyle) =>
    set(`style:${sceneId}:${block}`, (prev) => ({
      ...prev,
      copy: {
        ...prev.copy,
        [sceneId]: {
          ...prev.copy[sceneId],
          style: {
            ...prev.copy[sceneId]?.style,
            [block]: { ...prev.copy[sceneId]?.style?.[block], ...patch },
          },
        },
      },
    }));

  // Uploading a screenshot writes it in where `goldie capture` would, then
  // re-reads the manifest so the strip composites the new capture. Errors
  // surface in the same toast design saves use.
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadScene = async (sceneId: string, file: File) => {
    setUploading(true);
    try {
      await uploadCapture(device, sceneId, file);
      await onRefresh();
      setUploadError(null);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    storeView(manifest.app.name, { device, locale, dark });
  }, [manifest.app.name, device, locale, dark]);

  // Write the design to disk once it has sat still for a moment; a drag on
  // the gradient picker fires many changes a second. Skips the initial mount
  // so opening the studio never creates the file by itself. An empty frame
  // means the config's custom bezel art, which has nothing to save. A static
  // deployment has nothing to save to; edits stay in session.
  const [saveError, setSaveError] = useState<string | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (STATIC_MODE) return;
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const timer = setTimeout(() => {
      saveDesign({
        background,
        frame: frame || undefined,
        fontFamily,
        copy: Object.keys(copy).length > 0 ? copy : undefined,
        order: order.length > 0 ? order : undefined,
        template: template === CUSTOM_TEMPLATE ? undefined : template,
        layout,
        screenOnly,
        sceneLayouts: Object.keys(sceneLayouts).length > 0 ? sceneLayouts : undefined,
      }).then(
        () => setSaveError(null),
        (e: Error) => setSaveError(e.message),
      );
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [background, frame, fontFamily, copy, order, template, layout, screenOnly, sceneLayouts]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  // The bundled typefaces' @font-face rules, declared once in <head>.
  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = fontFaces(design.fonts);
    document.head.append(style);
    return () => style.remove();
  }, [design.fonts]);

  const spec = manifest.devices.find((d) => d.key === device);
  const captures = design.captures[device];
  const frameUrl = frame
    ? `frames/${frame}.png`
    : (design.customFrameUrl ?? `frames/${design.frameVariants[0]}.png`);

  return (
    <div className="flex h-full bg-stage p-3 text-foreground">
      <Sidebar
        manifest={manifest}
        device={device}
        locale={locale}
        dark={dark}
        onDevice={setDevice}
        onLocale={setLocale}
        onDark={setDark}
        background={background}
        frame={frame}
        fontFamily={fontFamily}
        template={template}
        layout={layout}
        screenOnly={screenOnly}
        onBackground={setBackground}
        onFrame={setFrame}
        onFontFamily={setFontFamily}
        onTemplate={setTemplate}
        onLayout={setLayout}
        onScreenOnly={setScreenOnly}
        staticMode={STATIC_MODE}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="relative grid flex-1 place-items-center overflow-auto p-10">
          {spec && captures ? (
            <div className="w-full max-w-[1400px]">
              <Strip
                design={design}
                captures={captures}
                spec={spec}
                locale={locale}
                background={background}
                frameUrl={frameUrl}
                fontFamily={fontFamily}
                copy={copy}
                onCopy={setSceneCopy}
                order={order}
                onReorder={setOrder}
                template={
                  template === CUSTOM_TEMPLATE && Array.isArray(design.template)
                    ? design.template
                    : template
                }
                layout={layout}
                screenOnly={screenOnly}
                sceneLayouts={sceneLayouts}
                onSceneLayout={setSceneLayout}
                onUpload={uploadScene}
                onStyle={setSceneStyle}
                staticMode={STATIC_MODE}
              />
            </div>
          ) : spec && !STATIC_MODE ? (
            <UploadPanel
              deviceLabel={spec.label}
              scenes={design.scenes.map((s) => ({
                id: s.id,
                label: s.headline[locale] || s.id,
              }))}
              busy={uploading}
              onUpload={uploadScene}
            />
          ) : (
            <Empty message={`Unknown device ${device}.`} />
          )}
        </main>
      </div>

      {saveError ? <Toast message={`Could not save design: ${saveError}`} /> : null}
      {uploadError ? <Toast message={`Upload failed: ${uploadError}`} /> : null}
    </div>
  );
}

/** Everything the undo stack tracks: the design choices saved to goldie.design.json. */
type DesignState = {
  background: string;
  frame: string;
  fontFamily: string;
  copy: Record<string, SceneCopy>;
  layout: string;
  /** A built-in template key, "" for none, or CUSTOM_TEMPLATE for the config's own sequence. */
  template: string;
  screenOnly: boolean;
  /** Per-scene layout overrides; a scene absent here follows `layout`. */
  sceneLayouts: Record<string, string>;
  /** Screenshot scene ids as arranged by dragging tiles; empty means the config's order. */
  order: string[];
};

function initialTemplate(design: Design, saved: SavedDesign): string {
  if (saved.template !== undefined && design.templates.some((t) => t.key === saved.template))
    return saved.template;
  if (saved.template === "") return "";
  if (Array.isArray(design.template)) return CUSTOM_TEMPLATE;
  return design.template ?? "";
}

function initialSceneLayouts(
  design: Design,
  saved: SavedDesign,
  knownLayout: (key: string | undefined) => string | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const scene of design.scenes) {
    const key = knownLayout(saved.sceneLayouts?.[scene.id]);
    if (key) out[scene.id] = key;
  }
  return out;
}

/** Ids no longer in the config are dropped, new ones follow the saved order. */
function initialOrder(design: Design, saved: SavedDesign): string[] {
  const ids = design.scenes.map((s) => s.id);
  if (!saved.order) return [];
  const kept = saved.order.filter((id) => ids.includes(id));
  return [...kept, ...ids.filter((id) => !kept.includes(id))];
}

/** Bottom-center notice; the save retries on the next change, so it needs no dismiss. */
function Toast({ message }: { message: string }) {
  return (
    <output className="animate-in fade-in slide-in-from-bottom-2 fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-lg border border-destructive/30 bg-popover px-3.5 py-2 text-xs text-destructive shadow-lg duration-200">
      {message}
    </output>
  );
}

type SavedView = { device?: string; locale?: string; dark?: boolean };

const storageKey = (appName: string) => `goldie-studio:${appName}`;

function loadView(appName: string): SavedView {
  try {
    const raw = localStorage.getItem(storageKey(appName));
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as SavedView) : {};
  } catch {
    return {};
  }
}

function storeView(appName: string, saved: SavedView): void {
  try {
    localStorage.setItem(storageKey(appName), JSON.stringify(saved));
  } catch {
    // Storage may be unavailable (private mode); the session still works.
  }
}

/** @font-face rules for the bundled typefaces the manifest lists. */
function fontFaces(fonts: BundledFont[]): string {
  return fonts
    .flatMap((font) =>
      font.faces.map(
        (face) =>
          `@font-face{font-family:"${font.family}";font-weight:${face.weight};font-style:normal;src:url("${face.url}") format("truetype")}`,
      ),
    )
    .join("\n");
}

function Empty({ message }: { message: string }) {
  return (
    <div className="grid h-full place-items-center px-10 text-center">
      <p className="max-w-md whitespace-pre-line text-[14px] leading-relaxed text-muted-foreground">
        {message}
      </p>
    </div>
  );
}

/**
 * The no-captures state: instead of a dead-end hint, screenshots are added
 * right here. Several files fill the scenes in store order; scenes left
 * over keep an upload button on their tile in the strip.
 */
function UploadPanel({
  deviceLabel,
  scenes,
  busy,
  onUpload,
}: {
  deviceLabel: string;
  scenes: Array<{ id: string; label: string }>;
  busy: boolean;
  onUpload: (sceneId: string, file: File) => Promise<void>;
}) {
  const [progress, setProgress] = useState<string | null>(null);
  const onChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = [...files].slice(0, scenes.length);
    for (const [i, file] of list.entries()) {
      setProgress(`Uploading ${file.name} (${i + 1}/${list.length})…`);
      await onUpload(scenes[i]!.id, file);
    }
    setProgress(null);
  };
  return (
    <div className="grid max-w-md place-items-center gap-4 text-center">
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        No raw captures for {deviceLabel} yet. Add screenshots right here — each one lands inside
        the device frame — or run <code>goldie capture</code> against a real app.
      </p>
      <label className="cursor-pointer rounded-lg bg-primary px-4 py-2 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
        {progress ?? (busy ? "Uploading…" : "Add screenshots")}
        <input
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const files = e.target.files;
            e.target.value = "";
            void onChange(files);
          }}
        />
      </label>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Files fill the scenes in order: {scenes.map((s) => `${s.id} (${s.label})`).join(", ")}
      </p>
    </div>
  );
}

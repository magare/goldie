import { RotateCcw, Type } from "lucide-react";
import type { BlockStyle, SceneTextStyle } from "../manifest";
import { Button } from "./ui/button";
import { Slider } from "./ui/slider";

/**
 * The lightbox's right-hand text panel: the scene's headline and subhead as
 * textareas, plus per-block styling — color, weight, italic, size — the
 * canvas renderer draws on export (src/render.ts drawCopy). Edits report
 * through onCopy/onStyle and the strip recomposites live; text applies to
 * the active locale, styling to every locale. "Default" clears a control
 * back to the theme's or layout's value.
 */

const SWATCHES = [
  "#0E1B2A",
  "#5A6A7D",
  "#FFFFFF",
  "#E0662F",
  "#F59E0B",
  "#059669",
  "#0EA5E9",
  "#2563EB",
  "#8B5CF6",
  "#EC4899",
];

const WEIGHTS: Array<[string, string]> = [
  ["", "Default"],
  ["400", "Regular"],
  ["500", "Medium"],
  ["600", "Semibold"],
  ["700", "Bold"],
];

export function TextPanel({
  sceneId,
  headline,
  subhead,
  defaults,
  style,
  onCopy,
  onStyle,
}: {
  sceneId: string;
  headline: string;
  subhead: string;
  /** The values "Default" falls back to: the theme's colors, layout's weights. */
  defaults: { headlineColor: string; subheadColor: string };
  style: SceneTextStyle | undefined;
  onCopy: (field: "headline" | "subhead", text: string) => void;
  onStyle: (block: "headline" | "subhead", patch: BlockStyle) => void;
}) {
  return (
    <div className="dark flex w-80 shrink-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-popover text-foreground shadow-2xl max-h-[calc(100vh-9rem)]">
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
        <Type aria-hidden className="h-4 w-4 text-muted-foreground" />
        <h2 className="flex-1 truncate text-[13px] font-semibold">Text</h2>
        <span className="truncate text-[11px] text-muted-foreground">{sceneId}</span>
      </div>
      <div className="flex flex-col gap-5 overflow-y-auto p-4">
        <Block
          label="Headline"
          text={headline}
          fallbackColor={defaults.headlineColor}
          blockStyle={style?.headline}
          onText={(text) => onCopy("headline", text)}
          onStyle={(patch) => onStyle("headline", patch)}
        />
        <Block
          label="Subhead"
          text={subhead}
          fallbackColor={defaults.subheadColor}
          blockStyle={style?.subhead}
          onText={(text) => onCopy("subhead", text)}
          onStyle={(patch) => onStyle("subhead", patch)}
        />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Text applies to the current locale; styling applies to every locale and to the exported
          screenshots. Line breaks are kept.
        </p>
      </div>
    </div>
  );
}

/** One copy block: its text, then color, weight, italic and size controls. */
function Block({
  label,
  text,
  fallbackColor,
  blockStyle,
  onText,
  onStyle,
}: {
  label: string;
  text: string;
  fallbackColor: string;
  blockStyle: BlockStyle | undefined;
  onText: (text: string) => void;
  onStyle: (patch: BlockStyle) => void;
}) {
  const color = blockStyle?.color;
  const weight = blockStyle?.weight ? String(blockStyle.weight) : "";
  const scale = blockStyle?.scale ?? 1;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </h3>
      <textarea
        aria-label={label}
        value={text}
        rows={2}
        onChange={(e) => onText(e.target.value)}
        className="w-full resize-y rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[13px] leading-snug focus:border-white/40 focus:outline-none"
      />

      <div className="flex items-center gap-1.5">
        <Swatch
          value={undefined}
          active={color === undefined}
          fallback={fallbackColor}
          onClick={() => onStyle({ color: undefined })}
          title="Default color"
        />
        {SWATCHES.map((hex) => (
          <Swatch
            key={hex}
            value={hex}
            active={color?.toLowerCase() === hex.toLowerCase()}
            onClick={() => onStyle({ color: hex })}
          />
        ))}
        <label
          title="Custom color"
          className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full border border-white/25"
          style={
            color
              ? { background: color }
              : {
                  background:
                    "conic-gradient(#f87171, #fbbf24, #34d399, #60a5fa, #c084fc, #f87171)",
                }
          }
        >
          <input
            type="color"
            aria-label={`${label} custom color`}
            value={color ?? fallbackColor}
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(e) => onStyle({ color: e.target.value })}
          />
        </label>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-white/15">
          {WEIGHTS.map(([value, name]) => (
            <button
              key={value}
              type="button"
              className={`px-2 py-1 text-[11px] ${
                weight === value
                  ? "bg-white/20 font-medium text-foreground"
                  : "text-muted-foreground hover:bg-white/10"
              }`}
              onClick={() => onStyle({ weight: value ? Number(value) : undefined })}
            >
              {name}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`${label} italic`}
          aria-pressed={blockStyle?.italic === true}
          className={`h-7 w-7 rounded-lg font-serif text-[13px] italic ${
            blockStyle?.italic ? "bg-white/20" : ""
          }`}
          onClick={() => onStyle({ italic: blockStyle?.italic ? undefined : true })}
        >
          I
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Reset ${label} styling`}
          title="Reset styling to the defaults"
          className="ml-auto h-7 w-7 rounded-lg"
          disabled={!blockStyle}
          onClick={() =>
            onStyle({ color: undefined, weight: undefined, italic: undefined, scale: undefined })
          }
        >
          <RotateCcw />
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <span className="w-8 text-[11px] text-muted-foreground">Size</span>
        <Slider
          aria-label={`${label} size`}
          min={0.7}
          max={1.4}
          step={0.05}
          value={[scale]}
          onValueChange={([v]) => onStyle({ scale: v === 1 ? undefined : v })}
          className="flex-1"
        />
        <span className="w-10 text-right text-[11px] tabular-nums text-muted-foreground">
          {Math.round(scale * 100)}%
        </span>
      </div>
    </section>
  );
}

/** A round color chip; `value: undefined` is the Default swatch showing the fallback. */
function Swatch({
  value,
  fallback,
  active,
  onClick,
  title,
}: {
  value: string | undefined;
  fallback?: string;
  active: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title ?? value}
      aria-label={title ?? `Color ${value}`}
      aria-pressed={active}
      className={`h-6 w-6 rounded-full border ${
        active ? "border-foreground ring-2 ring-white/60" : "border-white/25"
      }`}
      style={{ background: value ?? fallback }}
      onClick={onClick}
    />
  );
}

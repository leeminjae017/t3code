import type { ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, EllipsisIcon } from "lucide-react";
import { type CSSProperties, useState } from "react";

import { cn } from "~/lib/utils";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { AntigravityIcon, ClaudeAI, OpenAI } from "../Icons";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import {
  MODEL_PRESETS,
  MODEL_PRESET_GROUPS,
  MODEL_PRESET_LEVEL_LABEL,
  type ModelPreset,
  type ModelPresetBrand,
  type ModelPresetOption,
  findActiveModelPreset,
  modelPresetGroupIndex,
} from "./modelPresets";
import type { ModelEsque } from "./providerIconUtils";

const BRAND_ICON = { openai: OpenAI, antigravity: AntigravityIcon, claude: ClaudeAI } as const;
/** Rail color per brand; the active label mixes it toward the text color. */
const BRAND_COLOR: Record<ModelPresetBrand, string> = {
  openai: "[--preset-color:#000] dark:[--preset-color:#fff]",
  antigravity: "[--preset-color:#0075ef] dark:[--preset-color:#8abcff]",
  claude: "[--preset-color:#f56326] dark:[--preset-color:#ffa47c]",
};
const LAST = MODEL_PRESETS.length - 1;
const RAIL_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

function PresetLabel({ preset, iconClassName }: { preset: ModelPreset; iconClassName: string }) {
  const m = useMessages();
  const BrandIcon = BRAND_ICON[preset.brand];
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <BrandIcon aria-hidden data-composer-control-icon className={iconClassName} />
      <span className="truncate">
        {preset.title}{" "}
        <span className="font-normal opacity-60">
          {m(MODEL_PRESET_LEVEL_LABEL[preset.option.value]!)}
        </span>
      </span>
    </span>
  );
}

export interface ModelPresetPickerProps {
  readonly selectedModelSelection: ModelSelection;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly lockedProvider: string | null;
  readonly lockedContinuationGroupKey?: string | null | undefined;
  readonly disabled?: boolean | undefined;
  readonly size?: ComposerControlSize | undefined;
  readonly popupAlign?: "start" | "end" | undefined;
  readonly getModelDisabledReason?:
    | ((instanceId: ProviderInstanceId, model: string) => string | null)
    | undefined;
  readonly onPresetSelect: (
    instanceId: ProviderInstanceId,
    model: string,
    preset: ModelPresetOption,
  ) => void;
  /** Opens the full model picker. */
  readonly onOpenFullPicker: () => void;
}

/**
 * A rail of fixed model + effort presets that stands in for the composer's model picker.
 * The full picker stays one click away (the ellipsis, or Shift+click on the trigger).
 */
export function ModelPresetPicker(props: ModelPresetPickerProps) {
  const gt = useGT();
  const m = useMessages();
  const composerFloatingLayerProps = useComposerMenuProps();
  const [open, setOpen] = useState(false);
  const current = props.selectedModelSelection;
  const active = findActiveModelPreset(current);
  const start =
    active >= 0
      ? active
      : Math.max(
          0,
          MODEL_PRESETS.findIndex((row) => row.model === current.model),
        );
  const [shown, setShown] = useState(start);

  // The instance each preset would use: the current one when it serves the preset, else the first that does.
  const entries = MODEL_PRESETS.map(
    (row) =>
      props.instanceEntries
        .filter(
          (entry) =>
            entry.driverKind === row.driverKind &&
            (!props.lockedProvider ||
              (props.lockedProvider === row.driverKind &&
                (!props.lockedContinuationGroupKey ||
                  entry.continuationGroupKey === props.lockedContinuationGroupKey))) &&
            props.modelOptionsByInstance
              .get(entry.instanceId)
              ?.some((model) => model.slug === row.model && !model.isUnavailable) === true &&
            !props.getModelDisabledReason?.(entry.instanceId, row.model),
        )
        .toSorted(
          (a, b) =>
            Number(b.instanceId === current.instanceId) -
            Number(a.instanceId === current.instanceId),
        )[0],
  );

  const currentModelName =
    props.modelOptionsByInstance
      .get(current.instanceId)
      ?.find((model) => model.slug === current.model)?.name ?? current.model;

  const choose = (index: number) => {
    const entry = entries[index];
    const row = MODEL_PRESETS[index];
    if (!entry || !row || props.disabled) {
      setShown(start);
      return;
    }
    setOpen(false);
    props.onPresetSelect(entry.instanceId, row.model, row.option);
  };
  const openFullPicker = () => {
    setOpen(false);
    props.onOpenFullPicker();
  };

  const row = MODEL_PRESETS[shown] ?? MODEL_PRESETS[0]!;
  const fill =
    shown === 0
      ? "0px"
      : shown === LAST
        ? "calc(100% - 2 * var(--edge))"
        : `calc(${((shown + 0.5) * 100) / MODEL_PRESETS.length}% - var(--edge))`;
  const activePreset = active >= 0 ? MODEL_PRESETS[active] : undefined;
  const shownGroup = modelPresetGroupIndex(shown);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen, details) => {
        if (nextOpen && (details.event as MouseEvent | undefined)?.shiftKey) {
          openFullPicker();
          return;
        }
        if (nextOpen) setShown(start);
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl
            size={props.size ?? "sm"}
            disabled={props.disabled}
            data-chat-provider-model-picker="true"
            className="min-w-0 shrink gap-1 text-sm sm:text-sm hover:bg-black/6 data-popup-open:bg-black/6 dark:hover:bg-white/6 dark:data-popup-open:bg-white/6"
          />
        }
      >
        {activePreset ? (
          <PresetLabel preset={activePreset} iconClassName="size-4" />
        ) : (
          <span className="truncate">{currentModelName}</span>
        )}
        <ChevronDownIcon
          aria-hidden
          data-composer-control-chevron
          className={cn(
            "size-3.5 opacity-60 transition-transform duration-150",
            open && "rotate-180",
          )}
        />
      </PopoverTrigger>
      <PopoverPopup
        {...composerFloatingLayerProps}
        align={props.popupAlign ?? "end"}
        padding="none"
        touchBackdrop
        initialFocus={false}
      >
        <div
          role="group"
          aria-label={gt`Model presets`}
          className={cn(
            "relative w-[min(470px,calc(100vw-16px))] px-3.5 pt-3.5 pb-3 text-sm text-foreground max-sm:px-2",
            "[--preset-active:color-mix(in_srgb,var(--preset-color)_76%,var(--foreground))]",
            BRAND_COLOR[row.brand],
          )}
        >
          <button
            type="button"
            aria-label={gt`All models`}
            className="absolute top-2.5 right-2.5 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={openFullPicker}
          >
            <EllipsisIcon aria-hidden className="size-4" />
          </button>
          <div className="mb-3.5 flex items-center justify-center gap-1.5 text-lg font-semibold tracking-tight">
            <PresetLabel preset={row} iconClassName="size-[1.1em]" />
            {entries[shown] ? null : (
              <span className="font-normal text-muted-foreground">
                <T context="a model preset that cannot be selected">Unavailable</T>
              </span>
            )}
          </div>
          <div className="grid grid-cols-7 text-center text-3xs">
            {MODEL_PRESET_GROUPS.map((group, index) => (
              <span
                key={group.id}
                className={cn(
                  index > 0 && "border-l border-border",
                  shownGroup === index ? "text-(--preset-active)" : "opacity-55",
                )}
                style={{ gridColumn: `span ${group.span}` } satisfies CSSProperties}
              >
                {group.label}
              </span>
            ))}
          </div>
          <div className="relative my-2.5 h-6.75 touch-none rounded-full [--edge:max(0px,calc(100%/14-22px))] has-focus-visible:ring-2 has-focus-visible:ring-inset has-focus-visible:ring-(--preset-color)">
            <div className="absolute inset-y-0 inset-x-(--edge) rounded-full bg-black/6 dark:bg-white/10" />
            <div
              className="relative left-(--edge) h-full rounded-full bg-(--preset-color)"
              style={{ width: fill }}
            />
            <div className="absolute inset-0 grid grid-cols-7 place-items-center">
              {MODEL_PRESETS.map((preset, index) => (
                <span
                  key={`${preset.model}:${preset.option.value}`}
                  className={cn(
                    index === shown
                      ? "-my-0.75 h-8.25 w-[min(100%,44px)] rounded-full bg-white shadow-md ring-1 ring-black/5 max-sm:h-7.75"
                      : "size-1.25 rounded-full",
                    index < shown && "bg-white/80 dark:bg-black/40",
                    index > shown && "bg-black/20 dark:bg-white/25",
                  )}
                />
              ))}
            </div>
            <input
              type="range"
              aria-label={gt`Model preset`}
              aria-valuetext={`${row.title} ${m(MODEL_PRESET_LEVEL_LABEL[row.option.value]!)}`}
              min={0}
              max={LAST}
              value={shown}
              autoFocus
              className="absolute inset-0 m-0 size-full cursor-grab appearance-none opacity-0 active:cursor-grabbing [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-[14.2857%] [&::-webkit-slider-thumb]:appearance-none"
              onChange={(event) => setShown(Number(event.currentTarget.value))}
              onPointerUp={(event) => choose(Number(event.currentTarget.value))}
              onKeyUp={(event) => {
                if (RAIL_KEYS.has(event.key)) choose(Number(event.currentTarget.value));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") choose(Number(event.currentTarget.value));
              }}
            />
          </div>
          <div className="grid grid-cols-7 text-center text-2xs leading-4 text-muted-foreground/65 max-sm:text-3xs">
            {MODEL_PRESETS.map((preset, index) => (
              <button
                key={`${preset.model}:${preset.option.value}`}
                type="button"
                disabled={!entries[index]}
                className={cn(
                  "whitespace-nowrap enabled:hover:font-semibold enabled:hover:text-(--preset-active) disabled:cursor-not-allowed disabled:opacity-35",
                  index === shown && "font-semibold text-(--preset-active)",
                )}
                onClick={() => choose(index)}
              >
                {preset.short}
                <br />
                {m(MODEL_PRESET_LEVEL_LABEL[preset.option.value]!)}
              </button>
            ))}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

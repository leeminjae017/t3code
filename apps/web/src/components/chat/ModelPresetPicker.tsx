import type { ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import { type CSSProperties, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { AntigravityIcon, ClaudeAI, OpenAI } from "../Icons";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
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
import "./ModelPresetPicker.css";

const BRAND_ICON = { openai: OpenAI, antigravity: AntigravityIcon, claude: ClaudeAI } as const;
const BRAND_COLOR: Record<ModelPresetBrand, string> = {
  openai: "var(--mp-neutral)",
  antigravity: "var(--mp-blue)",
  claude: "var(--mp-orange)",
};
const LAST = MODEL_PRESETS.length - 1;

function PresetLabel({ preset }: { preset: ModelPreset }) {
  const BrandIcon = BRAND_ICON[preset.brand];
  return (
    <>
      <BrandIcon className="mp-logo" aria-hidden />
      {preset.title} <em>{MODEL_PRESET_LEVEL_LABEL[preset.option.value]}</em>
    </>
  );
}

export interface ModelPresetPickerProps {
  readonly selectedModelSelection: ModelSelection;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly lockedProvider: string | null;
  readonly lockedContinuationGroupKey?: string | null | undefined;
  readonly disabled?: boolean | undefined;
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
 * The full picker stays one click away (••• or Shift+click).
 */
export function ModelPresetPicker(props: ModelPresetPickerProps) {
  const composerFloatingLayerProps = useComposerMenuProps();
  const [open, setOpen] = useState(false);
  const current = props.selectedModelSelection;
  const active = findActiveModelPreset(current);
  const start = active >= 0 ? active : Math.max(0, MODEL_PRESETS.findIndex((row) => row.model === current.model));
  const [shown, setShown] = useState(start);

  // The instance each preset would use: the current one when it serves the preset, else the first that does.
  const entries = useMemo(
    () =>
      MODEL_PRESETS.map((row) =>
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
              Number(b.instanceId === current.instanceId) - Number(a.instanceId === current.instanceId),
          )[0],
      ),
    [
      props.instanceEntries,
      props.lockedProvider,
      props.lockedContinuationGroupKey,
      props.modelOptionsByInstance,
      props.getModelDisabledReason,
      current.instanceId,
    ],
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
        ? "calc(100% - 2 * var(--mp-edge))"
        : `calc(${((shown + 0.5) * 100) / MODEL_PRESETS.length}% - var(--mp-edge))`;
  const activePreset = active >= 0 ? MODEL_PRESETS[active] : undefined;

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
        disabled={props.disabled}
        className={cn("mp-trigger", open && "mp-open")}
        title="모델 프리셋 · Shift+클릭으로 전체 모델 목록"
      >
        {activePreset ? <PresetLabel preset={activePreset} /> : currentModelName}
        <svg className="mp-chevron" viewBox="0 0 24 24" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </PopoverTrigger>
      <PopoverPopup
        {...composerFloatingLayerProps}
        align={props.popupAlign ?? "end"}
        padding="none"
        touchBackdrop
        initialFocus={false}
      >
        <div
          className="model-preset"
          role="group"
          aria-label="모델 프리셋"
          style={{ "--mp-c": BRAND_COLOR[row.brand] } as CSSProperties}
        >
          <button
            type="button"
            className="mp-more"
            title="전체 모델 목록"
            aria-label="전체 모델 목록"
            onClick={openFullPicker}
          >
            •••
          </button>
          <header>
            <PresetLabel preset={row} />
            {entries[shown] ? null : " · 사용 불가"}
          </header>
          <nav>
            {MODEL_PRESET_GROUPS.map((group, index) => (
              <span
                key={index}
                className={cn(modelPresetGroupIndex(shown) === index && "mp-active")}
                style={{ gridColumn: `span ${group.span}` }}
              >
                {group.label}
              </span>
            ))}
          </nav>
          <div className="mp-rail">
            <div className="mp-fill" style={{ width: fill }} />
            <div className="mp-dots">
              {MODEL_PRESETS.map((_, index) => (
                <i
                  key={index}
                  className={cn(index < shown && "mp-past", index === shown && "mp-on")}
                />
              ))}
            </div>
            <input
              type="range"
              aria-label="모델 프리셋"
              aria-valuetext={`${row.title} ${MODEL_PRESET_LEVEL_LABEL[row.option.value]}`}
              min={0}
              max={LAST}
              value={shown}
              autoFocus
              onChange={(event) => setShown(Number(event.currentTarget.value))}
              onPointerUp={(event) => choose(Number(event.currentTarget.value))}
              onKeyUp={(event) => {
                if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key))
                  choose(Number(event.currentTarget.value));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") choose(Number(event.currentTarget.value));
              }}
            />
          </div>
          <footer>
            {MODEL_PRESETS.map((preset, index) => (
              <button
                key={index}
                type="button"
                disabled={!entries[index]}
                className={cn(index === shown && "mp-active")}
                onClick={() => choose(index)}
              >
                {preset.short}
                <br />
                {MODEL_PRESET_LEVEL_LABEL[preset.option.value]}
              </button>
            ))}
          </footer>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

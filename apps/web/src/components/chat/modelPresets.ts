import { type Msg, msg } from "gt-react";
import type {
  ModelSelection,
  ProviderInstanceId,
  ProviderOptionSelection,
} from "@t3tools/contracts";

/** The one option a preset sets, such as `effort: high`. */
export interface ModelPresetOption {
  readonly id: string;
  readonly value: string;
}

export type ModelPresetBrand = "openai" | "antigravity" | "claude";

export interface ModelPreset {
  readonly driverKind: string;
  readonly model: string;
  readonly option: ModelPresetOption;
  /** Shown in the trigger and popup title, after the brand logo. */
  readonly title: string;
  /** Shown above the level under the rail. */
  readonly short: string;
  readonly brand: ModelPresetBrand;
}

/** Rail groups, left to right. `span` counts presets. */
export const MODEL_PRESET_GROUPS = [
  { id: "luna", label: "Codex", span: 1 },
  { id: "gemini", label: "Antigravity", span: 2 },
  { id: "opus", label: "Claude Code", span: 2 },
  { id: "astra", label: "Codex", span: 2 },
] as const;

const preset = (
  driverKind: string,
  model: string,
  id: string,
  value: string,
  title: string,
  short: string,
  brand: ModelPresetBrand,
): ModelPreset => ({ driverKind, model, option: { id, value }, title, short, brand });

export const MODEL_PRESETS: ReadonlyArray<ModelPreset> = [
  preset("codex", "gpt-6-luna", "reasoningEffort", "low", "6 Luna", "Luna", "openai"),
  preset(
    "antigravity",
    "gemini-4-hydrogen",
    "thought_level",
    "medium",
    "4 Hydrogen",
    "Hydrogen",
    "antigravity",
  ),
  preset(
    "antigravity",
    "gemini-4-neon",
    "thought_level",
    "medium",
    "4 Neon",
    "Neon",
    "antigravity",
  ),
  preset("claudeAgent", "claude-opus-5-5", "effort", "medium", "Opus 5.5", "Opus", "claude"),
  preset("claudeAgent", "claude-opus-5-5", "effort", "high", "Opus 5.5", "Opus", "claude"),
  preset("codex", "gpt-6.3-astra", "reasoningEffort", "low", "6.3 Astra", "Astra", "openai"),
  preset("codex", "gpt-6.3-astra", "reasoningEffort", "medium", "6.3 Astra", "Astra", "openai"),
];

/** Effort levels the presets use, translated where they render. */
export const MODEL_PRESET_LEVEL_LABEL: Record<string, string | Msg> = {
  low: msg({ context: "reasoning effort level" })`Low`,
  medium: msg({ context: "reasoning effort level" })`Medium`,
  high: msg({ context: "reasoning effort level" })`High`,
};

export function modelPresetGroupIndex(index: number): number {
  let end = 0;
  for (const [group, { span }] of MODEL_PRESET_GROUPS.entries()) {
    end += span;
    if (index < end) return group;
  }
  return MODEL_PRESET_GROUPS.length - 1;
}

/** The preset that matches a selection exactly, or -1. */
export function findActiveModelPreset(selection: ModelSelection): number {
  return MODEL_PRESETS.findIndex(
    (row) =>
      row.model === selection.model &&
      selection.options?.find((option) => option.id === row.option.id)?.value === row.option.value,
  );
}

/** Keeps the selection's other options and sets the preset's one. */
export function applyModelPreset(
  instanceId: ProviderInstanceId,
  model: string,
  options: ReadonlyArray<ProviderOptionSelection> | undefined,
  option: ModelPresetOption,
): ModelSelection {
  return {
    instanceId,
    model,
    options: [...(options ?? []).filter((entry) => entry.id !== option.id), option],
  };
}

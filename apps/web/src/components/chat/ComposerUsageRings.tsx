import type {
  ProviderInstanceId,
  ServerProvider,
  ServerProviderUsageWindow,
  UsageLimitSourceSnapshots,
  UsageLimitsReport,
} from "@t3tools/contracts";
import { collectProviderUsageLimits, paceRemainingPercent } from "@t3tools/shared/usageLimits";
import { limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { Link } from "@tanstack/react-router";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { usePrimarySettings } from "../../hooks/useSettings";
import { resolveHour12 } from "../../timestampFormat";
import { providerClients } from "../settings/providerDriverMeta";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerContextLabel } from "../ComposerContextLabel";
import { ComposerControl } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";

type Account = UsageLimitsReport["accounts"][number];
type Tone = "used" | "ahead" | "full";

const RADIUS = 5.6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const RING_STROKE: Record<Tone, string> = {
  used: "stroke-info",
  ahead: "stroke-warning",
  full: "stroke-error",
};
const BAR_FILL: Record<Tone, string> = { used: "bg-info", ahead: "bg-warning", full: "bg-error" };

function usedOf(window: ServerProviderUsageWindow) {
  return Math.round(Math.max(0, Math.min(100, window.usedPercent)));
}

/** Words that name the provider or the kind of sign-in rather than the tier, as in "Claude Pro Subscription". */
const PLAN_NOISE =
  /\b(?:anthropic|claude|openai|chatgpt|google|gemini|antigravity|subscription|account|plan)\b/gi;

/** The tier in a plan name ("Pro" from "Claude Pro Subscription"), or null when nothing is left. */
export function planTier(plan: string | undefined): string | null {
  const tier = plan?.replace(PLAN_NOISE, " ").replace(/\s+/g, " ").trim();
  return tier ? tier : null;
}

/** The reset time in the UI language: the time alone today, with the weekday after that. */
function formatReset(resetsAt: string, now: number, locale: string, hour12: boolean) {
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date(now).toDateString() === date.toDateString();
  return new Intl.DateTimeFormat(locale, {
    ...(today ? {} : { weekday: "short" }),
    hour: "numeric",
    minute: "2-digit",
    hour12,
  }).format(date);
}

/** Where use would be if it kept pace with the window, from 0 to 100; null without a reset time. */
function expectedOf(window: ServerProviderUsageWindow, now: number) {
  const left = paceRemainingPercent(window, now);
  return left === null ? null : 100 - left;
}

/** Red near the limit, amber when spending faster than the window elapses, blue otherwise. */
function toneOf(window: ServerProviderUsageWindow, now: number): Tone {
  const used = usedOf(window);
  if (used >= 90) return "full";
  const expected = expectedOf(window, now);
  return expected !== null && used > expected ? "ahead" : "used";
}

/**
 * Whether a window meters the selected model. Antigravity keeps Gemini and Claude/GPT ("3p-")
 * models in separate pools, as `exhaustedUsageWindow` reads them.
 */
function meters(window: ServerProviderUsageWindow, account: Account, model: string | null) {
  if (model === null) return true;
  if (window.modelIds !== undefined && !window.modelIds.includes(model)) return false;
  if (account.driver !== "antigravity") return true;
  const pool = window.id.match(/^(gemini|3p)-/)?.[1];
  const family = model.match(/^(gemini|claude|gpt)-/)?.[1];
  return (
    pool === undefined || family === undefined || (pool === "gemini") === (family === "gemini")
  );
}

function windowsOf(account: Account, model: string | null) {
  return limitsNotice(account.limits)
    ? []
    : account.limits.windows.filter((window) => meters(window, account, model));
}

/** For each kind, the window with the most used. */
function busiest(
  accounts: readonly Account[],
  model: string | null,
  kind: ServerProviderUsageWindow["kind"],
) {
  return accounts
    .flatMap((account) => windowsOf(account, model))
    .filter((window) => window.kind === kind)
    .toSorted((a, b) => b.usedPercent - a.usedPercent)[0];
}

function Ring({
  window,
  now,
}: {
  readonly window: ServerProviderUsageWindow;
  readonly now: number;
}) {
  const used = usedOf(window);
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 -rotate-90" data-composer-control-icon>
      <circle
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        strokeWidth="2.4"
        className="stroke-black/9 dark:stroke-white/12"
      />
      {used > 0 ? (
        <circle
          cx="8"
          cy="8"
          r={RADIUS}
          fill="none"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={`${(used / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          className={RING_STROKE[toneOf(window, now)]}
        />
      ) : null}
    </svg>
  );
}

function WindowRow({
  window,
  name,
  now,
}: {
  readonly window: ServerProviderUsageWindow;
  readonly name: string;
  readonly now: number;
}) {
  const gt = useGT();
  const locale = useLocale();
  const timestampFormat = usePrimarySettings((settings) => settings.timestampFormat);
  const used = usedOf(window);
  const expected = expectedOf(window, now);
  const tone = toneOf(window, now);
  const resetsAt = window.resetsAt
    ? formatReset(window.resetsAt, now, locale, resolveHour12(timestampFormat))
    : null;
  const gap = expected === null ? null : used - expected;
  return (
    <div className="flex flex-col gap-1.5 py-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-foreground">{name}</span>
        <span className="flex shrink-0 items-baseline gap-2 text-xs text-muted-foreground">
          {resetsAt ? gt`Resets ${{ time: resetsAt }}` : null}
          <span className="text-sm text-foreground tabular-nums">{used}%</span>
        </span>
      </div>
      <div className="relative h-1.25 rounded-full bg-black/9 dark:bg-white/12">
        <div className={cn("h-full rounded-full", BAR_FILL[tone])} style={{ width: `${used}%` }} />
        {expected === null ? null : (
          <div
            className="absolute -top-1 h-3.25 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
            style={{ left: `${expected}%` }}
          />
        )}
      </div>
      <span className="text-xs text-muted-foreground">
        {tone === "full"
          ? gt`Almost at the limit`
          : gap === null
            ? null
            : gap > 0
              ? gt`${{ points: gap }} points ahead of pace`
              : gt`${{ points: -gap }} points of headroom`}
      </span>
    </div>
  );
}

export interface ComposerUsageRingsProps {
  readonly providerInstanceId: ProviderInstanceId | null;
  readonly model: string | null;
  readonly providers: readonly ServerProvider[];
  readonly sources: UsageLimitSourceSnapshots;
}

function ringWindows(input: ComposerUsageRingsProps, now: number) {
  if (input.providerInstanceId === null) return null;
  const report = collectProviderUsageLimits(
    input.providerInstanceId,
    input.providers,
    input.sources,
    now,
    input.model,
  );
  const accounts = report?.accounts ?? [];
  const session = busiest(accounts, input.model, "session");
  const weekly = busiest(accounts, input.model, "weekly");
  return session || weekly ? { accounts, session, weekly } : null;
}

/** Whether the selected provider has a 5-hour or weekly window to draw. */
export function useHasUsageRings(input: ComposerUsageRingsProps): boolean {
  const [now] = useState(Date.now);
  return ringWindows(input, now) !== null;
}

/**
 * Rings at the end of the composer strip: the selected provider's 5-hour and weekly use.
 * They open that provider's limits, one block per account.
 */
export function ComposerUsageRings(props: ComposerUsageRingsProps) {
  const gt = useGT();
  const messages = useMessages();
  const composerMenuProps = useComposerMenuProps();
  const [open, setOpen] = useState(false);
  // Read once per opening, as the usage panel does, so the strip does not repaint on a timer.
  const [now, setNow] = useState(Date.now);
  const rings = ringWindows(props, now);
  if (rings === null) return null;
  const { accounts, session, weekly } = rings;
  const sessionUsed = session ? usedOf(session) : null;
  const weeklyUsed = weekly ? usedOf(weekly) : null;
  const sessionName = gt`5-hour limit`;
  const weeklyName = gt`Weekly limit`;

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setNow(Date.now());
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl
            size="xs"
            className="ms-auto min-w-0 shrink-0 gap-2.5"
            aria-label={
              sessionUsed !== null && weeklyUsed !== null
                ? gt`Usage: ${{ session: sessionUsed }}% of 5 hours, ${{ weekly: weeklyUsed }}% of the week`
                : sessionUsed !== null
                  ? gt`Usage: ${{ session: sessionUsed }}% of 5 hours`
                  : gt`Usage: ${{ weekly: weeklyUsed ?? 0 }}% of the week`
            }
            data-composer-context-control
          />
        }
      >
        {session ? (
          <span className="flex items-center gap-1.25">
            <ComposerContextLabel>
              <T context="a 5-hour usage limit window">5h</T>
            </ComposerContextLabel>
            <Ring window={session} now={now} />
          </span>
        ) : null}
        {weekly ? (
          <span className="flex items-center gap-1.25">
            <ComposerContextLabel>
              <T context="a weekly usage limit window">Weekly</T>
            </ComposerContextLabel>
            <Ring window={weekly} now={now} />
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" {...composerMenuProps}>
        <div className="flex w-[min(21.25rem,calc(100vw-2rem))] flex-col">
          {accounts.map((account, index) => {
            const notice = limitsNotice(account.limits, messages);
            const provider = providerClients.get(account.driver)?.label ?? String(account.driver);
            const windows = windowsOf(account, props.model);
            const tier = planTier(account.plan);
            return (
              <section
                key={account.id}
                className={cn("flex min-w-0 flex-col", index > 0 && "mt-1 border-t pt-3")}
              >
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-muted-foreground">
                    {tier ? gt`${{ provider }} · ${{ plan: tier }} plan` : provider}
                  </span>
                  {index === 0 ? (
                    <Link
                      to="/usage"
                      className="shrink-0 text-foreground hover:underline"
                      onClick={() => setOpen(false)}
                    >
                      <T>View all →</T>
                    </Link>
                  ) : null}
                </div>
                {notice ? (
                  <span className="py-1.5 text-xs text-muted-foreground">{notice}</span>
                ) : (
                  windows.map((window) => (
                    <WindowRow
                      key={window.id}
                      window={window}
                      now={now}
                      name={
                        window.kind === "session"
                          ? sessionName
                          : window.kind === "weekly"
                            ? weeklyName
                            : window.label
                      }
                    />
                  ))
                )}
              </section>
            );
          })}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AnalyticsMember,
  DistributionDatum,
  TimelineDatum,
  ArtistCount,
} from "@/lib/analytics";

const AXIS_TICK = { fill: "var(--muted)", fontSize: 12 } as const;

type TooltipEntry = {
  dataKey?: string | number;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
};

function MemberLegend({ members }: { members: AnalyticsMember[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {members.map((member) => (
        <span key={member.id} className="flex items-center gap-1.5 text-xs text-muted">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full"
            style={{ background: member.color }}
          />
          {member.name}
        </span>
      ))}
    </div>
  );
}

function SeriesTooltip({
  members,
  active,
  payload,
}: {
  members: AnalyticsMember[];
  active?: boolean;
  payload?: TooltipEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const nameById = new Map(members.map((m) => [m.id, m.name]));
  const heading =
    (payload[0]?.payload?.fullLabel as string | undefined) ??
    (payload[0]?.payload?.label as string | undefined) ??
    "";
  const rows = [...payload]
    .filter((entry) => typeof entry.value === "number")
    .sort((a, b) => Number(b.value) - Number(a.value));

  return (
    <div className="rounded-lg border border-line-soft bg-surface-overlay px-3 py-2 text-xs shadow-lg">
      {heading ? <p className="mb-1 font-medium text-foreground">{heading}</p> : null}
      <ul className="space-y-0.5">
        {rows.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: entry.color }}
            />
            <span className="text-muted">
              {nameById.get(String(entry.dataKey)) ?? entry.dataKey}
            </span>
            <span className="ml-auto font-mono text-foreground">{entry.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type TimelineMode = "month" | "round";
type TimelineTotals = "period" | "cumulative";
type RoundWindow = 6 | 12 | 0;

// Turn per-period point totals into running totals per member, so the chart can
// show the standings building up over time. Member ids are dynamic numeric keys
// on each datum; the fixed label fields are carried through untouched.
function toCumulative(
  data: TimelineDatum[],
  members: AnalyticsMember[],
): TimelineDatum[] {
  const running = new Map<string, number>();
  return data.map((datum) => {
    const next = { ...datum };
    for (const member of members) {
      const value = typeof datum[member.id] === "number" ? (datum[member.id] as number) : 0;
      const total = (running.get(member.id) ?? 0) + value;
      running.set(member.id, total);
      next[member.id] = total;
    }
    return next;
  });
}

export function TimelineChart({
  byMonth,
  byRound,
  members,
}: {
  byMonth: TimelineDatum[];
  byRound: TimelineDatum[];
  members: AnalyticsMember[];
}) {
  const [mode, setMode] = useState<TimelineMode>("round");
  const [totals, setTotals] = useState<TimelineTotals>("period");
  const [window, setWindow] = useState<RoundWindow>(0);

  // Accumulate over the full history first, then slice the window, so "Last 6"
  // reflects standings that already include everything before the window.
  const source = mode === "month" ? byMonth : byRound;
  const series = totals === "cumulative" ? toCumulative(source, members) : source;
  const data =
    mode === "month" || window === 0
      ? series
      : series.slice(Math.max(0, series.length - window));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MemberLegend members={members} />
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            options={[
              { id: "round", label: "By round" },
              { id: "month", label: "Monthly" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Segmented
            options={[
              { id: "period", label: "Per period" },
              { id: "cumulative", label: "Cumulative" },
            ]}
            value={totals}
            onChange={setTotals}
          />
          {mode === "round" ? (
            <Segmented
              options={[
                { id: 6, label: "Last 6" },
                { id: 12, label: "Last 12" },
                { id: 0, label: "All" },
              ]}
              value={window}
              onChange={setWindow}
            />
          ) : null}
        </div>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: "var(--line)" }}
            />
            <YAxis
              allowDecimals={false}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip
              cursor={{ stroke: "var(--line)" }}
              content={<SeriesTooltip members={members} />}
            />
            {members.map((member) => (
              <Line
                key={member.id}
                type="monotone"
                dataKey={member.id}
                name={member.name}
                stroke={member.color}
                strokeWidth={2.5}
                dot={{ r: 2.5, fill: member.color, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function DistributionChart({
  distribution,
  members,
}: {
  distribution: DistributionDatum[];
  members: AnalyticsMember[];
}) {
  return (
    <div className="space-y-4">
      <MemberLegend members={members} />
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={distribution} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={{ stroke: "var(--line)" }}
            />
            <YAxis
              allowDecimals={false}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip
              cursor={{ fill: "var(--panel-strong)", opacity: 0.4 }}
              content={<SeriesTooltip members={members} />}
            />
            {members.map((member) => (
              <Bar
                key={member.id}
                dataKey={member.id}
                name={member.name}
                fill={member.color}
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function TopArtistsChart({
  artists,
  members,
}: {
  artists: ArtistCount[];
  members: AnalyticsMember[];
}) {
  const colorById = new Map(members.map((m) => [m.id, m.color]));
  const height = Math.max(160, artists.length * 38);

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={artists}
          layout="vertical"
          margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
        >
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
          />
          <YAxis
            type="category"
            dataKey="artist"
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
            width={120}
          />
          <Tooltip
            cursor={{ fill: "var(--panel-strong)", opacity: 0.4 }}
            content={<ArtistTooltip />}
          />
          <Bar dataKey="count" radius={[0, 3, 3, 0]} isAnimationActive={false}>
            {artists.map((artist) => (
              <Cell
                key={artist.artist}
                fill={
                  artist.topMemberId
                    ? colorById.get(artist.topMemberId) ?? "var(--accent)"
                    : "var(--accent)"
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function ArtistTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload as ArtistCount | undefined;
  if (!datum) return null;
  return (
    <div className="rounded-lg border border-line-soft bg-surface-overlay px-3 py-2 text-xs shadow-lg">
      <p className="font-medium text-foreground">{datum.artist}</p>
      <p className="text-muted">
        picked <span className="font-mono text-foreground">{datum.count}</span>{" "}
        {datum.count === 1 ? "time" : "times"}
      </p>
    </div>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-surface p-1">
      {options.map((option) => {
        const isActive = option.id === value;
        return (
          <button
            key={String(option.id)}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.id)}
            className={`inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition duration-[var(--dur-fast)] ${
              isActive
                ? "bg-surface-overlay text-foreground shadow-sm"
                : "text-muted hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

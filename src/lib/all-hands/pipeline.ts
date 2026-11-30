import { easternIsoDate } from "@/lib/reporting/format";

export type PipelineDealInput = {
  id: string;
  properties?: Record<string, unknown>;
};

export type PipelineDefinition = {
  id: string;
  label: string;
  stages: Array<{ id: string; label: string; displayOrder: number }>;
};

export type PipelineStageSummary = {
  label: string;
  count: number;
  /** Sum of the deals that have an amount. */
  amount: number;
  unpriced: number;
};

export type PipelineSummary = {
  id: string;
  label: string;
  openCount: number;
  amount: number;
  unpriced: number;
  stages: PipelineStageSummary[];
};

export type ExcludedStage = { pipeline: string; stage: string; count: number; amount: number };

export type PipelineOverview = {
  pipelines: PipelineSummary[];
  /** Open deals in stages that don't count as open pipeline (e.g. "Hosting - Terminated"). */
  excluded: ExcludedStage[];
};

function textValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function amountValue(value: unknown): number | null {
  const raw = textValue(value);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/** HubSpot close dates arrive as UTC midnight for a plain day, or as a timestamp. */
export function closeDateValue(value: unknown): string | null {
  const raw = textValue(value);
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.valueOf())) return null;
  if (/T00:00:00(\.0+)?Z$/.test(raw)) return raw.slice(0, 10);
  return easternIsoDate(parsed);
}

/**
 * Open deals by pipeline and stage. Deals in stages that don't count as open (per the admin
 * setting) are left out of every total and listed separately so the page can say so.
 */
export function summarizePipelines(
  deals: readonly PipelineDealInput[],
  pipelines: readonly PipelineDefinition[],
  countsAsOpen: (stage: { id: string; label: string }) => boolean = () => true,
): PipelineOverview {
  const definitions = new Map(pipelines.map((pipeline) => [pipeline.id, pipeline]));
  const byPipeline = new Map<string, PipelineDealInput[]>();
  for (const deal of deals) {
    const key = textValue(deal.properties?.pipeline) || "unknown";
    byPipeline.set(key, [...(byPipeline.get(key) ?? []), deal]);
  }
  const excluded = new Map<string, ExcludedStage>();
  const summaries = [...byPipeline.entries()]
    .map(([pipelineId, rows]) => {
      const definition = definitions.get(pipelineId);
      const pipelineLabel = definition?.label ?? "Unknown pipeline";
      const stageById = new Map((definition?.stages ?? []).map((stage) => [stage.id, stage]));
      const stages = new Map<string, PipelineStageSummary & { order: number }>();
      let openCount = 0;
      let amount = 0;
      let unpriced = 0;
      for (const deal of rows) {
        const stageId = textValue(deal.properties?.dealstage);
        const stageLabel = stageById.get(stageId)?.label ?? (stageId || "No stage");
        const dealAmount = amountValue(deal.properties?.amount);
        if (!countsAsOpen({ id: stageId, label: stageLabel })) {
          const key = `${pipelineId}:${stageId}`;
          const current = excluded.get(key) ?? {
            pipeline: pipelineLabel,
            stage: stageLabel,
            count: 0,
            amount: 0,
          };
          current.count += 1;
          current.amount += dealAmount ?? 0;
          excluded.set(key, current);
          continue;
        }
        const current = stages.get(stageId) ?? {
          label: stageLabel,
          count: 0,
          amount: 0,
          unpriced: 0,
          order: stageById.get(stageId)?.displayOrder ?? Number.MAX_SAFE_INTEGER,
        };
        current.count += 1;
        openCount += 1;
        if (dealAmount === null) {
          current.unpriced += 1;
          unpriced += 1;
        } else {
          current.amount += dealAmount;
          amount += dealAmount;
        }
        stages.set(stageId, current);
      }
      return {
        id: pipelineId,
        label: pipelineLabel,
        openCount,
        amount,
        unpriced,
        stages: [...stages.values()]
          .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
          .map(({ label, count, amount: total, unpriced: missing }) => ({
            label,
            count,
            amount: total,
            unpriced: missing,
          })),
      } satisfies PipelineSummary;
    })
    .filter((pipeline) => pipeline.openCount > 0)
    .sort((a, b) => b.openCount - a.openCount || a.label.localeCompare(b.label));
  return { pipelines: summaries, excluded: [...excluded.values()] };
}

export type WonDeals = {
  deals: Array<{ id: string; name: string; amount: number | null; closeDate: string | null }>;
  /** Sum of the won deals that have an amount. */
  amount: number;
  unpriced: number;
};

/** Deals won last week, biggest first. A deal without an amount is counted, never as $0. */
export function summarizeWonDeals(deals: readonly PipelineDealInput[]): WonDeals {
  const rows = deals
    .map((deal) => ({
      id: deal.id,
      name: textValue(deal.properties?.dealname) || "Unnamed deal",
      amount: amountValue(deal.properties?.amount),
      closeDate: closeDateValue(deal.properties?.closedate),
    }))
    .sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || a.name.localeCompare(b.name));
  return {
    deals: rows,
    amount: rows.reduce((sum, row) => sum + (row.amount ?? 0), 0),
    unpriced: rows.filter((row) => row.amount === null).length,
  };
}

import { measurementPlan, measurementAdvice } from './measurement.mjs';

// Compact, deterministic host output. Do not echo arbitrary display names,
// raw card prose, file paths or a possible split as the overall decision.
export function hostAnswer(project, reference) {
  const { axis, original, fromCard, pin } = project;
  const { report, left, right, firstA, lastB, model } = axis;
  const followUp =
    report.result === 'NEED_SPLIT'
      ? {
          model,
          measure: 'lost_cached_input_tokens',
          minimum: String(left),
          maximum: String(right),
          sufficientForBAtMost: lastB === null ? null : String(lastB),
          sufficientForAAtLeast: firstA === null ? null : String(firstA),
          exactTie: report.next?.equal?.lost ?? null,
          otherwise: 'recalculate_with_observed_bounds',
        }
      : null;
  const bestMeasurement = measurementAdvice(measurementPlan(project));
  const receipts = Object.fromEntries(
    Object.entries(reference.cards).map(([key, card]) => [
      key,
      {
        role:
          key === 'requests'
            ? 'excluded_request_unit'
            : key === 'tariff'
              ? fromCard
                ? 'matching_reference_prices'
                : 'reference_only'
              : 'calculation_rule',
        query: card.query,
        objectId: card.objectId,
        resultRoot: card.resultRoot,
        receiptId: card.verified.receiptId,
        bundleSha256: card.cite.bundleSha256,
      },
    ]),
  );
  return {
    version: 'api-quote-review/answer-v1',
    scope: original ? 'fictional_reference' : 'user_supplied_case',
    usageAttested: false,
    vendorPricesAttested: false,
    assumptions: [
      'same_text_workload',
      'no_new_hits',
      'fixed_output',
      'three_linear_USD_rates_per_million',
    ],
    decision: report.result,
    aUsd: report.aUsd,
    bUsd: { minimum: report.low.bUsd, maximum: report.high.bUsd },
    bMinusAUsd: { minimum: report.low.bMinusAUsd, maximum: report.high.bMinusAUsd },
    followUp,
    ...(bestMeasurement && { bestMeasurement }),
    reference: { pin, receipts },
  };
}

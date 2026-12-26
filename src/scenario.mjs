import { projectOf } from './project.mjs';
import { hostAnswer } from './answer.mjs';
import { complement } from './readings.mjs';

const relationNames = { min: 'at_least', max: 'at_most', exact: 'exactly' };
const relations = { at_least: 'min', at_most: 'max', exactly: 'exact' };

// Host input uses explicitly named counters. The v1 reply lists only
// equivalent losses, with the original one-based row and reversed bound.
function fromRetained(project, { row, relation, retainedCachedInputTokens }) {
  const target = project.input.rows[row - 1];
  if (!target) throw Error('Unknown row');
  const read = BigInt(target.read);
  const kept = BigInt(retainedCachedInputTokens);
  if (kept > read) throw Error('Retained exceeds reads');
  const { kind, n } = complement(read, relations[relation], kept);
  return { row, relation: relationNames[kind], lostCachedInputTokens: String(n) };
}

// A comparison is conditional. Rebuild from the same input on every call and
// intersect with each original bound, even when a row occurs more than once.
function conditional(project, reference, conditions) {
  const { input, labels, terms } = project;
  const rows = input.rows.map((row) => ({ ...row }));
  for (const { row, relation, lostCachedInputTokens } of conditions) {
    const target = rows[row - 1];
    if (!target) throw Error('Unknown row');
    const n = BigInt(lostCachedInputTokens);
    if (n > BigInt(target.read)) throw Error('Loss exceeds reads');
    if (relation !== 'at_most' && n > BigInt(target.lostAtLeast ?? 0)) {
      target.lostAtLeast = String(n);
    }
    if (relation !== 'at_least' && n < BigInt(target.lostAtMost ?? target.read)) {
      target.lostAtMost = String(n);
    }
  }
  // The full calculation also checks joint feasibility against total loss.
  return projectOf({ ...input, rows }, terms.tariff.models, labels, reference);
}

// Only send a one-based row position to the host. Even a valid internal
// identifier in an imported report might mean something to its owner.
function summary(project, answer) {
  const { decision, aUsd, bUsd, bMinusAUsd, followUp } = answer;
  const result = { decision, aUsd, bUsd, bMinusAUsd, followUp: null };
  if (followUp) {
    const { model, ...bounds } = followUp;
    const row = 1 + project.input.rows.findIndex((r) => r.model === model);
    if (!row) throw Error('row');
    result.followUp = { row, ...bounds };
  }
  if (answer.bestMeasurement) result.bestMeasurement = answer.bestMeasurement;
  return result;
}

export function scenarioReader({ project, reference }) {
  const source = hostAnswer(project, reference);
  const { scope, usageAttested, vendorPricesAttested, assumptions } = source;
  const asLoaded = summary(project, source);
  return (lost = [], retained = []) => {
    if (lost.length + retained.length > 256) throw Error('Too many conditions');
    const conditions = [...lost, ...retained.map((c) => fromRetained(project, c))];
    let whatIf = null;
    if (conditions.length) {
      const p = conditional(project, reference, conditions);
      whatIf = { conditions, ...summary(p, hostAnswer(p, reference)) };
    }
    return {
      version: 'api-quote-review/scenario-v1',
      scope,
      usageAttested,
      vendorPricesAttested,
      assumptions,
      rows: project.input.rows.length,
      asLoaded,
      whatIf,
      reference: source.reference,
    };
  };
}

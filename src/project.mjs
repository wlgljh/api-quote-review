import { sweep, constrain } from './sweep.mjs';
import { measurementChoices } from './measurement.mjs';
import { uniqueJson } from './unique-json.mjs';

export const SCHEMA = 'api-quote-review/v1';
export const MAX_FILE = 1024 * 1024;
export const isLabel = (value) =>
  typeof value === 'string' &&
  value.trim() === value &&
  value.length > 0 &&
  value.length <= 48 &&
  !/[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);

function requireThat(condition, error) {
  if (!condition) throw Error(error);
}
function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Only descend into the fixed-depth schema of a newly calculated result.
export function matches(expected, actual) {
  if (expected === actual) return true;
  if (
    !expected ||
    typeof expected !== 'object' ||
    !actual ||
    typeof actual !== 'object' ||
    Array.isArray(expected) !== Array.isArray(actual)
  )
    return false;
  const keys = Object.keys(expected);
  return (
    keys.length === Object.keys(actual).length &&
    keys.every((key) => Object.hasOwn(actual, key) && matches(expected[key], actual[key]))
  );
}

export function projectOf(input, prices, labels, proof) {
  const terms = { ...proof.terms, tariff: { ...proof.terms.tariff, models: prices } };
  const axis = sweep(input, terms);
  const models = new Set(input.rows.map((row) => row.model));
  requireThat(models.size === Object.keys(prices).length, 'Unused price row');
  requireThat(
    record(labels) &&
      Object.entries(labels).every(([key, value]) => models.has(key) && isLabel(value)),
    'Model name',
  );
  const shown = input.rows.map(({ model }) =>
    Object.hasOwn(labels, model) ? labels[model] : model,
  );
  requireThat(
    new Set(shown.map((s) => s.normalize('NFC').toLowerCase())).size === models.size,
    'Duplicate display name',
  );
  const fromCard = Object.entries(prices).every(
    ([key, value]) =>
      Object.hasOwn(proof.terms.tariff.models, key) &&
      matches(proof.terms.tariff.models[key], value),
  );
  const original = fromCard && matches(proof.example, input) && !Object.keys(labels).length;
  return { input, terms, labels, axis, original, fromCard, pin: proof.pin };
}

export function usingCard(input, proof) {
  requireThat(Array.isArray(input?.rows) && input.rows.length <= 128, 'Expected input rows');
  const source = proof.terms.tariff.models;
  const prices = Object.fromEntries(
    input.rows.map(({ model }) => {
      requireThat(
        typeof model === 'string' && Object.hasOwn(source, model),
        'Missing sample model',
      );
      return [model, source[model]];
    }),
  );
  return projectOf(input, prices, {}, proof);
}

export const center = (axis) => (axis.left + axis.right) / 2n;

export function measurementTarget(project, model) {
  if (model === project.axis.model || model === undefined) return project.axis;
  const row = measurementChoices(project)?.choices.find((r) => r.model === model);
  requireThat(row, 'Unknown measurement row');
  return row;
}

// Add one measurement without assuming a complete allocation. The feasible
// endpoints already include all constraints from the other rows.
export function measured(project, kind, n, proof, target) {
  const { input, labels, terms } = project;
  const { model, left, right } = measurementTarget(project, target);
  requireThat(['min', 'max', 'exact'].includes(kind), 'Unknown measurement');
  requireThat(typeof n === 'bigint' && n >= left && n <= right, 'Infeasible measurement');
  const lo = kind === 'max' ? left : n;
  const hi = kind === 'min' ? right : n;
  requireThat(lo !== left || hi !== right, 'No change');
  return projectOf(constrain(input, model, lo, hi), terms.tariff.models, labels, proof);
}

export function exportProject(project, x, edge = 'low') {
  const { input, labels, terms, pin, axis } = project;
  requireThat(edge === 'low' || edge === 'high', 'Unknown endpoint');
  return {
    schema: SCHEMA,
    pin,
    input,
    prices: terms.tariff.models,
    labels,
    report: axis.report,
    simulation: { model: axis.model, lost: String(x), edge, report: axis.at(x) },
  };
}

// Never display a decision taken on trust from an imported file. Any saved
// results must match a fresh calculation including both itemized witnesses.
export function openProject(raw, proof) {
  requireThat(
    typeof raw === 'string' && new TextEncoder().encode(raw).length <= MAX_FILE,
    'File size',
  );
  const obj = uniqueJson(raw.replace(/^\uFEFF/, ''));
  requireThat(record(obj), 'Expected a JSON object');
  if (!Object.hasOwn(obj, 'schema')) {
    const project = usingCard(obj, proof);
    return { project, x: center(project.axis), edge: 'low' };
  }
  requireThat(obj.schema === SCHEMA && matches(proof.pin, obj.pin), 'Wrong version or pin');
  const project = projectOf(obj.input, obj.prices, obj.labels, proof);
  const { lost, edge } = obj.simulation || {};
  requireThat(typeof lost === 'string' && /^(0|[1-9]\d{0,23})$/.test(lost), 'Simulation count');
  const x = BigInt(lost);
  requireThat(matches(exportProject(project, x, edge), obj), 'Saved report differs');
  return { project, x, edge };
}

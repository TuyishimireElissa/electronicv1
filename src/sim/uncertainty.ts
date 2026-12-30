import { parseEngineering } from './circuit';
import type { CircuitComponent, MeasurementResult } from './types';

export interface ToleranceRange {
  nominal: number;
  minimum: number;
  maximum: number;
  halfWidth: number;
  /** Standard uncertainty for a rectangular distribution. */
  standardUncertainty: number;
}

export interface UncertaintyContribution {
  name: string;
  /** Half-width of a rectangular uncertainty distribution. */
  halfWidth: number;
}

export interface UncertaintyResult {
  standardUncertainty: number;
  /** Expanded uncertainty with coverage factor k=2. */
  expandedUncertainty: number;
  contributions: UncertaintyContribution[];
}

export function rectangularStandardUncertainty(halfWidth: number): number {
  return Math.abs(halfWidth) / Math.sqrt(3);
}

export function combineUncertainties(contributions: UncertaintyContribution[]): UncertaintyResult {
  const variance = contributions.reduce((sum, contribution) => {
    const standard = rectangularStandardUncertainty(contribution.halfWidth);
    return sum + standard * standard;
  }, 0);
  const standardUncertainty = Math.sqrt(variance);
  return { standardUncertainty, expandedUncertainty: 2 * standardUncertainty, contributions };
}

/** Return the allowed range for a nominal value and a ± percentage tolerance. */
export function toleranceRange(nominal: number, tolerancePercent: number): ToleranceRange {
  if (!Number.isFinite(nominal) || !Number.isFinite(tolerancePercent) || tolerancePercent < 0) {
    return { nominal, minimum: NaN, maximum: NaN, halfWidth: NaN, standardUncertainty: NaN };
  }
  const halfWidth = Math.abs(nominal) * tolerancePercent / 100;
  return {
    nominal,
    minimum: nominal - halfWidth,
    maximum: nominal + halfWidth,
    halfWidth,
    standardUncertainty: rectangularStandardUncertainty(halfWidth),
  };
}

export function componentTolerance(component: CircuitComponent): number {
  const tolerance = parseEngineering(component.params.tolerance);
  return Number.isFinite(tolerance) && tolerance >= 0 ? tolerance : 0;
}

export function componentToleranceRange(component: CircuitComponent, parameter: string): ToleranceRange {
  return toleranceRange(parseEngineering(component.params[parameter]), componentTolerance(component));
}

export interface DividerEstimate {
  nominal: number;
  minimum: number;
  maximum: number;
  standardUncertainty: number;
  expandedUncertainty: number;
}

/**
 * Estimate a resistive divider's output range with independent resistor
 * tolerances. The corners are exact for a linear divider; the standard
 * uncertainty uses first-order sensitivity propagation and rectangular
 * distributions. Supply tolerance is not included unless supplied separately.
 */
export function dividerToleranceEstimate(
  supplyVoltage: number,
  r1: number,
  r2: number,
  r1TolerancePercent = 0,
  r2TolerancePercent = 0,
): DividerEstimate {
  const nominal = supplyVoltage * r2 / (r1 + r2);
  const first = toleranceRange(r1, r1TolerancePercent);
  const second = toleranceRange(r2, r2TolerancePercent);
  const corners = [first.minimum, first.maximum].flatMap((a) => [second.minimum, second.maximum].map((b) => supplyVoltage * b / (a + b)));
  const sensitivity1 = -supplyVoltage * r2 / ((r1 + r2) ** 2);
  const sensitivity2 = supplyVoltage * r1 / ((r1 + r2) ** 2);
  const variance = (sensitivity1 * first.standardUncertainty) ** 2 + (sensitivity2 * second.standardUncertainty) ** 2;
  const standardUncertainty = Math.sqrt(variance);
  return {
    nominal,
    minimum: Math.min(...corners),
    maximum: Math.max(...corners),
    standardUncertainty,
    expandedUncertainty: 2 * standardUncertainty,
  };
}

/**
 * A transparent educational DMM estimate. It is not a manufacturer accuracy
 * specification: accuracy is treated as a rectangular half-width of
 * 0.05% of reading + 0.02% of range, and the last digit is range/10000.
 */
export function estimateMeterUncertainty(reading: MeasurementResult, range: number): UncertaintyResult {
  if (!Number.isFinite(reading.value) || !Number.isFinite(range) || range <= 0) {
    return { standardUncertainty: NaN, expandedUncertainty: NaN, contributions: [] };
  }
  const accuracyHalfWidth = Math.abs(reading.value) * 0.0005 + range * 0.0002;
  const resolutionHalfWidth = range / 10000 / 2;
  return combineUncertainties([
    { name: 'educational accuracy allowance', halfWidth: accuracyHalfWidth },
    { name: 'display resolution', halfWidth: resolutionHalfWidth },
  ]);
}

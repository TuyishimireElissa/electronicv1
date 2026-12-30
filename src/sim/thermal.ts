export const REFERENCE_TEMPERATURE_C = 25;
export const REFERENCE_TEMPERATURE_K = REFERENCE_TEMPERATURE_C + 273.15;
export const BOLTZMANN_EV_PER_K = 8.617333262e-5;

function kelvin(temperatureC: number): number {
  return Math.max(1, temperatureC + 273.15);
}

/** Clamp only the exponential argument, matching the solver's numerical guard. */
function safeExp(value: number): number {
  return Math.exp(Math.max(-60, Math.min(60, value)));
}

/**
 * Simplified junction saturation-current temperature law used by the diode and
 * BJT educational models. The reference is exactly 25 °C; this is not a
 * vendor-specific transistor model.
 */
export function junctionTemperatureFactor(temperatureC: number, bandgap = 1.12): number {
  const temperatureRatio = kelvin(temperatureC) / REFERENCE_TEMPERATURE_K;
  const exponent = bandgap / BOLTZMANN_EV_PER_K * (1 / REFERENCE_TEMPERATURE_K - 1 / kelvin(temperatureC));
  return temperatureRatio ** 3 * safeExp(exponent);
}

/** Educational thermal voltage, scaled from the model's 25 mV reference. */
export function junctionThermalVoltage(referenceThermal: number, temperatureC: number, emissionCoefficient = 1): number {
  return referenceThermal * Math.max(0.1, kelvin(temperatureC) / REFERENCE_TEMPERATURE_K) * Math.max(0.1, emissionCoefficient);
}

/** Beta-equation resistance for an NTC thermistor referenced at 25 °C. */
export function thermistorResistance(resistanceAt25C: number, beta: number, temperatureC: number): number {
  return resistanceAt25C * Math.exp(beta * (1 / kelvin(temperatureC) - 1 / REFERENCE_TEMPERATURE_K));
}

/** Ideal linear temperature sensor transfer function. */
export function linearTemperatureSensor(temperatureC: number, scale: number, offset = 0): number {
  return offset + scale * temperatureC;
}

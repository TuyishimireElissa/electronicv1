/**
 * Which instruments measure the breadboard board and which stay on the studio schematic.
 * `bench` instruments follow the bench source switch. `studio` instruments need something the board
 * does not have (a timed source, a digital signal, an AC source, or a studio-only component), so they
 * say so in the dock instead of showing a board reading.
 */
export type InstrumentBenchSupport = 'bench' | 'studio';

export interface InstrumentBenchEntry {
  support: InstrumentBenchSupport;
  note: string;
}

export const INSTRUMENT_BENCH: Record<string, InstrumentBenchEntry> = {
  multimeter: { support: 'bench', note: 'DC V, resistance, continuity, diode and DC A read the board probe holes. AC voltage is studio-only.' },
  oscilloscope: { support: 'bench', note: 'Shows the board transient response. The board has only DC parts, so traces are flat.' },
  power: { support: 'bench', note: 'Reads the board DC source. Its voltage and current limit are edited in the breadboard inspector.' },
  lcr: { support: 'bench', note: 'Measures impedance between two board holes, for resistors, capacitors and networks built from board parts.' },
  thermal: { support: 'bench', note: 'Estimated dissipation for board parts from the board DC solution.' },
  generator: { support: 'studio', note: 'Edits an AC or pulse source in the studio netlist. The board has no timed source.' },
  logic: { support: 'studio', note: 'Needs timed or digital signals. The board has only DC parts, so the analyzer stays on the studio schematic.' },
  counter: { support: 'studio', note: 'Needs a timed signal. The board has no timed source.' },
  tester: { support: 'studio', note: 'Tests one selected studio component. Board component testing is not built.' },
  bode: { support: 'studio', note: 'An AC sweep needs an AC source, and the board has none.' },
};

export function benchSupportFor(instrumentId: string): InstrumentBenchEntry {
  return INSTRUMENT_BENCH[instrumentId] ?? { support: 'studio', note: 'This instrument is not yet connected to the breadboard board.' };
}

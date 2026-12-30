import { getComponentDefinition } from './library';
import { formatEngineering } from './circuit';
import type { Circuit, Lesson, RepairMission, SimulationResult } from './types';

export interface TutorContext {
  circuit: Circuit;
  simulation: SimulationResult | null;
  selectedComponentId: string | null;
  lesson?: Lesson;
  mission?: RepairMission;
  route: string;
}

export interface TutorProvider {
  respond(message: string, context: TutorContext): string;
}

/** A deterministic, local rule-based tutor. It never requires an API key. */
export const localTutorProvider: TutorProvider = {
  respond(message: string, context: TutorContext): string {
    const text = message.toLowerCase();
    const selected = context.circuit.components.find((component) => component.id === context.selectedComponentId);
    const nodes = context.simulation?.operatingPoint.nodes ?? [];
    const voltageSummary = nodes.slice(0, 4).map((node) => `${node.name}=${Number.isFinite(node.voltage) ? node.voltage.toFixed(2) : '—'} V`).join(', ');
    if (/ohm|current|voltage|resistor/.test(text) && /law|calculate|explain/.test(text)) {
      return `Ohm’s law is V = I × R. For the selected circuit, try measuring two of those quantities and calculating the third. ${voltageSummary ? `Current solved nodes: ${voltageSummary}.` : 'Run the simulation first to obtain node voltages.'}`;
    }
    if (/next|measurement|measure|probe/.test(text)) {
      if (context.mission) return `Next measurement: place probe A on ${context.mission.testPoints[0]?.componentId}.${context.mission.testPoints[0]?.pin ?? '1'} and probe B on ${context.mission.testPoints[1]?.componentId ?? 'ground'}.${context.mission.testPoints[1]?.pin ?? 'GND'}. Record the reading before changing anything, then compare it with the known-good verification target.`;
      if (context.lesson) return `Next measurement: ${context.lesson.measurement.prompt} Run the linked demo, read the actual value with the multimeter or scope, and enter it in the lesson task.`;
      return `Next measurement: choose two terminals in the multimeter, select DC voltage, and record the reading. Then measure the same nodes with the oscilloscope if the source is time-varying. ${voltageSummary ? `Solved nodes include ${voltageSummary}.` : ''}`;
    }
    if (/fault|diagnos|repair|broken|short|open/.test(text)) {
      if (context.mission) {
        const kind = context.mission.fault.kind;
        const hints: Record<string, string> = {
          open: 'Start with continuity and load current. An open connection often produces zero current while the supply still reads correctly.',
          short: 'Check for excessive current and collapsed voltage. Disconnect power before inspecting the suspected short.',
          'wrong-value': 'Compare each component value with the known-good reference and look for a value that is off by a factor of ten or more.',
          'degraded-capacitor': 'Compare charging and discharging behavior. A degraded capacitor may charge quickly but hold voltage poorly or have excessive ESR.',
          'failed-diode': 'Use the diode test in both orientations and compare the forward drop with a known-good junction.',
          'broken-joint': 'Inspect the missing connection with continuity mode, then reflow the joint and repeat the same measurement.',
          'faulty-switch': 'Measure across the switch in both states. A stuck switch will not change continuity or load current as expected.',
          'failed-transistor': 'Check terminal voltages and base or gate drive before replacing the transistor.',
        };
        return `${hints[kind] ?? 'Isolate one circuit section at a time.'} The verification target is ${context.mission.verification.expected} ${context.mission.verification.unit}; do not replace parts until you have a measurement-based hypothesis.`;
      }
      return 'For a fault, form one hypothesis, make one measurement, and compare it with the healthy behavior. Check supply, continuity, then the suspected component.';
    }
    if (/predict|prediction|hypothesis/.test(text)) {
      return `Before running the next measurement, write a prediction: “If I change ${context.lesson ? `the value in ${context.lesson.demoProjectId}` : 'this connection'}, then ${context.mission ? 'the fault symptom should' : 'the measured voltage should'} …”. Run the circuit, record what happened, and explain any difference.`;
    }
    if (/mistake|common|wrong/.test(text)) {
      return 'Common mistakes: measuring with only one probe, confusing mA with A, forgetting a ground reference, trusting an overloaded range, and replacing a part before verifying the fault. Check units and probe placement first.';
    }
    if (/circuit|explain|summary|where/.test(text)) {
      return `This is ${context.circuit.name} with ${context.circuit.components.length} components and ${context.circuit.wires.length} wires. ${voltageSummary ? `The current DC node summary is ${voltageSummary}.` : 'Run the solver to see node voltages.'} Select a component for its function and model limitations.`;
    }
    if (selected) {
      const definition = getComponentDefinition(selected.type);
      return `${selected.refdes} is a ${definition.name}. ${definition.description} Model note: ${definition.model} Its solved terminal voltages are available in the inspector.`;
    }
    return `I’m here to help with ${context.route}. You can ask me to explain a component, suggest the next measurement, review a fault hypothesis, or help predict an outcome. ${context.lesson ? `Your current lesson is ${context.lesson.title}.` : ''}`;
  },
};

export function formatTutorValue(value: number, unit: string): string { return Number.isFinite(value) ? formatEngineering(value, unit) : 'not available'; }

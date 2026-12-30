export type ComponentType =
  | 'resistor' | 'capacitor' | 'inductor' | 'led' | 'diode' | 'zener'
  | 'switch' | 'potentiometer' | 'dc-source' | 'ac-source' | 'pulse-source'
  | 'current-source' | 'ground' | 'bjt-npn' | 'bjt-pnp' | 'mosfet-n'
  | 'mosfet-p' | 'opamp' | 'relay' | 'logic-and' | 'logic-or' | 'logic-not'
  | 'logic-xor' | 'logic-nand' | 'logic-nor' | 'd-flipflop' | 'timer-555'
  | 'thermistor' | 'temperature-sensor' | 'connector' | 'motor' | 'speaker'
  | 'lamp' | 'fuse' | 'usb';

export type ParamValue = number | string | boolean;
export type ComponentParams = Record<string, ParamValue>;

export interface CircuitComponent {
  id: string;
  refdes: string;
  type: ComponentType;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
  params: ComponentParams;
}

export interface PinRef {
  componentId: string;
  pin: string;
}

export interface Wire {
  id: string;
  from: PinRef;
  to: PinRef;
}

export interface Circuit {
  id: string;
  name: string;
  description?: string;
  components: CircuitComponent[];
  wires: Wire[];
  /** Reusable flat definitions and their visual group metadata. */
  subcircuits?: SubcircuitDefinition[];
  groups?: CircuitGroup[];
}

export interface SubcircuitDefinition {
  id: string;
  name: string;
  components: CircuitComponent[];
  wires: Wire[];
}

export interface CircuitGroup {
  id: string;
  name: string;
  subcircuitId: string;
  componentIds: string[];
  /** Identifies a particular expanded instance when one exists. */
  instanceId?: string;
}

export interface PinDefinition {
  name: string;
  label: string;
  x: number;
  y: number;
}

export interface ParameterDefinition {
  key: string;
  label: string;
  unit?: string;
  kind: 'number' | 'select' | 'boolean';
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string | number | boolean; label: string }[];
  help?: string;
}

export interface ComponentDefinition {
  type: ComponentType;
  name: string;
  category: string;
  description: string;
  symbol: string;
  pins: PinDefinition[];
  defaults: ComponentParams;
  parameters: ParameterDefinition[];
  /** A short note about the electrical model used by the solver. */
  model: string;
}

export interface Diagnostic {
  severity: 'info' | 'warning' | 'error';
  message: string;
  componentId?: string;
}

export interface NodeResult {
  id: string;
  name: string;
  voltage: number;
}

export interface OperatingPoint {
  nodes: NodeResult[];
  netNames: Record<string, string>;
  branchCurrents: Record<string, number>;
  componentCurrents: Record<string, number[]>;
  diagnostics: Diagnostic[];
}

export interface TransientResult {
  times: number[];
  signals: Record<string, number[]>;
  finalNodes: NodeResult[];
  finalBranchCurrents: Record<string, number>;
  diagnostics: Diagnostic[];
}

export interface AcPoint {
  frequency: number;
  nodes: Record<string, { magnitude: number; phase: number }>;
  branchCurrents: Record<string, { magnitude: number; phase: number }>;
}

export interface AcResult {
  points: AcPoint[];
  diagnostics: Diagnostic[];
}

export interface SimulationResult {
  circuitId: string;
  analysis: 'dc' | 'tran' | 'ac' | 'sweep';
  operatingPoint: OperatingPoint;
  transient?: TransientResult;
  ac?: AcResult;
  diagnostics: Diagnostic[];
  startedAt: number;
  durationMs: number;
  currentLimitEngaged: boolean;
}

export interface SimulationOptions {
  analysis?: 'dc' | 'tran' | 'ac' | 'sweep';
  duration?: number;
  step?: number;
  maxPoints?: number;
  frequencies?: number[];
  sweep?: { componentId: string; parameter: string; from: number; to: number; points: number };
}

export interface Probe {
  componentId: string;
  pin: string;
}

export interface MeasurementResult {
  value: number;
  unit: string;
  label: string;
  warning?: string;
  detail?: string;
}

export interface ProjectMetadata {
  id: string;
  name: string;
  category: string;
  description: string;
  objectives: string[];
  expectedResults: string[];
  suggestedMeasurements: string[];
  faultVariants: string[];
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
}

export interface CircuitProject extends ProjectMetadata {
  circuit: Circuit;
}

export interface Lesson {
  id: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  title: string;
  summary: string;
  objectives: string[];
  explanation: string[];
  demoProjectId: string;
  experiment: string;
  measurement: {
    prompt: string;
    expected: number;
    tolerance: number;
    unit: string;
  };
  quiz: {
    question: string;
    options: string[];
    correct: number;
    explanation: string;
  };
  challenge?: string;
}

export type FaultKind = 'open' | 'short' | 'wrong-value' | 'degraded-capacitor' | 'failed-diode' | 'broken-joint' | 'faulty-switch' | 'intermittent-switch' | 'failed-transistor';

export interface FaultSpec {
  kind: FaultKind;
  componentId?: string;
  wireId?: string;
  parameter?: string;
  value?: number | boolean | string;
  /** Period in seconds for an intermittent switch contact. */
  period?: number;
  /** Closed fraction of the period, from 0 to 100 percent. */
  duty?: number;
  /** Phase offset in cycles, from 0 to 1. */
  phase?: number;
  description: string;
}

export interface RepairMission {
  id: string;
  device: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  symptom: string;
  circuit: Circuit;
  healthyCircuit: Circuit;
  fault: FaultSpec;
  /** Additional independent faults that must all be cleared for verification. */
  additionalFaults?: FaultSpec[];
  /** Alternative primary faults used by the randomized training workflow. */
  faultVariants?: FaultSpec[];
  testPoints: Probe[];
  verification: { componentId: string; pin?: string; quantity: 'voltage' | 'current' | 'frequency' | 'rms'; expected: number; tolerance: number; unit: string };
  safetyNote: string;
}

export interface LessonProgress {
  completed: boolean;
  quizCorrect: boolean;
  experimentDone: boolean;
  measurementValue?: number;
  measurementCorrect?: boolean;
  demoRan: boolean;
}

export interface MissionProgress {
  solved: boolean;
  attempts: number;
  lastAttempt?: string;
  diagnosisScore?: number;
  diagnosisPassed?: boolean;
  verificationPassed?: boolean;
}

export interface UserProfile {
  name: string;
  xp: number;
  achievements: string[];
  createdAt: string;
  /** Optional career fields keep schema-1 backups and older profiles compatible. */
  credits?: number;
  completedOrders?: string[];
  upgrades?: string[];
}

export interface LabSettings {
  sound: boolean;
  grid: boolean;
  snap: boolean;
  simulationStep: number;
  theme: 'graphite' | 'contrast';
  reducedMotion: boolean;
}

export interface LabProgress {
  lessons: Record<string, LessonProgress>;
  missions: Record<string, MissionProgress>;
  assessments: Record<string, number>;
}

import { BOARD_PROFILES, boardSupportsPin, type BoardProfile } from './boards';

export interface EnvironmentalState {
  temperatureC: number;
  humidityPct: number;
  distanceCm: number;
  motion: boolean;
  pressureHpa: number;
  lightLux: number;
  loadKg: number;
}

export const DEFAULT_ENVIRONMENT: EnvironmentalState = {
  temperatureC: 25,
  humidityPct: 50,
  distanceCm: 40,
  motion: false,
  pressureHpa: 1013.25,
  lightLux: 300,
  loadKg: 0,
};

export const DEFAULT_FIRMWARE = `const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Uno behavioral lab ready");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED on");
  delay(500);
  digitalWrite(LED_PIN, LOW);
  Serial.println("LED off");
  delay(500);
}`;

export const FIRMWARE_EXAMPLES: { id: string; name: string; code: string }[] = [
  { id: 'blink', name: 'Blink LED', code: DEFAULT_FIRMWARE },
  {
    id: 'button',
    name: 'Button input',
    code: `void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  int pressed = digitalRead(2);
  digitalWrite(13, pressed);
  Serial.println(pressed);
  delay(100);
}`,
  },
  {
    id: 'environment',
    name: 'DHT11-style environmental readout',
    code: `void setup() {
  Serial.begin(9600);
}
void loop() {
  float temperature = analogRead(A1) * 125.0 / 1023.0;
  float humidity = analogRead(A2) * 100.0 / 1023.0;
  Serial.print("Temperature: ");
  Serial.print(temperature);
  Serial.print(" C, humidity: ");
  Serial.println(humidity);
  delay(1000);
}`,
  },
  {
    id: 'pwm',
    name: 'PWM and timer',
    code: `void setup() {
  pinMode(9, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  for (int brightness = 0; brightness <= 255; brightness += 51) {
    analogWrite(9, brightness);
    Serial.println(brightness);
    delay(250);
  }
}`,
  },
  {
    id: 'interrupt',
    name: 'Motion interrupt',
    code: `void onMotion() {
  digitalWrite(13, HIGH);
  Serial.println("Motion detected");
}
void setup() {
  pinMode(2, INPUT);
  pinMode(13, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(2), onMotion, RISING);
  Serial.begin(9600);
}
void loop() {
  delay(100);
}`,
  },
  {
    id: 'distance',
    name: 'HC-SR04-style distance',
    code: `void setup() {
  Serial.begin(9600);
}
void loop() {
  float distance = analogRead(A0) * 100.0 / 1023.0;
  Serial.print("Distance: ");
  Serial.println(distance);
  delay(500);
}`,
  },
];

export type FirmwareValue = number | boolean | string | { functionName: string } | undefined;
export interface FirmwareEvent { timeMs: number; type: string; message: string }
export interface FirmwareSnapshot {
  timeMs: number;
  digital: Record<string, number>;
  pwm: Record<string, number>;
  analogInputs: Record<string, number>;
  modes: Record<string, string>;
  variables: Record<string, FirmwareValue>;
  serial: string;
  serialLines: string[];
  events: FirmwareEvent[];
  interruptCount: number;
  baud: number;
  error: string | null;
}

interface Token { kind: 'number' | 'string' | 'identifier' | 'operator' | 'eof'; value: string }
type Expr =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'identifier'; name: string }
  | { kind: 'binary'; operator: string; left: Expr; right: Expr }
  | { kind: 'unary'; operator: string; value: Expr }
  | { kind: 'call'; callee: Expr; args: Expr[] }
  | { kind: 'member'; object: Expr; property: string }
  | { kind: 'assignment'; operator: string; target: Expr; value: Expr }
  | { kind: 'update'; operator: string; target: Expr; prefix: boolean };
type Stmt =
  | { kind: 'block'; body: Stmt[] }
  | { kind: 'expr'; expression: Expr }
  | { kind: 'declaration'; declarations: { name: string; value?: Expr }[] }
  | { kind: 'if'; condition: Expr; then: Stmt; otherwise?: Stmt }
  | { kind: 'while'; condition: Expr; body: Stmt }
  | { kind: 'for'; init?: Stmt; condition?: Expr; update?: Expr; body: Stmt }
  | { kind: 'return'; value?: Expr };
interface FirmwareFunction { name: string; params: string[]; body: Stmt }

const OPERATORS = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '++', '--', '(', ')', '{', '}', ';', ',', '.', '=', '+', '-', '*', '/', '%', '<', '>', '!', '[', ']'];

function lex(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === '/' && source[index + 1] === '/') {
      index += 2;
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      if (end < 0) throw new Error('Unclosed block comment.');
      index = end + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      const quote = char;
      let value = '';
      index += 1;
      let closed = false;
      while (index < source.length) {
        const current = source[index++];
        if (current === quote) { closed = true; break; }
        if (current === '\\' && index < source.length) {
          const escaped = source[index++];
          value += escaped === 'n' ? '\n' : escaped === 't' ? '\t' : escaped;
        } else value += current;
      }
      if (!closed) throw new Error('Unclosed string literal.');
      tokens.push({ kind: 'string', value });
      continue;
    }
    const number = source.slice(index).match(/^(?:0x[0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/);
    if (number) {
      tokens.push({ kind: 'number', value: number[0] });
      index += number[0].length;
      continue;
    }
    const identifier = source.slice(index).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (identifier) {
      tokens.push({ kind: 'identifier', value: identifier[0] });
      index += identifier[0].length;
      continue;
    }
    const operator = OPERATORS.find((candidate) => source.startsWith(candidate, index));
    if (operator) {
      tokens.push({ kind: 'operator', value: operator });
      index += operator.length;
      continue;
    }
    throw new Error(`Unexpected character “${char}” at offset ${index}.`);
  }
  tokens.push({ kind: 'eof', value: '' });
  return tokens;
}

class Parser {
  private tokens: Token[];
  private index = 0;
  readonly functions = new Map<string, FirmwareFunction>();
  readonly globals: { name: string; value?: Expr }[] = [];

  constructor(source: string) { this.tokens = lex(source); }
  private peek(offset = 0): Token { return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)]; }
  private take(): Token { return this.tokens[this.index++]; }
  private is(value: string): boolean { return this.peek().value === value; }
  private accept(value: string): boolean { if (!this.is(value)) return false; this.index += 1; return true; }
  private expect(value: string): Token {
    if (!this.is(value)) throw new Error(`Expected “${value}” near token ${this.index + 1}, found “${this.peek().value || 'end of file'}”.`);
    return this.take();
  }
  private identifier(): string {
    const token = this.take();
    if (token.kind !== 'identifier') throw new Error(`Expected an identifier near token ${this.index}.`);
    return token.value;
  }

  parse(): void {
    while (this.peek().kind !== 'eof') {
      if (this.is(';')) { this.take(); continue; }
      const start = this.index;
      const saved = this.index;
      // Top-level typed declarations can be variables or function definitions.
      if (['const', 'static'].includes(this.peek().value)) this.take();
      if (['void', 'int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned'].includes(this.peek().value)) {
        this.take();
        if (['unsigned', 'long'].includes(this.tokens[start]?.value ?? '') && this.is('long')) this.take();
        const name = this.peek().value;
        if (this.peek(1).value === '(') {
          this.index = saved;
          this.parseFunction();
          continue;
        }
      }
      this.index = saved;
      this.parseGlobalDeclaration();
      if (this.index === start) throw new Error(`Could not parse token ${start + 1}.`);
    }
  }

  private parseFunction(): FirmwareFunction {
    // Return type and optional qualifiers.
    while (['void', 'int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned', 'static', 'const'].includes(this.peek().value)) this.take();
    const name = this.identifier();
    this.expect('(');
    const params: string[] = [];
    if (!this.is(')')) {
      do {
        while (['int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned', 'const'].includes(this.peek().value)) this.take();
        params.push(this.identifier());
      } while (this.accept(','));
    }
    this.expect(')');
    const body = this.parseBlock();
    const fn = { name, params, body };
    this.functions.set(name, fn);
    return fn;
  }

  private parseGlobalDeclaration(): void {
    while (['const', 'static', 'int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned'].includes(this.peek().value)) this.take();
    const declarations: { name: string; value?: Expr }[] = [];
    do {
      const name = this.identifier();
      const value = this.accept('=') ? this.parseExpression() : undefined;
      declarations.push(value ? { name, value } : { name });
    } while (this.accept(','));
    this.expect(';');
    this.globals.push(...declarations);
  }

  private parseBlock(): Stmt {
    this.expect('{');
    const body: Stmt[] = [];
    while (!this.is('}')) {
      if (this.peek().kind === 'eof') throw new Error(`Unclosed block for ${this.peek().value || 'function'}.`);
      body.push(this.parseStatement());
    }
    this.expect('}');
    return { kind: 'block', body };
  }

  private parseStatement(): Stmt {
    if (this.is('{')) return this.parseBlock();
    if (this.accept(';')) return { kind: 'block', body: [] };
    if (this.accept('if')) {
      this.expect('(');
      const condition = this.parseExpression();
      this.expect(')');
      const then = this.parseStatement();
      const otherwise = this.accept('else') ? this.parseStatement() : undefined;
      return { kind: 'if', condition, then, otherwise };
    }
    if (this.accept('while')) {
      this.expect('(');
      const condition = this.parseExpression();
      this.expect(')');
      return { kind: 'while', condition, body: this.parseStatement() };
    }
    if (this.accept('for')) {
      this.expect('(');
      let init: Stmt | undefined;
      if (!this.is(';')) {
        if (['int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned', 'const'].includes(this.peek().value)) {
          while (['int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned', 'const'].includes(this.peek().value)) this.take();
          const declarations: { name: string; value?: Expr }[] = [];
          do {
            const name = this.identifier();
            declarations.push(this.accept('=') ? { name, value: this.parseExpression() } : { name });
          } while (this.accept(','));
          init = { kind: 'declaration', declarations };
        } else init = { kind: 'expr', expression: this.parseExpression() };
      }
      this.expect(';');
      const condition = this.is(';') ? undefined : this.parseExpression();
      this.expect(';');
      const update = this.is(')') ? undefined : this.parseExpression();
      this.expect(')');
      return { kind: 'for', init, condition, update, body: this.parseStatement() };
    }
    if (this.accept('return')) {
      const value = this.is(';') ? undefined : this.parseExpression();
      this.expect(';');
      return { kind: 'return', value };
    }
    if (['int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned', 'const', 'static'].includes(this.peek().value)) {
      while (['int', 'float', 'double', 'boolean', 'char', 'String', 'long', 'unsigned', 'const', 'static'].includes(this.peek().value)) this.take();
      const declarations: { name: string; value?: Expr }[] = [];
      do {
        const name = this.identifier();
        declarations.push(this.accept('=') ? { name, value: this.parseExpression() } : { name });
      } while (this.accept(','));
      this.expect(';');
      return { kind: 'declaration', declarations };
    }
    const expression = this.parseExpression();
    this.expect(';');
    return { kind: 'expr', expression };
  }

  private parseExpression(): Expr { return this.parseAssignment(); }
  private parseAssignment(): Expr {
    const target = this.parseBinary(0);
    if (['=', '+=', '-=', '*=', '/='].includes(this.peek().value)) {
      const operator = this.take().value;
      return { kind: 'assignment', operator, target, value: this.parseAssignment() };
    }
    return target;
  }
  private precedence(operator: string): number {
    return ({ '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 } as Record<string, number>)[operator] ?? 0;
  }
  private parseBinary(minimum: number): Expr {
    let left = this.parseUnary();
    while (this.precedence(this.peek().value) >= minimum && this.precedence(this.peek().value) > 0) {
      const operator = this.take().value;
      const right = this.parseBinary(this.precedence(operator) + 1);
      left = { kind: 'binary', operator, left, right };
    }
    return left;
  }
  private parseUnary(): Expr {
    if (['!', '-', '+', '++', '--'].includes(this.peek().value)) {
      const operator = this.take().value;
      return { kind: 'unary', operator, value: this.parseUnary() };
    }
    return this.parsePostfix();
  }
  private parsePostfix(): Expr {
    let expression = this.parsePrimary();
    while (true) {
      if (this.accept('.')) expression = { kind: 'member', object: expression, property: this.identifier() };
      else if (this.accept('(')) {
        const args: Expr[] = [];
        if (!this.is(')')) do { args.push(this.parseExpression()); } while (this.accept(','));
        this.expect(')');
        expression = { kind: 'call', callee: expression, args };
      } else if (this.is('++') || this.is('--')) {
        const operator = this.take().value;
        expression = { kind: 'update', operator, target: expression, prefix: false };
      } else break;
    }
    return expression;
  }
  private parsePrimary(): Expr {
    const token = this.take();
    if (token.kind === 'number') return { kind: 'number', value: Number(token.value) };
    if (token.kind === 'string') return { kind: 'string', value: token.value };
    if (token.value === '(') {
      const expression = this.parseExpression();
      this.expect(')');
      return expression;
    }
    if (token.kind === 'identifier') return { kind: 'identifier', name: token.value };
    throw new Error(`Expected an expression near token ${this.index}.`);
  }
}

class ReturnSignal { constructor(readonly value: FirmwareValue) {} }
class FirmwareRuntimeError extends Error {}

const CONSTANTS: Record<string, FirmwareValue> = {
  HIGH: 1, LOW: 0, OUTPUT: 'OUTPUT', INPUT: 'INPUT', INPUT_PULLUP: 'INPUT_PULLUP',
  RISING: 'RISING', FALLING: 'FALLING', CHANGE: 'CHANGE',
  A0: 'A0', A1: 'A1', A2: 'A2', A3: 'A3', A4: 'A4', A5: 'A5',
  true: true, false: false,
};

function numeric(value: FirmwareValue, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return fallback;
}
function text(value: FirmwareValue): string {
  if (value === undefined) return 'undefined';
  if (typeof value === 'object') return value.functionName;
  return String(value);
}
function bool(value: FirmwareValue): boolean { return numeric(value) !== 0; }
function serialValue(value: FirmwareValue): string {
  return typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(2) : text(value);
}

/** A small, deterministic interpreter for the documented Arduino-like subset. */
export class FirmwareMachine {
  readonly code: string;
  environment: EnvironmentalState;
  private parser: Parser;
  private scopes: Record<string, FirmwareValue>[] = [{}];
  private digital: Record<string, number> = {};
  private pwm: Record<string, number> = {};
  private modes: Record<string, string> = {};
  private analogOverrides: Record<string, number> = {};
  private serial = '';
  private events: FirmwareEvent[] = [];
  private timeMs = 0;
  private baud = 0;
  private interruptCount = 0;
  private interrupts = new Map<string, { functionName: string; mode: string }>();
  private operations = 0;
  private callDepth = 0;
  private started = false;
  private lastError: string | null = null;
  private profile: BoardProfile;

  constructor(code: string, environment: EnvironmentalState = DEFAULT_ENVIRONMENT, profile: BoardProfile = BOARD_PROFILES.uno) {
    this.code = code;
    this.environment = { ...environment };
    this.profile = profile;
    this.parser = new Parser(code);
    this.parser.parse();
  }

  runSetup(): FirmwareSnapshot {
    try {
      this.operations = 0;
      for (const declaration of this.parser.globals) this.declare(declaration.name, declaration.value ? this.evaluate(declaration.value) : 0);
      const setup = this.parser.functions.get('setup');
      if (!setup) throw new FirmwareRuntimeError('Define void setup() before running firmware.');
      this.executeStatement(setup.body);
      this.started = true;
      this.event('setup', 'setup() completed');
      return this.snapshot();
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      return this.snapshot();
    }
  }

  stepLoop(): FirmwareSnapshot {
    if (!this.started || this.lastError) return this.snapshot();
    try {
      this.operations = 0;
      const loop = this.parser.functions.get('loop');
      if (!loop) throw new FirmwareRuntimeError('Define void loop() before running firmware.');
      this.executeStatement(loop.body);
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
    }
    return this.snapshot();
  }

  setEnvironmental(patch: Partial<EnvironmentalState>): FirmwareSnapshot {
    this.environment = { ...this.environment, ...patch };
    const motionPin = this.environment.motion ? 1 : 0;
    this.setDigitalInput(this.profile.motionPin, motionPin, true);
    return this.snapshot();
  }

  setAnalogInput(pin: string, value: number): void {
    const normalized = pin.toUpperCase();
    if (!boardSupportsPin(this.profile, normalized, 'analog')) throw new FirmwareRuntimeError(`Pin ${normalized} is not supported by the ${this.profile.name} behavioral analog map.`);
    const maximum = 2 ** this.profile.adcBits - 1;
    this.analogOverrides[normalized] = Number.isFinite(value) ? Math.max(0, Math.min(maximum, value)) : 0;
  }

  clearSerial(): void { this.serial = ''; }

  snapshot(): FirmwareSnapshot {
    const variables: Record<string, FirmwareValue> = {};
    this.scopes.forEach((scope) => Object.assign(variables, scope));
    return {
      timeMs: this.timeMs,
      digital: { ...this.digital },
      pwm: { ...this.pwm },
      analogInputs: { ...this.analogOverrides },
      modes: { ...this.modes },
      variables,
      serial: this.serial,
      serialLines: this.serial.split('\n').filter((line, index, all) => line.length > 0 || index < all.length - 1).slice(-100),
      events: this.events.slice(-100),
      interruptCount: this.interruptCount,
      baud: this.baud,
      error: this.lastError,
    };
  }

  private normalizePin(value: FirmwareValue, kind: 'digital' | 'analog' | 'pwm' | 'interrupt' = 'digital'): string {
    let pin: string;
    if (typeof value === 'string') {
      const raw = value.toUpperCase();
      pin = this.profile.pinAliases?.[raw] ?? raw;
    } else {
      const numericPin = Math.trunc(numeric(value));
      const raw = String(numericPin);
      const base = this.profile.analogAliasBase;
      if (this.profile.pinAliases?.[raw]) pin = this.profile.pinAliases[raw];
      else if (kind === 'analog' && numericPin >= 0 && numericPin < this.profile.analogPins.length) pin = `A${numericPin}`;
      else pin = kind === 'analog' && base !== null && numericPin >= base && numericPin < base + this.profile.analogPins.length ? `A${numericPin - base}` : raw;
    }
    if (!boardSupportsPin(this.profile, pin, kind)) throw new FirmwareRuntimeError(`Pin ${pin} is not supported by the ${this.profile.name} behavioral ${kind} map.`);
    return pin;
  }

  private event(type: string, message: string): void {
    this.events.push({ timeMs: this.timeMs, type, message });
    if (this.events.length > 200) this.events.shift();
  }
  private tick(): void {
    this.operations += 1;
    if (this.operations > 20000) throw new FirmwareRuntimeError('Runtime instruction limit reached. Add delay() or simplify the loop.');
    if (this.callDepth > 20) throw new FirmwareRuntimeError('Function call limit reached.');
  }
  private declare(name: string, value: FirmwareValue): void { this.scopes.at(-1)![name] = value; }
  private lookup(name: string): FirmwareValue {
    for (let index = this.scopes.length - 1; index >= 0; index -= 1) if (name in this.scopes[index]) return this.scopes[index][name];
    if (name in CONSTANTS) return CONSTANTS[name];
    const constant = name.toUpperCase();
    if (/^A\d+$/.test(constant)) {
      if (this.profile.analogPins.includes(constant)) return constant;
      throw new FirmwareRuntimeError(`Pin ${constant} is not supported by the ${this.profile.name} behavioral analog map.`);
    }
    if (this.profile.digitalPins.includes(constant) || this.profile.pinAliases?.[constant]) return this.profile.pinAliases?.[constant] ?? constant;
    if (this.parser.functions.has(name)) return { functionName: name };
    throw new FirmwareRuntimeError(`Unknown identifier “${name}”.`);
  }
  private assign(target: Expr, value: FirmwareValue): void {
    if (target.kind !== 'identifier') throw new FirmwareRuntimeError('Only named variables can be assigned.');
    for (let index = this.scopes.length - 1; index >= 0; index -= 1) {
      if (target.name in this.scopes[index]) { this.scopes[index][target.name] = value; return; }
    }
    this.scopes.at(-1)![target.name] = value;
  }

  private evaluate(expression: Expr): FirmwareValue {
    this.tick();
    switch (expression.kind) {
      case 'number': case 'string': return expression.value;
      case 'identifier': return this.lookup(expression.name);
      case 'unary': {
        const value = this.evaluate(expression.value);
        if (expression.operator === '!') return !bool(value);
        if (expression.operator === '-') return -numeric(value);
        if (expression.operator === '+') return numeric(value);
        if (expression.operator === '++' || expression.operator === '--') {
          const next = numeric(value) + (expression.operator === '++' ? 1 : -1);
          this.assign(expression.value, next);
          return next;
        }
        return value;
      }
      case 'binary': {
        const left = this.evaluate(expression.left);
        const right = this.evaluate(expression.right);
        switch (expression.operator) {
          case '&&': return bool(left) && bool(right);
          case '||': return bool(left) || bool(right);
          case '==': case '===': return left === right || numeric(left) === numeric(right) && typeof left !== 'string' && typeof right !== 'string';
          case '!=': case '!==': return !(left === right || numeric(left) === numeric(right) && typeof left !== 'string' && typeof right !== 'string');
          case '+': return typeof left === 'string' || typeof right === 'string' ? text(left) + text(right) : numeric(left) + numeric(right);
          case '-': return numeric(left) - numeric(right);
          case '*': return numeric(left) * numeric(right);
          case '/': return numeric(left) / numeric(right);
          case '%': return numeric(left) % numeric(right);
          case '<': return numeric(left) < numeric(right);
          case '>': return numeric(left) > numeric(right);
          case '<=': return numeric(left) <= numeric(right);
          case '>=': return numeric(left) >= numeric(right);
          default: throw new FirmwareRuntimeError(`Unsupported operator ${expression.operator}.`);
        }
      }
      case 'assignment': {
        const value = this.evaluate(expression.value);
        if (expression.operator === '=') { this.assign(expression.target, value); return value; }
        const previous = this.evaluate(expression.target);
        const next = expression.operator === '+=' ? numeric(previous) + numeric(value) : expression.operator === '-=' ? numeric(previous) - numeric(value) : expression.operator === '*=' ? numeric(previous) * numeric(value) : numeric(previous) / numeric(value);
        this.assign(expression.target, next);
        return next;
      }
      case 'update': {
        const previous = numeric(this.evaluate(expression.target));
        const next = previous + (expression.operator === '++' ? 1 : -1);
        this.assign(expression.target, next);
        return expression.prefix ? next : previous;
      }
      case 'member': throw new FirmwareRuntimeError(`“${expression.property}” is only available as a peripheral method call.`);
      case 'call': return this.evaluateCall(expression);
    }
  }

  private evaluateCall(expression: Extract<Expr, { kind: 'call' }>): FirmwareValue {
    this.tick();
    const callee = expression.callee;
    const args = expression.args.map((arg) => this.evaluate(arg));
    if (callee.kind === 'member' && callee.object.kind === 'identifier') {
      const namespace = callee.object.name;
      const method = callee.property;
      if (namespace === 'Serial') return this.serialMethod(method, args);
      if (namespace === 'Wire') return this.wireMethod(method, args);
      if (namespace === 'SPI') return this.spiMethod(method, args);
    }
    if (callee.kind !== 'identifier') throw new FirmwareRuntimeError('Unsupported function call.');
    const name = callee.name;
    const fn = this.parser.functions.get(name);
    if (fn) return this.callFunction(fn, args);
    switch (name) {
      case 'pinMode': {
        const pin = this.normalizePin(args[0]);
        this.modes[pin] = text(args[1]).toUpperCase();
        this.event('gpio', `${pin} mode ${this.modes[pin]}`);
        return undefined;
      }
      case 'digitalWrite': {
        const pin = this.normalizePin(args[0]);
        this.setDigitalOutput(pin, numeric(args[1]) ? 1 : 0);
        return undefined;
      }
      case 'digitalRead': return this.digital[this.normalizePin(args[0])] ?? 0;
      case 'analogWrite': {
        const pin = this.normalizePin(args[0], 'pwm');
        const value = Math.max(0, Math.min(255, Math.trunc(numeric(args[1]))));
        this.pwm[pin] = value;
        this.setDigitalOutput(pin, value >= 128 ? 1 : 0);
        this.event('pwm', `${pin} duty ${value}/255`);
        return undefined;
      }
      case 'analogRead': return this.readAnalog(this.normalizePin(args[0], 'analog'));
      case 'delay': {
        const milliseconds = Math.max(0, Math.min(60000, numeric(args[0])));
        this.timeMs += milliseconds;
        this.event('timer', `delay(${milliseconds} ms)`);
        return undefined;
      }
      case 'millis': return this.timeMs;
      case 'digitalPinToInterrupt': return this.normalizePin(args[0], 'interrupt');
      case 'attachInterrupt': {
        const pin = this.normalizePin(args[0], 'interrupt');
        const fn = args[1];
        if (!fn || typeof fn !== 'object' || !('functionName' in fn)) throw new FirmwareRuntimeError('attachInterrupt needs a named function.');
        this.interrupts.set(pin, { functionName: fn.functionName, mode: text(args[2]).toUpperCase() });
        this.event('interrupt', `${pin} attached to ${fn.functionName}`);
        return undefined;
      }
      case 'detachInterrupt': this.interrupts.delete(this.normalizePin(args[0], 'interrupt')); return undefined;
      case 'map': {
        const [value, fromLow, fromHigh, toLow, toHigh] = args.map((arg) => numeric(arg));
        if (fromHigh === fromLow) return toLow;
        return Math.trunc((numeric(value) - fromLow) * (toHigh - toLow) / (fromHigh - fromLow) + toLow);
      }
      case 'constrain': return Math.max(numeric(args[1]), Math.min(numeric(args[2]), numeric(args[0])));
      case 'min': return Math.min(...args.map((arg) => numeric(arg)));
      case 'max': return Math.max(...args.map((arg) => numeric(arg)));
      case 'abs': return Math.abs(numeric(args[0]));
      case 'sqrt': return Math.sqrt(Math.max(0, numeric(args[0])));
      case 'pow': return numeric(args[0]) ** numeric(args[1]);
      case 'tone': this.event('audio', `tone ${this.normalizePin(args[0])} at ${numeric(args[1])} Hz`); return undefined;
      case 'noTone': this.event('audio', `tone stopped on ${this.normalizePin(args[0])}`); return undefined;
      default: throw new FirmwareRuntimeError(`Unsupported function “${name}”. See the firmware capability list.`);
    }
  }

  private serialMethod(method: string, args: FirmwareValue[]): FirmwareValue {
    if (method === 'begin') { this.baud = numeric(args[0], 9600); this.event('serial', `Serial.begin(${this.baud})`); return undefined; }
    if (method === 'print' || method === 'println') {
      const value = args.length ? args.map(serialValue).join(' ') : '';
      this.serial += value + (method === 'println' ? '\n' : '');
      if (this.serial.length > 20000) this.serial = this.serial.slice(-20000);
      return undefined;
    }
    if (method === 'flush') return undefined;
    if (method === 'available') return 0;
    throw new FirmwareRuntimeError(`Unsupported Serial.${method}().`);
  }
  private wireMethod(method: string, args: FirmwareValue[]): FirmwareValue {
    if (['begin', 'beginTransmission', 'write', 'endTransmission', 'requestFrom', 'available', 'read'].includes(method)) {
      this.event('i2c', `Wire.${method}${args.length ? `(${args.map(text).join(', ')})` : ''}`);
      if (method === 'endTransmission') return 0;
      if (method === 'available' || method === 'read') return method === 'available' ? 0 : -1;
      return method === 'requestFrom' ? 0 : undefined;
    }
    throw new FirmwareRuntimeError(`Unsupported Wire.${method}().`);
  }
  private spiMethod(method: string, args: FirmwareValue[]): FirmwareValue {
    if (['begin', 'beginTransaction', 'endTransaction', 'transfer', 'setClockDivider', 'setDataMode'].includes(method)) {
      this.event('spi', `SPI.${method}${args.length ? `(${args.map(text).join(', ')})` : ''}`);
      return method === 'transfer' ? 0 : undefined;
    }
    throw new FirmwareRuntimeError(`Unsupported SPI.${method}().`);
  }

  private readAnalog(pin: string): number {
    const normalized = pin.toUpperCase();
    const maximum = 2 ** this.profile.adcBits - 1;
    if (this.analogOverrides[normalized] !== undefined) return this.analogOverrides[normalized];
    const env = this.environment;
    const channels: { pin: string; value: (state: EnvironmentalState) => number; fullScale: number }[] = [
      { pin: this.profile.environmentalPins.distance, value: (state) => state.distanceCm, fullScale: 100 },
      { pin: this.profile.environmentalPins.temperature, value: (state) => state.temperatureC, fullScale: 125 },
      { pin: this.profile.environmentalPins.humidity, value: (state) => state.humidityPct, fullScale: 100 },
      { pin: this.profile.environmentalPins.light, value: (state) => state.lightLux, fullScale: 1000 },
      { pin: this.profile.environmentalPins.load, value: (state) => state.loadKg, fullScale: 1 },
      { pin: this.profile.environmentalPins.motion, value: (state) => state.motion ? 1 : 0, fullScale: 1 },
    ];
    // Where a small ESP8266 profile deliberately shares A0, distance is the
    // single demonstrated channel; the other aliases are not independent ADCs.
    const channel = channels.find((candidate) => candidate.pin === normalized);
    if (!channel) return 0;
    const fraction = Math.max(0, Math.min(1, channel.value(env) / channel.fullScale));
    return Math.round(fraction * maximum);
  }

  private setDigitalOutput(pin: string, value: number): void {
    const previous = this.digital[pin] ?? 0;
    this.digital[pin] = value;
    if (previous !== value) this.event('gpio', `${pin} → ${value ? 'HIGH' : 'LOW'}`);
    this.triggerInterrupt(pin, previous, value);
  }
  private setDigitalInput(pin: string, value: number, force = false): void {
    const normalized = pin.toUpperCase();
    const previous = this.digital[normalized] ?? 0;
    if (!force && this.modes[normalized] === 'OUTPUT') return;
    this.digital[normalized] = value;
    if (previous !== value) this.triggerInterrupt(normalized, previous, value);
  }
  private triggerInterrupt(pin: string, previous: number, current: number): void {
    const interrupt = this.interrupts.get(pin);
    if (!interrupt || previous === current) return;
    const mode = interrupt.mode;
    if (mode === 'RISING' && current !== 1) return;
    if (mode === 'FALLING' && current !== 0) return;
    const fn = this.parser.functions.get(interrupt.functionName);
    if (!fn) return;
    this.interruptCount += 1;
    this.event('interrupt', `${pin} ${mode} → ${interrupt.functionName}()`);
    this.callFunction(fn, []);
  }
  private callFunction(fn: FirmwareFunction, args: FirmwareValue[]): FirmwareValue {
    this.tick();
    this.callDepth += 1;
    this.scopes.push(Object.fromEntries(fn.params.map((name, index) => [name, args[index]])));
    try {
      this.executeStatement(fn.body);
      return undefined;
    } catch (error) {
      if (error instanceof ReturnSignal) return error.value;
      throw error;
    } finally {
      this.scopes.pop();
      this.callDepth -= 1;
    }
  }

  private executeStatement(statement: Stmt): void {
    this.tick();
    switch (statement.kind) {
      case 'block': for (const child of statement.body) this.executeStatement(child); return;
      case 'expr': this.evaluate(statement.expression); return;
      case 'declaration': statement.declarations.forEach((declaration) => this.declare(declaration.name, declaration.value ? this.evaluate(declaration.value) : 0)); return;
      case 'if': if (bool(this.evaluate(statement.condition))) this.executeStatement(statement.then); else if (statement.otherwise) this.executeStatement(statement.otherwise); return;
      case 'while': {
        let iterations = 0;
        while (bool(this.evaluate(statement.condition))) {
          if (++iterations > 10000) throw new FirmwareRuntimeError('While-loop iteration limit reached.');
          this.executeStatement(statement.body);
        }
        return;
      }
      case 'for': {
        this.scopes.push({});
        if (statement.init) this.executeStatement(statement.init);
        let iterations = 0;
        try {
          while (!statement.condition || bool(this.evaluate(statement.condition))) {
            if (++iterations > 10000) throw new FirmwareRuntimeError('For-loop iteration limit reached.');
            this.executeStatement(statement.body);
            if (statement.update) this.evaluate(statement.update);
          }
        } finally { this.scopes.pop(); }
        return;
      }
      case 'return': throw new ReturnSignal(statement.value ? this.evaluate(statement.value) : undefined);
    }
  }
}

export function runFirmwareSample(code: string, environment: EnvironmentalState = DEFAULT_ENVIRONMENT, loops = 1, profile: BoardProfile = BOARD_PROFILES.uno): FirmwareSnapshot {
  const machine = new FirmwareMachine(code, environment, profile);
  let snapshot = machine.runSetup();
  for (let index = 0; index < loops && !snapshot.error; index += 1) snapshot = machine.stepLoop();
  return snapshot;
}

export const FIRMWARE_CAPABILITIES = [
  'Restricted C-like setup/loop interpreter; not AVR, ARM, or ESP32 binary emulation',
  'Digital input/output, INPUT_PULLUP, analogRead, analogWrite PWM (0–255)',
  'delay/millis, arithmetic, variables, if/else, for/while, user functions',
  'Serial.print/println/begin, attachInterrupt/detachInterrupt, digitalPinToInterrupt',
  'Behavioral Wire and SPI method traces; no physical bus arbitration or device data',
  'Environmental inputs are user-controlled educational values, not calibrated sensors',
];

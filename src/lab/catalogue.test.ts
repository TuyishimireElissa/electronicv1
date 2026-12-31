import { describe, expect, it } from 'vitest';
import { CATALOGUE, PROFESSIONAL_PATHWAYS, catalogueCounts } from './catalogue';

describe('professional laboratory catalogue', () => {
  it('has unique entries and twelve academy pathways', () => {
    expect(CATALOGUE).toHaveLength(111);
    expect(new Set(CATALOGUE.map((entry) => entry.id)).size).toBe(CATALOGUE.length);
    expect(PROFESSIONAL_PATHWAYS).toHaveLength(12);
    expect(catalogueCounts()).toEqual({ functional: 8, behavioral: 50, planned: 53 });
  });

  it('contains every priority breadboard, tool, component, and embedded item', () => {
    const ids = new Set(CATALOGUE.map((entry) => entry.id));
    const required = [
      'breadboard-830', 'breadboard-400', 'dt830b-meter', 'logic-24mhz-8ch', 'esd15-tweezers',
      'soldering-iron', 'solder-wire-08', 'desoldering-pump', 'kada-878d', 'station-8586',
      'esd-mat-strap', 'heat-resistant-mat', 'fume-extractor', 'inspection-microscope',
      'screwdriver-31', 'screwdriver-115', 'helping-hands', 'sn74ls00n', 'cd4049', '2n2222a',
      '2n3904', 'tip122', 'irf3710', '7809-regulator', 'l7805-regulator', 'zener-5v1',
      'capacitor-100u-16v', 'ldr-5528', 'buzzer-5v', 'push-buttons', 'magnet-wire', 'heat-shrink',
      'arduino-uno-r3', 'arduino-nano', 'arduino-mega-2560', 'arduino-leonardo', 'arduino-micro',
      'arduino-starter-kit', 'arduino-30-experiments', 'arduino-tinyml', 'esp32-devkit', 'wemos-d1-esp8266',
      'nodemcu-v3', 'cp2102-module', 'atmega328p-pu', 'arduino-ethernet-shield', 'arduino-usb-host-shield', 'mcp2515-can',
    ];
    required.forEach((id) => expect(ids.has(id), `missing catalogue entry ${id}`).toBe(true));
  });

  it('contains every requested sensor, power, computer, network, and instrument entry', () => {
    const ids = new Set(CATALOGUE.map((entry) => entry.id));
    const required = [
      'hc-sr04', 'hc-sr501', 'barometric-pressure', 'dht11', 'ds3231-rtc', 'i2c-lcd-16x2', 'oled-1-3',
      'tm1637-display', 'keypad-4x5', 'rfid-1356', 'sim800l-gsm', 'micro-sd-module', 'load-cell-hx711',
      'l298n-driver', 'dc-motor-3v', 'mg995-servo', 'dc-motor-24v', 'robot-chassis-4wd', 'robot-chassis-2wd', 'sensor-kit-37',
      'dc-adapter-12v2a', 'buck-converter', 'xl6009-boost', 'battery-holder-8aa', 'tp4056-charger', 'battery-holder-18650', 'isolated-bench-supply',
      'desktop-motherboard', 'cpu', 'cpu-cooler', 'ram', 'ssd', 'psu-training-model', 'pc-case', 'motherboard-mounting',
      'computer-cables', 'graphics-card', 'server-hardware', 'server-racks', 'rack-accessories', 'pc-psu-tester',
      'pc-assembly-compatibility', 'rj45-continuity-repair',
      'rj45-crimping-tool', 'network-cable-tester', 'punch-down-tool', 'ethernet-training-cables', 'rj45-connectors', 'managed-network-switch', 'router-hardware',
      'instrument-dmm', 'instrument-scope', 'instrument-generator', 'instrument-logic', 'instrument-power', 'instrument-microscope', 'instrument-tester',
    ];
    required.forEach((id) => expect(ids.has(id), `missing catalogue entry ${id}`).toBe(true));
  });

  it('marks implemented board profiles and drills behavioral with references', () => {
    const byId = new Map(CATALOGUE.map((entry) => [entry.id, entry]));
    for (const id of ['arduino-uno-r3', 'arduino-nano', 'arduino-mega-2560', 'arduino-leonardo', 'arduino-micro', 'esp32-devkit', 'wemos-d1-esp8266', 'nodemcu-v3']) {
      expect(byId.get(id)?.status).toBe('behavioral');
      expect(byId.get(id)?.modelReference).toMatch(/https?:\/\//);
    }
    for (const id of ['pc-assembly-compatibility', 'rj45-continuity-repair', 'buck-converter', 'xl6009-boost']) expect(byId.get(id)?.status).toBe('behavioral');
    expect(byId.get('mg995-servo')?.status).toBe('planned');
    expect(byId.get('logic-24mhz-8ch')?.simulationLimitations).toMatch(/24 MHz.*not a validated/);
    for (const id of ['kada-878d', 'station-8586', 'inspection-microscope']) {
      expect(byId.get(id)?.status).toBe('behavioral');
      expect(byId.get(id)?.verification).toMatch(/thermal/);
      expect(byId.get(id)?.simulationLimitations).toMatch(/manufacturer|physical|optical/i);
    }
    expect(byId.get('instrument-microscope')?.status).toBe('behavioral');
    expect(byId.get('network-cable-tester')?.status).toBe('behavioral');
    expect(byId.get('network-cable-tester')?.verification).toMatch(/cableTester\.test\.ts/);
    expect(byId.get('instrument-microscope')?.verification).toMatch(/microscope\.test\.ts/);
    expect(byId.get('instrument-microscope')?.simulationLimitations).toMatch(/no calibrated|not calibrated|calibrated/i);
  });

  it('keeps exact component variants in their own catalogue category', () => {
    const components = CATALOGUE.filter((entry) => entry.category === 'components');
    expect(components).toHaveLength(17);
    // Only the transistor, MOSFET, and push-button entries used by the switching drill are behavioral; the other 13 stay planned.
    const behavioral = components.filter((entry) => entry.status !== 'planned').map((entry) => entry.id).sort();
    expect(behavioral).toEqual(['2n2222a', '2n3904', 'irf3710', 'push-buttons']);
    expect(components.filter((entry) => entry.status === 'planned')).toHaveLength(13);
    expect(CATALOGUE.filter((entry) => entry.category === 'breadboards').map((entry) => entry.id)).toEqual(['breadboard-830', 'breadboard-400', 'mb102-power-module', 'jumper-mm', 'jumper-mf']);
  });

  it('does not label planned catalogue entries as functional', () => {
    for (const entry of CATALOGUE) {
      if (entry.status === 'planned') expect(entry.simulationLimitations).toMatch(/placeholder|no interactive|Catalogue/);
      expect(entry.modelReference.length).toBeGreaterThan(0);
      expect(entry.verification.length).toBeGreaterThan(0);
      if (entry.status !== 'planned') expect(entry.verification).not.toMatch(/required|no interactive/i);
      expect(entry.model).toMatch(/model/);
      expect(entry.exampleExercises.length).toBeGreaterThan(0);
    }
  });
});

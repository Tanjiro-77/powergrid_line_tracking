import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const cache = new Map();

function loadTs(filePath) {
  const resolved = path.resolve(filePath);
  if (cache.has(resolved)) return cache.get(resolved).exports;

  const source = fs.readFileSync(resolved, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: resolved,
  });

  const mod = { exports: {} };
  cache.set(resolved, mod);

  const localRequire = (spec) => {
    if (spec.startsWith('@/')) {
      const target = path.join(ROOT, spec.slice(2));
      if (fs.existsSync(target + '.ts')) return loadTs(target + '.ts');
      if (fs.existsSync(target + '.tsx')) return loadTs(target + '.tsx');
      if (fs.existsSync(target)) return loadTs(target);
    }
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const target = path.resolve(path.dirname(resolved), spec);
      if (fs.existsSync(target + '.ts')) return loadTs(target + '.ts');
      if (fs.existsSync(target)) return loadTs(target);
    }
    return require(spec);
  };

  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) { ${outputText}\n})`,
    { filename: resolved }
  );
  fn(mod.exports, localRequire, mod, resolved, path.dirname(resolved));
  return mod.exports;
}

const geo = loadTs('src/utils/geo.ts');
const sort = loadTs('src/utils/naturalSort.ts');
const i18n = loadTs('src/constants/i18n.ts');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

test('haversineMeters computes known ~1.11 km per 0.01 deg latitude', () => {
  const d = geo.haversineMeters(
    { latitude: 29.0, longitude: 77.7 },
    { latitude: 29.01, longitude: 77.7 }
  );
  assert.ok(d > 1100 && d < 1125, `Expected ~1112m, got ${d}`);
});

test('bearingDegrees & bearingToCompass map cardinal directions', () => {
  const north = geo.bearingDegrees(
    { latitude: 29.0, longitude: 77.7 },
    { latitude: 29.1, longitude: 77.7 }
  );
  const east = geo.bearingDegrees(
    { latitude: 29.0, longitude: 77.7 },
    { latitude: 29.0, longitude: 77.8 }
  );
  assert.equal(geo.bearingToCompass(north), 'N');
  assert.equal(geo.bearingToCompass(east), 'E');
});

test('estimateFaultLocation interpolates from End-A and End-B cleanly', () => {
  const towers = [
    { id: 't1', lineId: 'l1', seqIndex: 0, name: 'Loc 1', locNo: '1', locNormalized: '1', folder: '', category: 'tower', latitude: 29.0, longitude: 77.0, elevationM: 220, towerType: 'DA', extension: '+0', spanPrevM: null, spanNextM: 1112, cumulativeKm: 0, deviationAngle: '', foundationType: '', crossings: '', substationEnd: '', descriptionClean: '', attributes: [] },
    { id: 't2', lineId: 'l1', seqIndex: 1, name: 'Loc 2', locNo: '2', locNormalized: '2', folder: '', category: 'tower', latitude: 29.01, longitude: 77.0, elevationM: 222, towerType: 'DA', extension: '+0', spanPrevM: 1112, spanNextM: 1112, cumulativeKm: 1.0, deviationAngle: '', foundationType: '', crossings: '', substationEnd: '', descriptionClean: '', attributes: [] },
    { id: 't3', lineId: 'l1', seqIndex: 2, name: 'Loc 3', locNo: '3', locNormalized: '3', folder: '', category: 'tower', latitude: 29.02, longitude: 77.0, elevationM: 224, towerType: 'DB', extension: '+3', spanPrevM: 1112, spanNextM: null, cumulativeKm: 2.0, deviationAngle: '', foundationType: '', crossings: '', substationEnd: '', descriptionClean: '', attributes: [] },
  ];
  const fromA = geo.estimateFaultLocation('l1', 'Test 400kV', towers, 'A', 0.5);
  const fromB = geo.estimateFaultLocation('l1', 'Test 400kV', towers, 'B', 1.5);
  assert.ok(fromA && fromB);
  assert.equal(fromA.fromTower.locNo, '1');
  assert.equal(fromA.toTower.locNo, '2');
  assert.ok(Math.abs(fromA.interpolatedCoord.latitude - fromB.interpolatedCoord.latitude) < 1e-6);

  const clamped = geo.estimateFaultLocation('l1', 'Test 400kV', towers, 'A', 5.0);
  assert.equal(clamped.clamped, true);
});

test('computeTwoEndMismatchKm flags inconsistent TWFL readings', () => {
  assert.equal(geo.computeTwoEndMismatchKm(null, 10, 40), null);
  assert.ok(Math.abs(geo.computeTwoEndMismatchKm(12.2, 27.8, 40) - 0) < 1e-9);
  assert.ok(geo.computeTwoEndMismatchKm(12.0, 29.5, 40) > 1.4);
});

test('buildCorridorPolygonCoords generates a closed buffer band', () => {
  assert.ok(geo.DEFAULT_ROW_WIDTH_M['765kV'] > geo.DEFAULT_ROW_WIDTH_M['400kV']);
  const poly = geo.buildCorridorPolygonCoords(
    [
      { latitude: 29.0, longitude: 77.7 },
      { latitude: 29.01, longitude: 77.7 },
      { latitude: 29.02, longitude: 77.71 },
    ],
    46
  );
  assert.ok(poly.length >= 7);
  assert.equal(poly[0].latitude, poly[poly.length - 1].latitude);
  assert.equal(poly[0].longitude, poly[poly.length - 1].longitude);
});

test('findProximityDuplicates catches towers within 15m and ignores far towers', () => {
  const existing = [
    { latitude: 29.0, longitude: 77.7, locNo: '10/0', lineName: 'Meerut-400kV' },
  ];
  const incoming = [
    { latitude: 29.00005, longitude: 77.7, locNo: '10/0' }, // ~5.5 m away
    { latitude: 29.002, longitude: 77.7, locNo: '11/0' }, // ~222 m away
  ];
  const res = geo.findProximityDuplicates(incoming, existing, 15);
  assert.deepEqual(res.duplicateIndices, [0]);
  assert.equal(res.matches.length, 1);
  assert.ok(res.matches[0].distanceM < 15);
});

test('compareTowerLoc sorts POWERGRID tower numbers naturally', () => {
  const input = ['10/0', '2/0', '1/0', '10/1', '2/1', '12/0'];
  const sorted = [...input].sort((a, b) => sort.compareTowerLoc(a, b));
  assert.deepEqual(sorted, ['1/0', '2/0', '2/1', '10/0', '10/1', '12/0']);
});

test('getUiStrings provides complete keys for en, hinglish, and hi', () => {
  const en = i18n.getUiStrings('en');
  const hg = i18n.getUiStrings('hinglish');
  const hi = i18n.getUiStrings('hi');
  for (const key of Object.keys(en)) {
    assert.ok(typeof en[key] === 'string' && en[key].length > 0, `en.${key}`);
    assert.ok(typeof hg[key] === 'string' && hg[key].length > 0, `hinglish.${key}`);
    assert.ok(typeof hi[key] === 'string' && hi[key].length > 0, `hi.${key}`);
  }
});

console.log(`\nALL ${passed} CORE TESTS PASSED`);

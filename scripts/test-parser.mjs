import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const cache = new Map();

/**
 * Minimal in-memory TS module loader supporting `@/` path aliases so we can
 * execute the exact production parser, geo, naturalSort, and sample modules in Node.
 */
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
      for (const ext of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(target + ext)) return loadTs(target + ext);
      }
      if (fs.existsSync(target)) return loadTs(target);
    }
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(resolved), spec);
      for (const ext of ['.ts', '.tsx', '.js']) {
        if (fs.existsSync(base + ext)) return loadTs(base + ext);
      }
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

const JSZip = require('jszip');
const { compareTowerLoc, normalizeTowerKey } = loadTs('src/utils/naturalSort.ts');
const {
  formatDD,
  formatDMS,
  parseLatLngInput,
  estimateFaultLocation,
  haversineMeters,
  bearingDegrees,
  bearingToCompass,
  polygonAreaSqMeters,
  formatArea,
} = loadTs('src/utils/geo.ts');
const {
  parseKmlColor,
  detectVoltage,
  detectCircuitType,
  extractDescriptionAttributes,
  parseKmlString,
  parseKmlOrKmzFile,
} = loadTs('src/parsers/kmlParser.ts');
const { getSampleLines } = loadTs('src/data/sampleLines.ts');

async function run() {
  // 1. Natural POWERGRID tower sorting
  const unsorted = ['10', '42A', '2', '42/1', '1', 'AP-12', '42/0', 'AP-2'];
  const sorted = [...unsorted].sort(compareTowerLoc);
  assert.deepEqual(sorted, ['1', '2', '10', '42/0', '42/1', '42A', 'AP-2', 'AP-12']);
  assert.equal(normalizeTowerKey('Loc 42/0'), '42/0');
  assert.equal(normalizeTowerKey('Tower T-105'), 'T105');

  // 2. KML aabbggrr color conversion
  const col = parseKmlColor('ff2626dc');
  assert.deepEqual(col, { hex: '#DC2626', alpha: 1 });
  const col400 = parseKmlColor('ffc78402');
  assert.deepEqual(col400, { hex: '#0284C7', alpha: 1 });

  // 3. Voltage & circuit detection
  assert.equal(detectVoltage('±800kV_HVDC_Agra_Champa.kmz').voltageClass, 'HVDC');
  assert.equal(detectVoltage('765kV_SC_Meerut_Bhiwani.kml').voltageClass, '765kV');
  assert.equal(detectCircuitType('400kV D/C Meerut - Muzaffarnagar', '400kV'), 'D/C');
  assert.equal(detectVoltage('220kV LILO Line.kml').voltageClass, '220kV');
  assert.equal(detectCircuitType('220kV LILO Line.kml', '220kV'), 'LILO');
  assert.equal(detectVoltage('132kV_SC_Feeder.kml').voltageClass, '132kV');

  // 4. HTML table cleaning (no raw HTML tags)
  const desc = extractDescriptionAttributes(
    '<table><tr><td>Loc No.</td><td>42/1</td></tr><tr><td>Tower Type</td><td>DB +6</td></tr><tr><td>Crossings</td><td>NH-58 &amp; Railway</td></tr></table>'
  );
  assert.equal(desc.cleanText.includes('<'), false);
  assert.equal(desc.entries.find((e) => e.key === 'Loc No.')?.value, '42/1');
  assert.equal(desc.entries.find((e) => e.key === 'Crossings')?.value, 'NH-58 & Railway');

  // 5. Coordinate DD / DMS / pasted lat,lng
  assert.equal(formatDD(29.074, 77.7224, 4), '29.0740, 77.7224');
  assert.ok(formatDMS(29.074, 77.7224).includes('N'));
  assert.deepEqual(parseLatLngInput('29.0740, 77.7224'), {
    latitude: 29.074,
    longitude: 77.7224,
  });
  assert.equal(parseLatLngInput('not coords'), null);
  assert.ok(
    haversineMeters(
      { latitude: 29.074, longitude: 77.7224 },
      { latitude: 29.0752, longitude: 77.719 }
    ) > 300
  );

  // 6. Sample lines through real parser
  const samples = getSampleLines();
  assert.equal(samples.length, 2);
  assert.equal(samples[0].voltageClass, '765kV');
  assert.equal(samples[0].polygons.length, 1);
  assert.equal(samples[0].detectedColor, '#DC2626');
  assert.ok(samples[0].towers.length >= 14);
  assert.ok(samples[0].totalLengthKm > 5);
  assert.equal(samples[1].voltageClass, '400kV');
  assert.ok(samples[1].towers.length >= 12);

  // 7. Points-only KML triggers sequential fallback polyline & skips invalid coord
  const pointsOnly = `<?xml version="1.0" encoding="UTF-8"?>
  <kml><Document><name>220kV_SC_Test</name>
    <Placemark><name>Loc 10</name><Point><coordinates>77.72,29.02,220</coordinates></Point></Placemark>
    <Placemark><name>Loc 2</name><Point><coordinates>77.71,29.01,220</coordinates></Point></Placemark>
    <Placemark><name>Bad</name><Point><coordinates>999,999</coordinates></Point></Placemark>
  </Document></kml>`;
  const parsedFb = parseKmlString(pointsOnly, '220kV_SC_Test.kml');
  assert.equal(parsedFb.voltageClass, '220kV');
  assert.equal(parsedFb.towers.length, 2);
  assert.equal(parsedFb.towers[0].locNo, '2'); // natural sort puts 2 before 10
  assert.equal(parsedFb.towers[1].locNo, '10');
  assert.equal(parsedFb.usedFallbackPolyline, true);
  assert.equal(parsedFb.polylines.length, 1);
  assert.equal(parsedFb.skippedPlacemarks, 1);

  // 8. KMZ extraction (doc.kml & largest .kml fallback)
  const zipDoc = new JSZip();
  zipDoc.file('doc.kml', pointsOnly);
  const kmzBytes = await zipDoc.generateAsync({ type: 'uint8array' });
  const parsedKmz = await parseKmlOrKmzFile('400kV_DC_Archive.kmz', { bytes: kmzBytes });
  assert.equal(parsedKmz.towers.length, 2);

  // 9. TWFL fault estimation from End-A and End-B
  const faultA = estimateFaultLocation(
    'l1',
    samples[0].name,
    samples[0].towers.map((t) => ({ ...t, lineId: 'l1' })),
    'A',
    2.1
  );
  assert.ok(faultA && faultA.fromTower && faultA.toTower);
  assert.ok(faultA.fromKm <= 2.1 && faultA.toKm >= 2.1);

  const faultB = estimateFaultLocation(
    'l1',
    samples[0].name,
    samples[0].towers.map((t) => ({ ...t, lineId: 'l1' })),
    'B',
    1.5
  );
  assert.ok(faultB && faultB.fromKm <= 1.5 && faultB.toKm >= 1.5);

  // 10. Spaced coordinates ("lon, lat, alt") & namespace-prefixed KML tags
  const spacedXml = `<?xml version="1.0" encoding="UTF-8"?>
  <kml:kml xmlns:kml="http://www.opengis.net/kml/2.2">
    <kml:Document><kml:name>132kV_SC_Spaced</kml:name>
      <kml:Placemark><kml:name>Loc 1</kml:name><kml:Point><kml:coordinates>77.71, 29.01, 220</kml:coordinates></kml:Point></kml:Placemark>
      <kml:Placemark><kml:name>Loc 2</kml:name><kml:Point><kml:coordinates>77.72, 29.02, 221</kml:coordinates></kml:Point></kml:Placemark>
    </kml:Document>
  </kml:kml>`;
  const parsedSpaced = parseKmlString(spacedXml, '132kV_SC_Spaced.kml');
  assert.equal(parsedSpaced.towers.length, 2);
  assert.equal(parsedSpaced.voltageClass, '132kV');

  // 11. Ruler bearing & polygon area math
  const brngE = bearingDegrees(
    { latitude: 29.0, longitude: 77.7 },
    { latitude: 29.0, longitude: 77.8 }
  );
  assert.ok(brngE > 85 && brngE < 95);
  assert.equal(bearingToCompass(brngE), 'E');
  const sqM = polygonAreaSqMeters([
    { latitude: 29.0, longitude: 77.7 },
    { latitude: 29.0, longitude: 77.701 },
    { latitude: 29.001, longitude: 77.701 },
    { latitude: 29.001, longitude: 77.7 },
  ]);
  assert.ok(sqM > 9000 && sqM < 13000);
  assert.ok(formatArea(sqM).includes('ha') || formatArea(sqM).includes('m²'));

  // 12. Extra EHV voltage/circuit edge cases & graceful error handling
  assert.equal(detectVoltage('±500kV_HVDC_Bipole').voltageLabel, '±500kV HVDC');
  assert.equal(detectCircuitType('400kV_M/C_Corridor', '400kV'), 'M/C');
  assert.throws(() => parseKmlString('', 'empty.kml'));
  assert.throws(() => parseKmlString('<html><body>Not KML</body></html>', 'bad.kml'));

  // 13. Exported KMZ round-trip integrity (simulate our KMZ exporter output & re-parse)
  const sampleLine = samples[0];
  const exportKml = `<?xml version="1.0" encoding="UTF-8"?>
  <kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${sampleLine.name}</name>
    <Folder><name>Towers</name>
      ${sampleLine.towers
        .slice(0, 4)
        .map(
          (t) => `<Placemark><name>Loc ${t.locNo} (${t.towerType.split(' ')[0]})</name>
            <ExtendedData><Data name="Tower Type"><value>${t.towerType}</value></Data></ExtendedData>
            <Point><coordinates>${t.longitude.toFixed(6)},${t.latitude.toFixed(6)},${(t.elevationM ?? 0).toFixed(1)}</coordinates></Point></Placemark>`
        )
        .join('')}
    </Folder>
  </Document></kml>`;
  const outZip = new JSZip();
  outZip.file('doc.kml', exportKml);
  const kmzRoundTrip = await parseKmlOrKmzFile('roundtrip_765kV.kmz', {
    bytes: await outZip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
  });
  assert.equal(kmzRoundTrip.towers.length, 4);
  assert.equal(kmzRoundTrip.voltageClass, '765kV');

  // 14. Natural sort complex POWERGRID numbering sequence
  const mixed = ['Loc 10/0', 'Loc 2/0', 'Loc 10A/0', 'Loc 1/0', 'AP-12', 'AP-2', 'Loc 10/1'];
  mixed.sort(compareTowerLoc);
  assert.deepEqual(mixed.slice(0, 5), ['Loc 1/0', 'Loc 2/0', 'Loc 10/0', 'Loc 10/1', 'Loc 10A/0']);

  // 15. Haversine accuracy check (1 deg lat ~ 111.2 km)
  const oneDegLatM = haversineMeters({ latitude: 29.0, longitude: 77.7 }, { latitude: 30.0, longitude: 77.7 });
  assert.ok(oneDegLatM > 110500 && oneDegLatM < 111800);

  console.log('ALL 15 PARSER, NATURAL SORT, GEO, KMZ ROUND-TRIP, ERROR-HANDLING & TWFL TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

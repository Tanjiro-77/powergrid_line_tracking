import { Alert, Share } from 'react-native';
import { File, Paths } from 'expo-file-system';

import {
  getAllLines,
  getEarthReadings,
  getPatrolLogs,
  getSetting,
} from '@/src/db/database';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a clean, printable HTML field report designed for Android Print ->
 * Save as PDF or direct USB printing (e.g. HP LaserJet/InkJet via Chrome/Print).
 * Zero extra native PDF dependencies required!
 */
export async function exportPrintableHtmlReport(): Promise<void> {
  const [lines, patrolLogs, earthReadings, permitsRaw] = await Promise.all([
    getAllLines(),
    getPatrolLogs({ limit: 500 }),
    getEarthReadings(),
    getSetting('gridtrace_ptw_permits_v1'),
  ]);

  let permits: any[] = [];
  try {
    const parsed = permitsRaw ? JSON.parse(permitsRaw) : [];
    if (Array.isArray(parsed)) permits = parsed;
  } catch {
    permits = [];
  }

  const totalTowers = lines.reduce((s, l) => s + l.towerCount, 0);
  const totalKm = lines.reduce((s, l) => s + l.totalLengthKm, 0);
  const nowStr = new Date().toLocaleString();

  const lineRows = lines
    .map(
      (l) => `<tr>
        <td>${esc(l.name)}</td>
        <td>${esc(l.voltageLabel)} ${esc(l.circuitType !== 'UNKNOWN' ? l.circuitType : '')}</td>
        <td>${l.totalLengthKm.toFixed(2)} km</td>
        <td>${l.towerCount}</td>
        <td>${esc(l.endAName)} → ${esc(l.endBName)}</td>
      </tr>`
    )
    .join('');

  const patrolRows = patrolLogs
    .map(
      (p) => `<tr>
        <td>${esc(new Date(p.createdAt).toLocaleDateString())}</td>
        <td>${esc(p.lineName)}</td>
        <td><b>Loc ${esc(p.towerLocNo)}</b></td>
        <td>${esc(p.status)}</td>
        <td>${esc(p.remark)}</td>
      </tr>`
    )
    .join('');

  const earthRows = earthReadings
    .map(
      (r) => `<tr>
        <td>${esc(new Date(r.createdAt).toLocaleDateString())}</td>
        <td>${esc(r.lineName)}</td>
        <td><b>Loc ${esc(r.locNo)}</b></td>
        <td>${r.resistanceOhm.toFixed(2)} Ω</td>
        <td>${esc(r.soilCondition)}</td>
      </tr>`
    )
    .join('');

  const permitRows = permits
    .map(
      (pt) => `<tr>
        <td><b>${esc(pt.permitNo || '—')}</b></td>
        <td>${esc(pt.lineName)}</td>
        <td>${esc(pt.type)}</td>
        <td>${esc(pt.status)}</td>
        <td>${esc(pt.crew || pt.supervisor || '')}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>GridTrace POWERGRID Field Report</title>
<style>
  body{font-family:Arial,sans-serif;color:#0f172a;margin:20px;font-size:12px;}
  h1{margin:0;color:#0284c7;font-size:20px;}
  .sub{color:#64748b;margin:4px 0 16px;}
  .kpis{display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap;}
  .kpi{border:1px solid #cbd5e1;border-radius:8px;padding:10px 14px;min-width:110px;background:#f8fafc;}
  .kpi b{font-size:18px;display:block;color:#0f172a;}
  .kpi span{font-size:10px;color:#64748b;text-transform:uppercase;}
  h2{font-size:14px;margin:18px 0 6px;border-bottom:2px solid #0284c7;padding-bottom:3px;}
  table{width:100%;border-collapse:collapse;margin-bottom:12px;}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}
  th{background:#f1f5f9;font-size:11px;text-transform:uppercase;}
  .footer{margin-top:24px;color:#64748b;font-size:10px;border-top:1px solid #e2e8f0;padding-top:8px;}
  @media print{body{margin:10px;}}
</style>
</head>
<body>
  <h1>GridTrace — POWERGRID Line Inspection Report</h1>
  <div class="sub">Generated offline on ${esc(nowStr)} · Use browser Print → Save as PDF or print directly.</div>
  <div class="kpis">
    <div class="kpi"><b>${lines.length}</b><span>Lines</span></div>
    <div class="kpi"><b>${totalTowers}</b><span>Towers</span></div>
    <div class="kpi"><b>${totalKm.toFixed(1)} km</b><span>Total Length</span></div>
    <div class="kpi"><b>${patrolLogs.length}</b><span>Patrol Logs</span></div>
    <div class="kpi"><b>${earthReadings.length}</b><span>Earth Ω Logs</span></div>
    <div class="kpi"><b>${permits.length}</b><span>PTW Permits</span></div>
  </div>
  <h2>1. Transmission Lines (${lines.length})</h2>
  <table><thead><tr><th>Line Name</th><th>Voltage</th><th>Length</th><th>Towers</th><th>Ends</th></tr></thead><tbody>${lineRows || '<tr><td colspan="5">No lines loaded</td></tr>'}</tbody></table>
  <h2>2. Patrol Logs (${patrolLogs.length})</h2>
  <table><thead><tr><th>Date</th><th>Line</th><th>Tower</th><th>Status</th><th>Remark</th></tr></thead><tbody>${patrolRows || '<tr><td colspan="5">No patrol logs</td></tr>'}</tbody></table>
  <h2>3. Earth Resistance Readings (${earthReadings.length})</h2>
  <table><thead><tr><th>Date</th><th>Line</th><th>Tower</th><th>Resistance</th><th>Soil</th></tr></thead><tbody>${earthRows || '<tr><td colspan="5">No readings</td></tr>'}</tbody></table>
  <h2>4. PTW / Shutdown Permits (${permits.length})</h2>
  <table><thead><tr><th>PTW No.</th><th>Line</th><th>Type</th><th>Status</th><th>Crew / Supervisor</th></tr></thead><tbody>${permitRows || '<tr><td colspan="5">No permits logged</td></tr>'}</tbody></table>
  <div class="footer">GridTrace Offline GIS · Built for POWERGRID Field Teams</div>
</body>
</html>`;

  const fileName = `GridTrace_Report_${new Date().toISOString().slice(0, 10)}.html`;
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(html);

  Alert.alert(
    'Printable Report Ready',
    `Created "${fileName}". Open in Chrome and tap Print -> Save as PDF (or print over USB)!`,
    [
      {
        text: 'Open Report',
        onPress: async () => {
          try {
            await file.preview({ mimeType: 'text/html', title: fileName });
          } catch {
            await Share.share({ title: fileName, message: html });
          }
        },
      },
      {
        text: 'Share',
        onPress: async () => {
          await Share.share({ title: fileName, url: file.contentUri, message: `Report saved: ${fileName}` });
        },
      },
      { text: 'Done', style: 'cancel' },
    ]
  );
}

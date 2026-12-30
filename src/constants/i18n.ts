export type AppLanguage = 'en' | 'hinglish' | 'hi';

export interface UiStrings {
  tabMap: string;
  tabLines: string;
  tabPatrol: string;
  tabTools: string;
  tabSettings: string;
  myGps: string;
  nearest: string;
  fault: string;
  addTower: string;
  tools: string;
  guide: string;
  directions: string;
  importFiles: string;
  scanFolder: string;
  samples: string;
  saveTower: string;
  tripAlert: string;
  safety: string;
  calc: string;
  exportLabel: string;
  linesTitle: string;
  patrolTitle: string;
  toolsTitle: string;
  toolsSub: string;
  settingsTitle: string;
  settingsSub: string;
  all: string;
  unpatrolled: string;
  clearAll: string;
  ok: string;
  issue: string;
  quickWalk: string;
  compassArrow: string;
  patrolHeatmap: string;
  rowCorridor: string;
  offlineTiles: string;
  faultHistory: string;
  teamSync: string;
  restoreBackup: string;
  mergeBackup: string;
  attachPhoto: string;
  noLinesLoaded: string;
}

const STRINGS: Record<AppLanguage, UiStrings> = {
  en: {
    tabMap: 'Map',
    tabLines: 'Lines',
    tabPatrol: 'Patrol',
    tabTools: 'Tools',
    tabSettings: 'Settings',
    myGps: 'My GPS',
    nearest: 'Nearest',
    fault: 'Fault',
    addTower: 'Add Tower',
    tools: 'Tools',
    guide: 'Guide',
    directions: 'Directions',
    importFiles: 'Import .KML / .KMZ / .GeoJSON / .GPX',
    scanFolder: 'Scan Folder',
    samples: 'Samples',
    saveTower: 'Save Tower',
    tripAlert: 'Trip Alert',
    safety: 'Safety',
    calc: 'Calc',
    exportLabel: 'Export',
    linesTitle: 'Lines',
    patrolTitle: 'Patrol',
    toolsTitle: 'Tools',
    toolsSub: 'Offline POWERGRID toolkit',
    settingsTitle: 'Settings',
    settingsSub: 'Simple controls for maps, GPS & exports',
    all: 'All',
    unpatrolled: 'Unpatrolled',
    clearAll: 'Clear All',
    ok: 'OK',
    issue: 'Issue',
    quickWalk: 'Quick-Walk Patrol Mode',
    compassArrow: 'Walk-to-Tower Compass Arrow',
    patrolHeatmap: 'Patrol Age',
    rowCorridor: 'RoW Band',
    offlineTiles: 'Offline Corridor Tiles',
    faultHistory: 'Fault History & Hotspots',
    teamSync: 'Team Delta Sync (WhatsApp / Offline)',
    restoreBackup: 'Restore Full Backup (.JSON)',
    mergeBackup: 'Merge Backup',
    attachPhoto: 'Attach Photo',
    noLinesLoaded: 'No Lines Loaded',
  },
  hinglish: {
    tabMap: 'Map',
    tabLines: 'Lines',
    tabPatrol: 'Patrol',
    tabTools: 'Tools',
    tabSettings: 'Settings',
    myGps: 'Mera GPS',
    nearest: 'Paas Wala',
    fault: 'Fault',
    addTower: 'Add Tower',
    tools: 'Tools',
    guide: 'Guide',
    directions: 'Rasta',
    importFiles: 'File Import (.KML/.KMZ/.GPX)',
    scanFolder: 'Folder Scan',
    samples: 'Demo Data',
    saveTower: 'Tower Save',
    tripAlert: 'Trip Alert',
    safety: 'Safety',
    calc: 'Calc',
    exportLabel: 'Export',
    linesTitle: 'Lines',
    patrolTitle: 'Patrol',
    toolsTitle: 'Tools',
    toolsSub: 'Offline POWERGRID toolkit',
    settingsTitle: 'Settings',
    settingsSub: 'Map, GPS zoom, bhasha & export controls',
    all: 'Sab',
    unpatrolled: 'Baki Towers',
    clearAll: 'Sab Saaf',
    ok: 'OK',
    issue: 'Kami',
    quickWalk: 'Quick-Walk Patrol Mode',
    compassArrow: 'Tower Direction Arrow',
    patrolHeatmap: 'Patrol Umar',
    rowCorridor: 'RoW Patti',
    offlineTiles: 'Offline Map Tiles',
    faultHistory: 'Fault History & Hotspots',
    teamSync: 'Team Sync (WhatsApp / Offline)',
    restoreBackup: 'Backup Wapas Layein (.JSON)',
    mergeBackup: 'Merge Karein',
    attachPhoto: 'Photo Jodein',
    noLinesLoaded: 'Koi Line Load Nahi',
  },
  hi: {
    tabMap: 'नक्शा',
    tabLines: 'लाइनें',
    tabPatrol: 'पेट्रोल',
    tabTools: 'टूल्स',
    tabSettings: 'सेटिंग्स',
    myGps: 'मेरा GPS',
    nearest: 'नजदीकी',
    fault: 'फॉल्ट',
    addTower: 'टावर जोड़ें',
    tools: 'टूल्स',
    guide: 'गाइड',
    directions: 'रास्ता',
    importFiles: 'फ़ाइल जोड़ें (.KML/.KMZ)',
    scanFolder: 'फ़ोल्डर स्कैन',
    samples: 'डेमो डेटा',
    saveTower: 'टावर सेव करें',
    tripAlert: 'ट्रिप अलर्ट',
    safety: 'सुरक्षा',
    calc: 'कैलकुलेटर',
    exportLabel: 'एक्सपोर्ट',
    linesTitle: 'लाइनें',
    patrolTitle: 'पेट्रोल',
    toolsTitle: 'टूल्स',
    toolsSub: 'ऑफ़लाइन POWERGRID टूलकिट',
    settingsTitle: 'सेटिंग्स',
    settingsSub: 'नक्शा, GPS ज़ूम, भाषा और एक्सपोर्ट कंट्रोल',
    all: 'सभी',
    unpatrolled: 'शेष टावर',
    clearAll: 'सब हटाएं',
    ok: 'सही',
    issue: 'खराबी',
    quickWalk: 'त्वरित पेट्रोल मोड',
    compassArrow: 'टावर दिशा सूचक',
    patrolHeatmap: 'पेट्रोल स्थिति',
    rowCorridor: 'RoW कॉरिडोर',
    offlineTiles: 'ऑफ़लाइन मैप टाइल्स',
    faultHistory: 'फॉल्ट इतिहास व हॉटस्पॉट',
    teamSync: 'टीम डेल्टा सिंक',
    restoreBackup: 'बैकअप रीस्टोर (.JSON)',
    mergeBackup: 'मर्ज करें',
    attachPhoto: 'फ़ोटो जोड़ें',
    noLinesLoaded: 'कोई लाइन लोड नहीं है',
  },
};

export function getUiStrings(lang: AppLanguage): UiStrings {
  return STRINGS[lang] || STRINGS.en;
}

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
  settingsTitle: string;
  settingsSub: string;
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
    settingsTitle: 'Settings',
    settingsSub: 'Simple controls for maps, GPS & exports',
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
    settingsTitle: 'Settings',
    settingsSub: 'Map, GPS zoom, bhasha & export controls',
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
    settingsTitle: 'सेटिंग्स',
    settingsSub: 'नक्शा, GPS ज़ूम, भाषा और एक्सपोर्ट कंट्रोल',
  },
};

export function getUiStrings(lang: AppLanguage): UiStrings {
  return STRINGS[lang] || STRINGS.en;
}

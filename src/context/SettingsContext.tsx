import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { AppLanguage } from '@/src/constants/i18n';
import { getSetting, setSetting } from '@/src/db/database';
import { MapLayerType } from '@/src/types/grid';
import type { ExportFormat, LabelStyle } from '@/src/utils/exporters';

export interface AppSettings {
  gpsZoomLevel: number; // default 19.5 (ultra close-up!)
  defaultMapType: MapLayerType;
  simpleAddTower: boolean; // default true (3-tap simple mode!)
  liteMapMode: boolean; // default true (smooth 60fps on mid-range phones!)
  showCrosshairDefault: boolean;
  showTowerLabels: boolean;
  defaultExportFormat: ExportFormat;
  defaultLabelStyle: LabelStyle;
  keepScreenSimple: boolean;
  language: AppLanguage;
  proximityRadarEnabled: boolean;
  proximityRadiusM: number;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  gpsZoomLevel: 18,
  defaultMapType: 'HYBRID',
  simpleAddTower: true,
  liteMapMode: true,
  showCrosshairDefault: false,
  showTowerLabels: true,
  defaultExportFormat: 'kmz',
  defaultLabelStyle: 'full',
  keepScreenSimple: true,
  language: 'en',
  proximityRadarEnabled: false,
  proximityRadiusM: 100,
};

const STORAGE_KEY = 'gridtrace_app_settings_v1';

interface SettingsContextValue {
  settings: AppSettings;
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_APP_SETTINGS,
  updateSetting: () => {},
  resetSettings: () => {},
});

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);

  useEffect(() => {
    getSetting(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setSettings({ ...DEFAULT_APP_SETTINGS, ...parsed });
        }
      })
      .catch(() => {});
  }, []);

  const updateSetting = useCallback(
    <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value };
        setSetting(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    []
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_APP_SETTINGS);
    setSetting(STORAGE_KEY, JSON.stringify(DEFAULT_APP_SETTINGS)).catch(() => {});
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, updateSetting, resetSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}

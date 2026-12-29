import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import {
  getAllLines,
  getDb,
  getVoltageClassCounts,
  saveParsedLine,
} from '@/src/db/database';
import { getSampleLines } from '@/src/data/sampleLines';
import {
  ImportReport,
  LayerVisibilityOptions,
  MapJumpTarget,
  TransmissionLine,
  VoltageClass,
} from '@/src/types/grid';

interface GridContextValue {
  ready: boolean;
  lines: TransmissionLine[];
  dataVersion: number;
  voltageFilter: 'ALL' | VoltageClass;
  setVoltageFilter: (v: 'ALL' | VoltageClass) => void;
  layerOptions: LayerVisibilityOptions;
  setLayerOptions: React.Dispatch<React.SetStateAction<LayerVisibilityOptions>>;
  pendingJump: MapJumpTarget | null;
  requestMapJump: (target: Omit<MapJumpTarget, 'id' | 'timestamp'>) => void;
  clearPendingJump: () => void;
  refreshLines: () => Promise<void>;
  loadSampleData: () => Promise<ImportReport>;
  lastImportReport: ImportReport | null;
  setLastImportReport: (report: ImportReport | null) => void;
}

const GridContext = createContext<GridContextValue | null>(null);

export function GridProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [lines, setLines] = useState<TransmissionLine[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const [voltageFilter, setVoltageFilter] = useState<'ALL' | VoltageClass>('ALL');
  const [layerOptions, setLayerOptions] = useState<LayerVisibilityOptions>({
    towers: true,
    polylines: true,
    substations: true,
    crossings: true,
  });
  const [pendingJump, setPendingJump] = useState<MapJumpTarget | null>(null);
  const [lastImportReport, setLastImportReport] = useState<ImportReport | null>(null);

  const refreshLines = useCallback(async () => {
    const loaded = await getAllLines();
    setLines(loaded);
    setDataVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await getDb();
        const loaded = await getAllLines();
        if (mounted) {
          setLines(loaded);
          setDataVersion((v) => v + 1);
        }
      } finally {
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const requestMapJump = useCallback((target: Omit<MapJumpTarget, 'id' | 'timestamp'>) => {
    setPendingJump({
      ...target,
      id: `jmp_${Date.now().toString(36)}`,
      timestamp: Date.now(),
    });
  }, []);

  const clearPendingJump = useCallback(() => {
    setPendingJump(null);
  }, []);

  const loadSampleData = useCallback(async (): Promise<ImportReport> => {
    const existingCounts = await getVoltageClassCounts();
    const samples = getSampleLines();
    const results: ImportReport['results'] = [];
    let totalTowers = 0;
    let totalPolylines = 0;
    let totalPolygons = 0;
    let totalSkipped = 0;

    for (const sample of samples) {
      try {
        const count = existingCounts[sample.voltageClass] ?? 0;
        existingCounts[sample.voltageClass] = count + 1;
        const saved = await saveParsedLine(sample, { isSample: true });
        totalTowers += saved.towerCount;
        totalPolylines += saved.polylineCount;
        totalPolygons += saved.polygonCount;
        totalSkipped += sample.skippedPlacemarks;
        results.push({
          fileName: sample.fileName,
          status: 'added',
          lineId: saved.id,
          lineName: saved.name,
          voltageLabel: saved.voltageLabel,
          circuitType: saved.circuitType,
          color: saved.color,
          towers: saved.towerCount,
          polylines: saved.polylineCount,
          polygons: saved.polygonCount,
          skippedPlacemarks: sample.skippedPlacemarks,
          usedFallbackPolyline: sample.usedFallbackPolyline,
          hasNativePolyline: sample.hasNativePolyline,
          warnings: sample.warnings,
        });
      } catch (err: any) {
        results.push({
          fileName: sample.fileName,
          status: 'error',
          towers: 0,
          polylines: 0,
          polygons: 0,
          skippedPlacemarks: 0,
          usedFallbackPolyline: false,
          hasNativePolyline: false,
          warnings: [],
          error: err?.message || 'Failed to save sample line.',
        });
      }
    }

    await refreshLines();
    const report: ImportReport = {
      timestamp: Date.now(),
      results,
      totalAdded: results.filter((r) => r.status === 'added').length,
      totalErrors: results.filter((r) => r.status === 'error').length,
      totalTowers,
      totalPolylines,
      totalPolygons,
      totalSkipped,
    };
    setLastImportReport(report);
    return report;
  }, [refreshLines]);

  const value = useMemo<GridContextValue>(
    () => ({
      ready,
      lines,
      dataVersion,
      voltageFilter,
      setVoltageFilter,
      layerOptions,
      setLayerOptions,
      pendingJump,
      requestMapJump,
      clearPendingJump,
      refreshLines,
      loadSampleData,
      lastImportReport,
      setLastImportReport,
    }),
    [
      ready,
      lines,
      dataVersion,
      voltageFilter,
      layerOptions,
      pendingJump,
      requestMapJump,
      clearPendingJump,
      refreshLines,
      loadSampleData,
      lastImportReport,
    ]
  );

  return <GridContext.Provider value={value}>{children}</GridContext.Provider>;
}

export function useGrid() {
  const ctx = useContext(GridContext);
  if (!ctx) throw new Error('useGrid must be used within GridProvider');
  return ctx;
}

import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import JSZip from 'jszip';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassGrabber, GlassSeparator, IosIconTile } from '@/src/components/AppleGlass';
import { showGridToast } from '@/src/components/GridToast';
import { useTheme } from '@/src/context/ThemeContext';
import { getSetting, setSetting } from '@/src/db/database';
import { LatLng } from '@/src/types/grid';
import { formatDistance, haversineMeters } from '@/src/utils/geo';

const STORAGE_KEY = 'gridtrace_saved_tracks_v1';

export interface SavedTrack {
  id: string;
  name: string;
  points: LatLng[];
  distanceM: number;
  durationSec: number;
  createdAt: number;
}

interface TrackRecorderModalProps {
  visible: boolean;
  onClose: () => void;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function TrackRecorderModal({ visible, onClose }: TrackRecorderModalProps) {
  const { colors } = useTheme();
  const [tracks, setTracks] = useState<SavedTrack[]>([]);
  const [recording, setRecording] = useState(false);
  const [trackName, setTrackName] = useState('');
  const [livePoints, setLivePoints] = useState<LatLng[]>([]);
  const [liveDistM, setLiveDistM] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const subRef = useRef<Location.LocationSubscription | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!visible) return;
    getSetting(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setTracks(parsed);
      })
      .catch(() => {});
  }, [visible]);

  useEffect(() => {
    return () => {
      subRef.current?.remove();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const persistTracks = async (next: SavedTrack[]) => {
    setTracks(next);
    await setSetting(STORAGE_KEY, JSON.stringify(next));
  };

  const handleStart = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Location Permission Needed',
          'Allow GPS access to record your approach road track.'
        );
        return;
      }
      setLivePoints([]);
      setLiveDistM(0);
      setElapsedSec(0);
      startTimeRef.current = Date.now();
      setRecording(true);

      timerRef.current = setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 1000);

      subRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 3000,
          distanceInterval: 8,
        },
        (loc) => {
          const nextPt: LatLng = {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
          };
          setLivePoints((prev) => {
            if (prev.length === 0) return [nextPt];
            const d = haversineMeters(prev[prev.length - 1], nextPt);
            if (d < 5) return prev;
            setLiveDistM((cur) => cur + d);
            return [...prev, nextPt];
          });
        }
      );
      showGridToast('Recording GPS approach track...', 'success');
    } catch (err: any) {
      setRecording(false);
      Alert.alert('GPS Error', err?.message || 'Could not start GPS track recorder.');
    }
  };

  const handleStopAndSave = async () => {
    subRef.current?.remove();
    subRef.current = null;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);

    if (livePoints.length < 2) {
      Alert.alert(
        'Track Too Short',
        'Walk or drive at least 15 meters with GPS active to save an approach road track.'
      );
      return;
    }

    const finalName =
      trackName.trim() || `Approach Track ${new Date().toLocaleDateString()}`;
    const entry: SavedTrack = {
      id: `trk_${Date.now().toString(36)}`,
      name: finalName,
      points: livePoints,
      distanceM: liveDistM,
      durationSec: elapsedSec,
      createdAt: Date.now(),
    };
    await persistTracks([entry, ...tracks]);
    setTrackName('');
    setLivePoints([]);
    setLiveDistM(0);
    setElapsedSec(0);
    showGridToast(`Saved "${finalName}" (${formatDistance(entry.distanceM)})`, 'success');
  };

  const handleExportTrack = async (track: SavedTrack, ext: 'gpx' | 'kmz') => {
    try {
      const safe = track.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'Track';
      if (ext === 'gpx') {
        const pts = track.points
          .map(
            (p) =>
              `      <trkpt lat="${p.latitude.toFixed(6)}" lon="${p.longitude.toFixed(6)}" />`
          )
          .join('\n');
        const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="GridTrace" xmlns="http://www.topografix.com/GPX/1/1">\n  <trk><name>${escapeXml(track.name)}</name><trkseg>\n${pts}\n  </trkseg></trk>\n</gpx>`;
        const file = new File(Paths.cache, `${safe}.gpx`);
        if (file.exists) file.delete();
        file.create({ overwrite: true });
        await file.write(gpx);
        await Share.share({ title: `${safe}.gpx`, message: gpx });
      } else {
        const coords = track.points
          .map((p) => `${p.longitude.toFixed(6)},${p.latitude.toFixed(6)},0`)
          .join(' ');
        const kml = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escapeXml(track.name)}</name><Placemark><name>${escapeXml(track.name)}</name><Style><LineStyle><color>ff00aaff</color><width>5</width></LineStyle></Style><LineString><tessellate>1</tessellate><coordinates>${coords}</coordinates></LineString></Placemark></Document></kml>`;
        const zip = new JSZip();
        zip.file('doc.kml', kml);
        const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
        const file = new File(Paths.cache, `${safe}.kmz`);
        if (file.exists) file.delete();
        file.create({ overwrite: true });
        await file.write(bytes);
        await file.preview({ mimeType: 'application/vnd.google-earth.kmz', title: `${safe}.kmz` });
      }
    } catch (err: any) {
      Alert.alert('Export Failed', err?.message || 'Could not export track.');
    }
  };

  const handleDelete = (track: SavedTrack) => {
    Alert.alert('Delete Track?', `Remove "${track.name}" from this phone?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await persistTracks(tracks.filter((t) => t.id !== track.id));
        },
      },
    ]);
  };

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <TouchableOpacity style={styles.dismiss} onPress={onClose} activeOpacity={1} />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.bg,
              borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
            },
          ]}
        >
          <GlassGrabber />
          <View style={[styles.header, { borderBottomColor: colors.separator }]}>
            <IosIconTile icon="radio-button-on" bg="#FF3B30" size={34} iconSize={19} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.text }]}>
                GPS Road Track Recorder
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Record approach routes & export .KMZ / .GPX
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closePill, { backgroundColor: colors.surfaceAlt }]}
            >
              <Text style={[styles.closePillText, { color: colors.text }]}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View
              style={[
                styles.recCard,
                {
                  backgroundColor: recording ? colors.dangerSoft : colors.surface,
                  borderColor: recording
                    ? colors.danger
                    : colors.isDark
                      ? colors.glassRim
                      : colors.glassOuter,
                  borderTopColor: recording
                    ? colors.danger
                    : colors.isDark
                      ? colors.glassRimTop
                      : colors.glassRim,
                },
              ]}
            >
              <TextInput
                value={trackName}
                onChangeText={setTrackName}
                placeholder="Track name (e.g. Loc 42 Highway Entry)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={[styles.statVal, { color: colors.text }]}>
                    {formatDistance(liveDistM)}
                  </Text>
                  <Text style={[styles.statLbl, { color: colors.textMuted }]}>Distance</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statVal, { color: colors.text }]}>{livePoints.length}</Text>
                  <Text style={[styles.statLbl, { color: colors.textMuted }]}>GPS Pts</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={[styles.statVal, { color: colors.text }]}>
                    {mm}:{ss}
                  </Text>
                  <Text style={[styles.statLbl, { color: colors.textMuted }]}>Time</Text>
                </View>
              </View>

              {recording ? (
                <TouchableOpacity
                  onPress={handleStopAndSave}
                  style={[styles.recBtn, { backgroundColor: colors.danger }]}
                >
                  <Ionicons name="stop-circle" size={20} color="#FFFFFF" />
                  <Text style={styles.recBtnText}>Stop & Save Track</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={handleStart}
                  style={[styles.recBtn, { backgroundColor: '#34C759' }]}
                >
                  <Ionicons name="radio-button-on" size={20} color="#FFFFFF" />
                  <Text style={styles.recBtnText}>Start Recording Route</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={[styles.secLabel, { color: colors.textMuted }]}>
              SAVED TRACKS ({tracks.length})
            </Text>

            {tracks.length === 0 ? (
              <View
                style={[
                  styles.trackGroup,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                  },
                ]}
              >
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No saved approach tracks yet. Start recording before turning off the highway so
                  future patrol teams can reuse the exact route.
                </Text>
              </View>
            ) : (
              <View
                style={[
                  styles.trackGroup,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.isDark ? colors.glassRim : colors.glassOuter,
                    borderTopColor: colors.isDark ? colors.glassRimTop : colors.glassRim,
                  },
                ]}
              >
                {tracks.map((t, idx) => (
                  <View key={t.id}>
                    <View style={styles.trackRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.trackName, { color: colors.text }]} numberOfLines={1}>
                          {t.name}
                        </Text>
                        <Text style={[styles.trackMeta, { color: colors.textMuted }]}>
                          {formatDistance(t.distanceM)} · {t.points.length} pts ·{' '}
                          {new Date(t.createdAt).toLocaleDateString()}
                        </Text>
                      </View>
                      <View style={styles.trackBtns}>
                        <TouchableOpacity
                          onPress={() => handleExportTrack(t, 'kmz')}
                          style={[styles.miniPill, { backgroundColor: colors.successSoft }]}
                        >
                          <Text style={{ color: colors.success, fontSize: 11, fontWeight: '800' }}>
                            .KMZ
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => handleExportTrack(t, 'gpx')}
                          style={[styles.miniPill, { backgroundColor: colors.warningSoft }]}
                        >
                          <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '800' }}>
                            .GPX
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDelete(t)} style={{ padding: 5 }}>
                          <Ionicons name="trash-outline" size={17} color={colors.danger} />
                        </TouchableOpacity>
                      </View>
                    </View>
                    {idx < tracks.length - 1 && <GlassSeparator insetLeft={14} />}
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    paddingBottom: 14,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  },
  handle: { width: 36, height: 4.5, borderRadius: 3, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 11.5, marginTop: 1 },
  closePill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderCurve: 'continuous' },
  closePillText: { fontSize: 13, fontWeight: '700' },
  body: { padding: 16, gap: 10 },
  recCard: { borderRadius: 20, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderTopWidth: 1, padding: 14, gap: 10 },
  input: {
    height: 42,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '600',
  },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLbl: { fontSize: 11, fontWeight: '600' },
  recBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  recBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  secLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.65, marginTop: 4, marginLeft: 4 },
  empty: { fontSize: 13, textAlign: 'center', padding: 18, lineHeight: 19 },
  trackGroup: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  trackName: { fontSize: 14.5, fontWeight: '600' },
  trackMeta: { fontSize: 11.5, marginTop: 2 },
  trackBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniPill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, borderCurve: 'continuous' },
});

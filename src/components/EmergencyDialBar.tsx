import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/src/context/ThemeContext';
import { getSetting } from '@/src/db/database';

interface EmergencyDialBarProps {
  lineId?: string;
  onOpenContacts: () => void;
}

export function EmergencyDialBar({ lineId, onOpenContacts }: EmergencyDialBarProps) {
  const { colors } = useTheme();
  const [controlPhone, setControlPhone] = useState('');
  const [supervisorPhone, setSupervisorPhone] = useState('');

  useEffect(() => {
    getSetting('gridtrace_bay_contacts_v1')
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        const pick = (lineId && parsed[lineId]) || Object.values(parsed)[0] as any;
        setControlPhone(pick?.controlRoomPhone || '');
        setSupervisorPhone(pick?.supervisorPhone || '');
      })
      .catch(() => {});
  }, [lineId]);

  const dial = (phone: string, label: string) => {
    const clean = phone.replace(/[^0-9+]/g, '');
    if (!clean) {
      Alert.alert('No Number Saved', `Add a ${label} number in Bay & Emergency Contacts.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Contacts', onPress: onOpenContacts },
      ]);
      return;
    }
    Linking.openURL(`tel:${clean}`).catch(() => {});
  };

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.isDark ? 'rgba(255,59,48,0.14)' : '#FEF2F2',
          borderColor: 'rgba(255,59,48,0.45)',
        },
      ]}
    >
      <TouchableOpacity
        onPress={() => dial(controlPhone, 'Control Room')}
        style={[styles.btn, { backgroundColor: '#FF3B30' }]}
        activeOpacity={0.85}
      >
        <Ionicons name="call" size={14} color="#FFF" />
        <Text style={styles.btnText}>Control Room</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => dial(supervisorPhone, 'Supervisor')}
        style={[styles.btn, { backgroundColor: '#EA580C' }]}
        activeOpacity={0.85}
      >
        <Ionicons name="person-circle" size={15} color="#FFF" />
        <Text style={styles.btnText}>Supervisor</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onOpenContacts}
        style={[styles.iconBtn, { backgroundColor: colors.surface }]}
        accessibilityLabel="Edit Emergency Contacts"
      >
        <Ionicons name="create-outline" size={16} color={colors.text} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  btn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  btnText: { color: '#FFF', fontSize: 12.5, fontWeight: '800' },
  iconBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});

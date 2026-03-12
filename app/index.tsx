import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Camera, CameraView } from 'expo-camera';
import { Stack, useRouter } from 'expo-router';
import { startTransition, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  createSystemItem,
  extractSystemUrlFromQrData,
  getStoredSystems,
  getSystemColor,
  getSystemInitials,
  saveStoredSystems,
} from '@/lib/system-storage';
import type { SystemItem } from '@/types/system';

const EMPTY_FORM = {
  name: '',
  url: '',
};

type ScannerState = 'idle' | 'checking' | 'ready' | 'blocked';

export default function DashboardScreen() {
  const router = useRouter();
  const [systems, setSystems] = useState<SystemItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogVisible, setIsDialogVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isScannerVisible, setIsScannerVisible] = useState(false);
  const [scannerState, setScannerState] = useState<ScannerState>('idle');
  const [scannerMessage, setScannerMessage] = useState<string | null>(null);
  const [isScannerLocked, setIsScannerLocked] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadSystems() {
      try {
        const storedSystems = await getStoredSystems();
        if (!isMounted) {
          return;
        }

        startTransition(() => {
          setSystems(storedSystems);
        });
      } catch {
        if (isMounted) {
          Alert.alert('Gagal memuat sistem', 'Daftar sistem belum bisa dibaca dari penyimpanan.');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadSystems();

    return () => {
      isMounted = false;
    };
  }, []);

  function openDialog() {
    setIsDialogVisible(true);
  }

  function closeScanner() {
    setIsScannerVisible(false);
    setScannerState('idle');
    setScannerMessage(null);
    setIsScannerLocked(false);
  }

  function closeDialog() {
    if (isSaving) {
      return;
    }

    closeScanner();
    setIsDialogVisible(false);
    setForm(EMPTY_FORM);
  }

  async function openScanner() {
    if (Platform.OS === 'web') {
      Alert.alert('Scan QR belum tersedia', 'Gunakan perangkat Android atau iPhone untuk scan QR URL.');
      return;
    }

    setIsScannerVisible(true);
    setScannerState('checking');
    setScannerMessage(null);
    setIsScannerLocked(false);

    try {
      const currentPermission = await Camera.getCameraPermissionsAsync();
      const permission = currentPermission.granted
        ? currentPermission
        : await Camera.requestCameraPermissionsAsync();

      if (!permission.granted) {
        setScannerState('blocked');
        setScannerMessage('Izin kamera dibutuhkan untuk scan QR tautan sistem.');
        return;
      }

      setScannerState('ready');
    } catch {
      setScannerState('blocked');
      setScannerMessage('Akses kamera belum tersedia. Coba lagi atau buka pengaturan aplikasi.');
    }
  }

  function handleQrScanned({ data }: { data: string }) {
    if (isScannerLocked) {
      return;
    }

    setIsScannerLocked(true);

    try {
      const normalizedUrl = extractSystemUrlFromQrData(data);
      setForm((current) => ({ ...current, url: normalizedUrl }));
      closeScanner();
    } catch {
      setScannerMessage('QR tidak berisi tautan URL yang valid. Coba scan ulang atau isi manual.');
    }
  }

  async function handleDeleteSystem(systemId: string) {
    const nextSystems = systems.filter((system) => system.id !== systemId);

    try {
      await saveStoredSystems(nextSystems);
      setSystems(nextSystems);
    } catch {
      Alert.alert('Gagal menghapus sistem', 'Data sistem belum bisa dihapus dari perangkat.');
    }
  }

  function confirmDeleteSystem(system: SystemItem) {
    Alert.alert('Hapus sistem?', `Sistem ${system.name} akan dihapus dari dashboard.`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => {
          void handleDeleteSystem(system.id);
        },
      },
    ]);
  }

  async function handleSaveSystem() {
    const trimmedName = form.name.trim();

    if (!trimmedName) {
      Alert.alert('Nama sistem wajib diisi', 'Masukkan nama sistem sebelum disimpan.');
      return;
    }

    let newSystem: SystemItem;

    try {
      newSystem = createSystemItem(trimmedName, form.url);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Masukkan URL yang valid, misalnya https://erp.perusahaan.com';

      Alert.alert('URL belum valid', message);
      return;
    }

    const nextSystems = [newSystem, ...systems];
    setIsSaving(true);

    try {
      await saveStoredSystems(nextSystems);
      setSystems(nextSystems);
      setForm(EMPTY_FORM);
      closeScanner();
      setIsDialogVisible(false);
    } catch {
      Alert.alert('Gagal menyimpan sistem', 'Data sistem belum bisa disimpan ke perangkat.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'Dashboard' }} />
      <View style={styles.screen}>
        <View style={styles.headerBlock}>
          <Text style={styles.overline}>ASM DIGITAL</Text>
          <Text style={styles.title}>Dashboard Sistem</Text>
        </View>

        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color="#2563eb" />
            <Text style={styles.loadingText}>Memuat daftar sistem...</Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}>
            <View style={styles.grid}>
              <Pressable style={[styles.card, styles.addCard]} onPress={openDialog}>
                <View style={styles.addIconWrapper}>
                  <MaterialCommunityIcons name="plus" size={32} color="#2563eb" />
                </View>
                <Text style={styles.addCardTitle}>Tambah Sistem</Text>
                <Text style={styles.addCardDescription}>
                  Simpan nama sistem dan URL WebView baru.
                </Text>
              </Pressable>

              {systems.map((system) => (
                <Pressable
                  key={system.id}
                  style={styles.card}
                  onPress={() =>
                    router.push({
                      pathname: '/system/[id]',
                      params: { id: system.id },
                    })
                  }>
                  <View style={styles.systemCardTopRow}>
                    <View style={[styles.systemBadge, { backgroundColor: getSystemColor(system.id) }]}>
                      <Text style={styles.systemBadgeText}>{getSystemInitials(system.name)}</Text>
                    </View>
                    <Pressable
                      style={styles.deleteSystemButton}
                      onPress={(event) => {
                        event.stopPropagation();
                        confirmDeleteSystem(system);
                      }}>
                      <MaterialCommunityIcons name="trash-can-outline" size={18} color="#ef4444" />
                    </Pressable>
                  </View>
                  <Text numberOfLines={2} style={styles.systemName}>
                    {system.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.systemUrl}>
                    {system.url.replace(/^https?:\/\//, '')}
                  </Text>
                </Pressable>
              ))}
            </View>

            {systems.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>Belum ada sistem tersimpan</Text>
                <Text style={styles.emptyDescription}>
                  Tekan kartu tambah di atas untuk memasukkan nama sistem dan URL aplikasi web.
                </Text>
              </View>
            ) : null}
          </ScrollView>
        )}

        <Modal
          animationType="fade"
          transparent
          visible={isDialogVisible}
          onRequestClose={closeDialog}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalOverlay}>
            <Pressable style={styles.modalBackdrop} onPress={closeDialog} />
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Tambah Sistem</Text>
              <Text style={styles.modalDescription}>
                Isi nama sistem dan URL lengkapnya. Jika URL belum memakai protokol, aplikasi akan
                otomatis menambahkan https://.
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Nama sistem</Text>
                <TextInput
                  placeholder="Contoh: ERP Gudang"
                  placeholderTextColor="#94a3b8"
                  style={styles.input}
                  value={form.name}
                  onChangeText={(name) => setForm((current) => ({ ...current, name }))}
                  returnKeyType="next"
                />
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.fieldHeaderRow}>
                  <Text style={styles.fieldLabel}>URL WebView</Text>
                  <Pressable style={styles.scanTrigger} onPress={openScanner}>
                    <MaterialCommunityIcons name="qrcode-scan" size={16} color="#1d4ed8" />
                    <Text style={styles.scanTriggerText}>Scan QR</Text>
                  </Pressable>
                </View>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="https://erp.perusahaan.com"
                  placeholderTextColor="#94a3b8"
                  style={styles.input}
                  value={form.url}
                  onChangeText={(url) => setForm((current) => ({ ...current, url }))}
                  returnKeyType="done"
                  onSubmitEditing={handleSaveSystem}
                />
              </View>

              <View style={styles.modalActions}>
                <Pressable style={styles.secondaryButton} onPress={closeDialog}>
                  <Text style={styles.secondaryButtonText}>Batal</Text>
                </Pressable>
                <Pressable
                  disabled={isSaving}
                  style={[styles.primaryButton, isSaving && styles.primaryButtonDisabled]}
                  onPress={handleSaveSystem}>
                  <Text style={styles.primaryButtonText}>
                    {isSaving ? 'Menyimpan...' : 'Simpan'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        <Modal animationType="slide" visible={isScannerVisible} onRequestClose={closeScanner}>
          <SafeAreaView style={styles.scannerScreen} edges={['top', 'right', 'bottom', 'left']}>
            <View style={styles.scannerHeader}>
              <View>
                <Text style={styles.scannerTitle}>Scan QR URL</Text>
                <Text style={styles.scannerSubtitle}>Arahkan kamera ke QR yang berisi tautan sistem.</Text>
              </View>
              <Pressable style={styles.scannerCloseButton} onPress={closeScanner}>
                <Text style={styles.scannerCloseText}>Tutup</Text>
              </Pressable>
            </View>

            {scannerState === 'checking' ? (
              <View style={styles.scannerCenteredState}>
                <ActivityIndicator size="large" color="#60a5fa" />
                <Text style={styles.scannerHelperText}>Menyiapkan akses kamera...</Text>
              </View>
            ) : null}

            {scannerState === 'blocked' ? (
              <View style={styles.scannerCenteredState}>
                <Text style={styles.scannerErrorTitle}>Kamera belum tersedia</Text>
                <Text style={styles.scannerErrorText}>
                  {scannerMessage ?? 'Izin kamera belum diberikan untuk scan QR.'}
                </Text>
                <View style={styles.scannerButtonStack}>
                  <Pressable style={styles.primaryButton} onPress={openScanner}>
                    <Text style={styles.primaryButtonText}>Coba Lagi</Text>
                  </Pressable>
                  <Pressable style={styles.secondaryWideButton} onPress={() => Linking.openSettings()}>
                    <Text style={styles.secondaryWideButtonText}>Buka Pengaturan</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {scannerState === 'ready' ? (
              <View style={styles.scannerBody}>
                <View style={styles.cameraFrame}>
                  <CameraView
                    style={styles.cameraView}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={isScannerLocked ? undefined : handleQrScanned}
                  />
                  <View pointerEvents="none" style={styles.cameraOverlay}>
                    <View style={styles.cameraGuide} />
                  </View>
                </View>

                <Text style={styles.scannerHelperText}>
                  QR yang valid akan langsung mengisi field URL di form tambah sistem.
                </Text>

                {scannerMessage ? <Text style={styles.scannerErrorText}>{scannerMessage}</Text> : null}

                {isScannerLocked ? (
                  <Pressable style={styles.primaryButton} onPress={() => setIsScannerLocked(false)}>
                    <Text style={styles.primaryButtonText}>Scan Ulang</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </SafeAreaView>
        </Modal>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  screen: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  headerBlock: {
    paddingTop: 8,
    paddingBottom: 20,
    gap: 6,
  },
  overline: {
    color: '#2563eb',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.6,
  },
  title: {
    color: '#0f172a',
    fontSize: 30,
    fontWeight: '800',
  },
  scrollContent: {
    paddingBottom: 32,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#475569',
    fontSize: 15,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  card: {
    width: '47.5%',
    minHeight: 170,
    borderRadius: 24,
    backgroundColor: '#ffffff',
    padding: 18,
    justifyContent: 'space-between',
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 10,
    },
    elevation: 3,
  },
  addCard: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#93c5fd',
    backgroundColor: '#eff6ff',
  },
  addIconWrapper: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#dbeafe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCardTitle: {
    color: '#1e3a8a',
    fontSize: 18,
    fontWeight: '700',
  },
  addCardDescription: {
    color: '#1d4ed8',
    fontSize: 13,
    lineHeight: 18,
  },
  systemCardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  deleteSystemButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#fee2e2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  systemBadge: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  systemBadgeText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
  },
  systemName: {
    color: '#0f172a',
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
  },
  systemUrl: {
    color: '#64748b',
    fontSize: 13,
  },
  emptyState: {
    marginTop: 24,
    borderRadius: 24,
    backgroundColor: '#ffffff',
    padding: 20,
    gap: 6,
  },
  emptyTitle: {
    color: '#0f172a',
    fontSize: 18,
    fontWeight: '700',
  },
  emptyDescription: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: '#ffffff',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 32,
    gap: 18,
  },
  modalTitle: {
    color: '#0f172a',
    fontSize: 24,
    fontWeight: '800',
  },
  modalDescription: {
    color: '#475569',
    fontSize: 14,
    lineHeight: 20,
  },
  fieldGroup: {
    gap: 8,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  fieldLabel: {
    color: '#334155',
    fontSize: 14,
    fontWeight: '700',
  },
  scanTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: '#dbeafe',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  scanTriggerText: {
    color: '#1d4ed8',
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#0f172a',
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '700',
  },
  primaryButton: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  scannerScreen: {
    flex: 1,
    backgroundColor: '#020617',
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  scannerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    paddingTop: 8,
    paddingBottom: 20,
  },
  scannerTitle: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: '800',
  },
  scannerSubtitle: {
    marginTop: 6,
    color: '#94a3b8',
    fontSize: 14,
    lineHeight: 20,
  },
  scannerCloseButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  scannerCloseText: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '700',
  },
  scannerBody: {
    flex: 1,
    gap: 18,
  },
  cameraFrame: {
    flex: 1,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#0f172a',
  },
  cameraView: {
    flex: 1,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(2, 6, 23, 0.22)',
  },
  cameraGuide: {
    width: 230,
    height: 230,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: '#bfdbfe',
    backgroundColor: 'transparent',
  },
  scannerHelperText: {
    color: '#cbd5e1',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  scannerCenteredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 20,
  },
  scannerErrorTitle: {
    color: '#f8fafc',
    fontSize: 22,
    fontWeight: '800',
  },
  scannerErrorText: {
    color: '#cbd5e1',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  scannerButtonStack: {
    width: '100%',
    gap: 12,
    marginTop: 6,
  },
  secondaryWideButton: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryWideButtonText: {
    color: '#cbd5e1',
    fontSize: 15,
    fontWeight: '700',
  },
});

import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Camera, CameraView } from 'expo-camera';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import { startTransition, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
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
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  createSystemItem,
  extractSystemUrlFromQrData,
  getStoredSystems,
  getSystemColor,
  getSystemInitials,
  normalizeSystemUrl,
  saveStoredSystems,
} from '@/lib/system-storage';
import {
  getScreenPinningStateAsync,
  startScreenPinningAsync,
  stopScreenPinningAsync,
  type ScreenPinningState,
} from '@/modules/expo-screen-pinning';
import type { SystemItem } from '@/types/system';

type ScannerState = 'idle' | 'checking' | 'ready' | 'blocked';
type SystemFormState = {
  name: string;
  url: string;
  iconDataUri: string | null;
};
type AdminAction =
  | { type: 'create-system' }
  | { type: 'screen-pinning'; mode: 'start' | 'stop' }
  | { type: 'system-actions'; system: SystemItem };

type SystemAvatarProps = {
  name: string;
  seed: string;
  iconDataUri?: string | null;
  size: number;
  textSize?: number;
};

const EMPTY_FORM: SystemFormState = {
  name: '',
  url: '',
  iconDataUri: null,
};

const ADMIN_PIN = String(Constants.expoConfig?.extra?.adminPin ?? '').trim();
const MAX_ADMIN_PIN_INPUT = 10;
const PIN_KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'backspace'],
] as const;

function SystemAvatar({ name, seed, iconDataUri, size, textSize }: SystemAvatarProps) {
  const borderRadius = Math.max(20, Math.round(size * 0.33));

  return (
    <View
      style={[
        styles.avatarShell,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: getSystemColor(seed),
        },
      ]}>
      {iconDataUri ? (
        <Image
          source={{ uri: iconDataUri }}
          style={{ width: size, height: size, borderRadius }}
          resizeMode="cover"
        />
      ) : (
        <Text style={[styles.avatarText, { fontSize: textSize ?? Math.max(20, size * 0.3) }]}>
          {getSystemInitials(name)}
        </Text>
      )}
    </View>
  );
}

export default function DashboardScreen() {
  const router = useRouter();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const longPressSystemIdRef = useRef<string | null>(null);
  const [systems, setSystems] = useState<SystemItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogVisible, setIsDialogVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<SystemFormState>(EMPTY_FORM);
  const [selectedSystem, setSelectedSystem] = useState<SystemItem | null>(null);
  const [editingSystem, setEditingSystem] = useState<SystemItem | null>(null);
  const [isPickingIcon, setIsPickingIcon] = useState(false);
  const [isScannerVisible, setIsScannerVisible] = useState(false);
  const [scannerState, setScannerState] = useState<ScannerState>('idle');
  const [scannerMessage, setScannerMessage] = useState<string | null>(null);
  const [isScannerLocked, setIsScannerLocked] = useState(false);
  const [isAdminPinVisible, setIsAdminPinVisible] = useState(false);
  const [pendingAdminAction, setPendingAdminAction] = useState<AdminAction | null>(null);
  const [adminPinValue, setAdminPinValue] = useState('');
  const [adminPinError, setAdminPinError] = useState<string | null>(null);
  const [screenPinningState, setScreenPinningState] = useState<ScreenPinningState>(
    Platform.OS === 'android' ? 'none' : 'unsupported'
  );
  const [isScreenPinningBusy, setIsScreenPinningBusy] = useState(false);

  const isCompactGrid = screenWidth < 380;
  const systemTileWidth = isCompactGrid ? '47%' : '30.5%';
  const modalWidth = Math.min(screenWidth - 32, 368);
  const scannerFrameWidth = Math.min(screenWidth - 40, 420);
  const scannerFrameHeight = Math.max(
    Math.min(screenHeight * 0.5, scannerFrameWidth * 1.15),
    260
  );
  const scannerGuideSize = Math.min(scannerFrameWidth * 0.56, scannerFrameHeight * 0.56, 220);
  const isScreenPinned =
    screenPinningState === 'pinned' || screenPinningState === 'locked';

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

  useEffect(() => {
    if (Platform.OS !== 'android') {
      setScreenPinningState('unsupported');
      return;
    }

    let isMounted = true;

    async function syncScreenPinningState() {
      try {
        const nextState = await getScreenPinningStateAsync();
        if (isMounted) {
          setScreenPinningState(nextState);
        }
      } catch {
        if (isMounted) {
          setScreenPinningState('none');
        }
      }
    }

    void syncScreenPinningState();

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncScreenPinningState();
      }
    });

    return () => {
      isMounted = false;
      appStateSubscription.remove();
    };
  }, []);

  function showCreateDialog() {
    setEditingSystem(null);
    setForm(EMPTY_FORM);
    setIsDialogVisible(true);
  }

  function showSystemActions(system: SystemItem) {
    setSelectedSystem(system);
  }

  function closeSystemActions() {
    setSelectedSystem(null);
  }

  function closeScanner() {
    setIsScannerVisible(false);
    setScannerState('idle');
    setScannerMessage(null);
    setIsScannerLocked(false);
  }

  function closeDialog() {
    if (isSaving || isPickingIcon) {
      return;
    }

    closeScanner();
    setIsDialogVisible(false);
    setEditingSystem(null);
    setForm(EMPTY_FORM);
  }

  function closeAdminPinDialog() {
    setIsAdminPinVisible(false);
    setPendingAdminAction(null);
    setAdminPinValue('');
    setAdminPinError(null);
  }

  function requestAdminAccess(action: AdminAction) {
    if (!ADMIN_PIN) {
      Alert.alert(
        'PIN admin belum diatur',
        'Tambahkan ADMIN_PIN atau PIN di file .env untuk local/dev, atau set environment variable yang sama di EAS Build untuk APK hasil build.'
      );
      return;
    }

    if (!/^\d+$/.test(ADMIN_PIN)) {
      Alert.alert(
        'PIN admin belum valid',
        'PIN admin di .env harus berupa angka saja agar bisa dipakai di keypad ini.'
      );
      return;
    }

    setPendingAdminAction(action);
    setAdminPinValue('');
    setAdminPinError(null);
    setIsAdminPinVisible(true);
  }

  function runAdminAction(action: AdminAction) {
    if (action.type === 'create-system') {
      showCreateDialog();
      return;
    }

    if (action.type === 'screen-pinning') {
      void handleToggleScreenPinning(action.mode);
      return;
    }

    showSystemActions(action.system);
  }

  async function handleToggleScreenPinning(mode: 'start' | 'stop') {
    if (Platform.OS !== 'android') {
      Alert.alert('Fitur Android', 'Sematkan aplikasi hanya tersedia di perangkat Android.');
      return;
    }

    setIsScreenPinningBusy(true);

    try {
      if (mode === 'start') {
        await startScreenPinningAsync();
        const nextState = await getScreenPinningStateAsync();
        setScreenPinningState(nextState);

        if (nextState === 'none') {
          Alert.alert(
            'Sematan belum aktif',
            'Android belum masuk ke mode sematkan. Pastikan Screen pinning atau Sematkan aplikasi aktif di pengaturan perangkat, lalu aktifkan juga opsi minta verifikasi saat melepas sematan.'
          );
        }

        return;
      }

      await stopScreenPinningAsync();
      const nextState = await getScreenPinningStateAsync();
      setScreenPinningState(nextState);
    } catch {
      Alert.alert(
        mode === 'start' ? 'Gagal menyematkan aplikasi' : 'Gagal melepas sematan',
        mode === 'start'
          ? 'Android belum mengizinkan screen pinning pada perangkat ini. Pastikan fitur Sematkan aplikasi aktif di pengaturan keamanan perangkat.'
          : 'Sematan belum bisa dilepas dari aplikasi. Gunakan gesture lepas sematan bawaan Android jika perlu.'
      );
    } finally {
      setIsScreenPinningBusy(false);
    }
  }

  function handleAdminPinDigit(digit: string) {
    setAdminPinError(null);
    setAdminPinValue((current) => {
      if (current.length >= MAX_ADMIN_PIN_INPUT) {
        return current;
      }

      return `${current}${digit}`;
    });
  }

  function handleAdminPinBackspace() {
    setAdminPinError(null);
    setAdminPinValue((current) => current.slice(0, -1));
  }

  function handleAdminPinClear() {
    setAdminPinError(null);
    setAdminPinValue('');
  }

  function handleSubmitAdminPin() {
    if (!pendingAdminAction) {
      return;
    }

    if (adminPinValue !== ADMIN_PIN) {
      setAdminPinValue('');
      setAdminPinError('PIN admin tidak sesuai. Coba lagi.');
      return;
    }

    const action = pendingAdminAction;
    closeAdminPinDialog();
    runAdminAction(action);
  }

  async function handlePickIcon() {
    if (Platform.OS === 'web') {
      Alert.alert(
        'Upload ikon belum tersedia',
        'Gunakan perangkat Android atau iPhone untuk memilih ikon dari galeri.'
      );
      return;
    }

    setIsPickingIcon(true);

    try {
      const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
      const permission = currentPermission.granted
        ? currentPermission
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Izin galeri dibutuhkan',
          'Aktifkan akses galeri agar ikon sistem bisa dipilih dari perangkat.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
        exif: false,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const pickedAsset = result.assets[0];

      if (!pickedAsset.base64) {
        Alert.alert('Ikon belum bisa dipakai', 'Coba pilih gambar lain dari galeri perangkat.');
        return;
      }

      const mimeType = pickedAsset.mimeType ?? 'image/jpeg';
      setForm((current) => ({
        ...current,
        iconDataUri: `data:${mimeType};base64,${pickedAsset.base64}`,
      }));
    } catch {
      Alert.alert('Gagal memilih ikon', 'Galeri perangkat belum bisa dibuka sekarang.');
    } finally {
      setIsPickingIcon(false);
    }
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

  function handleOpenSystem(system: SystemItem) {
    closeSystemActions();
    router.push({
      pathname: '/system/[id]',
      params: { id: system.id },
    });
  }

  function handleSystemPress(system: SystemItem) {
    if (longPressSystemIdRef.current === system.id) {
      longPressSystemIdRef.current = null;
      return;
    }

    handleOpenSystem(system);
  }

  function handleSystemLongPress(system: SystemItem) {
    longPressSystemIdRef.current = system.id;
    requestAdminAccess({ type: 'system-actions', system });
  }

  function openEditDialog(system: SystemItem) {
    closeSystemActions();
    setEditingSystem(system);
    setForm({
      name: system.name,
      url: system.url,
      iconDataUri: system.iconDataUri ?? null,
    });
    setIsDialogVisible(true);
  }

  async function handleSaveSystem() {
    const trimmedName = form.name.trim();

    if (!trimmedName) {
      Alert.alert('Nama sistem wajib diisi', 'Masukkan nama sistem sebelum disimpan.');
      return;
    }

    let normalizedUrl: string;

    try {
      normalizedUrl = normalizeSystemUrl(form.url);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Masukkan URL yang valid, misalnya https://erp.perusahaan.com';

      Alert.alert('URL belum valid', message);
      return;
    }

    setIsSaving(true);

    try {
      const nextSystems = editingSystem
        ? systems.map((system) =>
            system.id === editingSystem.id
              ? {
                  ...system,
                  name: trimmedName,
                  url: normalizedUrl,
                  iconDataUri: form.iconDataUri,
                }
              : system
          )
        : [createSystemItem(trimmedName, normalizedUrl, form.iconDataUri), ...systems];

      await saveStoredSystems(nextSystems);
      setSystems(nextSystems);
      setForm(EMPTY_FORM);
      setEditingSystem(null);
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
        <View style={styles.headerRow}>
          <View style={styles.headerBlock}>
            <Text style={styles.overline}>ASM DIGITAL</Text>
            <Text style={styles.title}>Dashboard Sistem</Text>
          </View>

          {Platform.OS === 'android' ? (
            <Pressable
              disabled={isScreenPinningBusy}
              style={[
                styles.pinningChip,
                isScreenPinned && styles.pinningChipActive,
                isScreenPinningBusy && styles.pinningChipDisabled,
              ]}
              onPress={() =>
                requestAdminAccess({
                  type: 'screen-pinning',
                  mode: isScreenPinned ? 'stop' : 'start',
                })
              }>
              <MaterialCommunityIcons
                name={isScreenPinned ? 'pin-off-outline' : 'pin-outline'}
                size={18}
                color={isScreenPinned ? '#1d4ed8' : '#334155'}
              />
              <Text
                style={[
                  styles.pinningChipText,
                  isScreenPinned && styles.pinningChipTextActive,
                ]}>
                {isScreenPinningBusy ? 'Memproses' : isScreenPinned ? 'Lepas' : 'Sematkan'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color="#2563eb" />
            <Text style={styles.loadingText}>Memuat daftar sistem...</Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.grid}>
              {systems.map((system) => (
                <Pressable
                  key={system.id}
                  delayLongPress={450}
                  style={[styles.systemTile, { width: systemTileWidth }]}
                  onPress={() => handleSystemPress(system)}
                  onLongPress={() => handleSystemLongPress(system)}>
                  <SystemAvatar
                    name={system.name}
                    seed={system.id}
                    iconDataUri={system.iconDataUri}
                    size={72}
                  />
                  <Text numberOfLines={2} style={styles.systemName}>
                    {system.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            {systems.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>Belum ada sistem tersimpan</Text>
                <Text style={styles.emptyDescription}>
                  Tekan tombol plus di kanan bawah lalu masukkan PIN admin untuk menambahkan sistem.
                </Text>
              </View>
            ) : null}
          </ScrollView>
        )}

        <Pressable
          style={styles.floatingAddButton}
          onPress={() => requestAdminAccess({ type: 'create-system' })}>
          <MaterialCommunityIcons name="plus" size={30} color="#ffffff" />
        </Pressable>

        <Modal
          animationType="fade"
          transparent
          visible={isAdminPinVisible}
          onRequestClose={closeAdminPinDialog}>
          <View style={styles.pinOverlay}>
            <Pressable style={styles.modalBackdrop} onPress={closeAdminPinDialog} />
            <View style={[styles.pinCard, { width: modalWidth }]}>
              <Text style={styles.pinTitle}>PIN Admin</Text>
              <Text style={styles.pinDescription}>
                Masukkan PIN admin untuk membuka fitur admin dashboard.
              </Text>

              <View style={styles.pinValueSurface}>
                <Text style={adminPinValue ? styles.pinValueText : styles.pinPlaceholderText}>
                  {adminPinValue ? '•'.repeat(adminPinValue.length) : 'Masukkan PIN'}
                </Text>
              </View>

              {adminPinError ? <Text style={styles.pinErrorText}>{adminPinError}</Text> : null}

              <View style={styles.keypadRowsContainer}>
                {PIN_KEYPAD_ROWS.map((row, rowIndex) => (
                  <View key={`keypad-row-${rowIndex}`} style={styles.keypadRow}>
                    {row.map((key) => {
                      if (key === 'clear') {
                        return (
                          <Pressable
                            key={key}
                            style={[styles.keypadTile, styles.keypadUtilityTile]}
                            onPress={handleAdminPinClear}>
                            <Text style={styles.keypadUtilityText}>C</Text>
                          </Pressable>
                        );
                      }

                      if (key === 'backspace') {
                        return (
                          <Pressable
                            key={key}
                            style={[styles.keypadTile, styles.keypadUtilityTile]}
                            onPress={handleAdminPinBackspace}>
                            <MaterialCommunityIcons
                              name="backspace-outline"
                              size={22}
                              color="#334155"
                            />
                          </Pressable>
                        );
                      }

                      return (
                        <Pressable
                          key={key}
                          style={styles.keypadTile}
                          onPress={() => handleAdminPinDigit(key)}>
                          <Text style={styles.keypadDigit}>{key}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>

              <View style={styles.pinActionRow}>
                <Pressable style={styles.secondaryButton} onPress={closeAdminPinDialog}>
                  <Text style={styles.secondaryButtonText}>Batal</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.primaryButton,
                    adminPinValue.length === 0 && styles.primaryButtonDisabled,
                  ]}
                  disabled={adminPinValue.length === 0}
                  onPress={handleSubmitAdminPin}>
                  <Text style={styles.primaryButtonText}>Buka</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        <Modal
          animationType="fade"
          transparent
          visible={isDialogVisible}
          onRequestClose={closeDialog}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalOverlay}>
            <Pressable style={styles.modalBackdrop} onPress={closeDialog} />
            <View style={[styles.modalCard, { width: modalWidth, alignSelf: 'center' }]}>
              <Text style={styles.modalTitle}>
                {editingSystem ? 'Edit Sistem' : 'Tambah Sistem'}
              </Text>
              <Text style={styles.modalDescription}>
                Isi nama sistem, URL lengkap, lalu pilih ikon dari galeri jika dibutuhkan.
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Icon sistem</Text>
                <View style={styles.iconPickerRow}>
                  <SystemAvatar
                    name={form.name || 'Web System'}
                    seed={editingSystem?.id ?? (form.url || 'preview-system')}
                    iconDataUri={form.iconDataUri}
                    size={72}
                  />
                  <View style={styles.iconPickerActions}>
                    <Pressable style={styles.iconPickerButton} onPress={handlePickIcon}>
                      <MaterialCommunityIcons name="image-plus" size={18} color="#1d4ed8" />
                      <Text style={styles.iconPickerButtonText}>
                        {isPickingIcon ? 'Membuka galeri...' : 'Upload Icon'}
                      </Text>
                    </Pressable>
                    {form.iconDataUri ? (
                      <Pressable
                        style={styles.iconResetButton}
                        onPress={() => setForm((current) => ({ ...current, iconDataUri: null }))}>
                        <MaterialCommunityIcons
                          name="trash-can-outline"
                          size={16}
                          color="#dc2626"
                        />
                        <Text style={styles.iconResetButtonText}>Hapus Icon</Text>
                      </Pressable>
                    ) : (
                      <Text style={styles.iconHelperText}>
                        Pilih gambar persegi agar ikon lebih rapi.
                      </Text>
                    )}
                  </View>
                </View>
              </View>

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
                    {isSaving ? 'Menyimpan...' : editingSystem ? 'Simpan Perubahan' : 'Simpan'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        <Modal
          animationType="fade"
          transparent
          visible={Boolean(selectedSystem)}
          onRequestClose={closeSystemActions}>
          <View style={styles.actionOverlay}>
            <Pressable style={styles.modalBackdrop} onPress={closeSystemActions} />
            {selectedSystem ? (
              <View style={[styles.actionCard, { width: modalWidth }]}>
                <SystemAvatar
                  name={selectedSystem.name}
                  seed={selectedSystem.id}
                  iconDataUri={selectedSystem.iconDataUri}
                  size={84}
                />
                <Text style={styles.actionTitle}>{selectedSystem.name}</Text>
                <Text numberOfLines={2} style={styles.actionUrl}>
                  {selectedSystem.url.replace(/^https?:\/\//, '')}
                </Text>

                <View style={styles.actionButtons}>
                  <Pressable
                    style={styles.actionPrimaryButton}
                    onPress={() => handleOpenSystem(selectedSystem)}>
                    <MaterialCommunityIcons name="open-in-app" size={18} color="#ffffff" />
                    <Text style={styles.actionPrimaryButtonText}>Masuk Sistem</Text>
                  </Pressable>
                  <Pressable
                    style={styles.actionSecondaryButton}
                    onPress={() => openEditDialog(selectedSystem)}>
                    <MaterialCommunityIcons name="pencil-outline" size={18} color="#334155" />
                    <Text style={styles.actionSecondaryButtonText}>Edit Sistem</Text>
                  </Pressable>
                  <Pressable
                    style={styles.actionDeleteButton}
                    onPress={() => {
                      closeSystemActions();
                      confirmDeleteSystem(selectedSystem);
                    }}>
                    <MaterialCommunityIcons
                      name="trash-can-outline"
                      size={18}
                      color="#dc2626"
                    />
                    <Text style={styles.actionDeleteButtonText}>Hapus</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </Modal>

        <Modal animationType="slide" visible={isScannerVisible} onRequestClose={closeScanner}>
          <SafeAreaView style={styles.scannerScreen} edges={['top', 'right', 'bottom', 'left']}>
            <View style={styles.scannerHeader}>
              <View style={styles.scannerHeaderTextBlock}>
                <Text style={styles.scannerTitle}>Scan QR URL</Text>
                <Text style={styles.scannerSubtitle}>
                  Arahkan kamera ke QR yang berisi tautan sistem.
                </Text>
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
                  <Pressable
                    style={styles.secondaryWideButton}
                    onPress={() => Linking.openSettings()}>
                    <Text style={styles.secondaryWideButtonText}>Buka Pengaturan</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {scannerState === 'ready' ? (
              <View style={styles.scannerBody}>
                <View
                  style={[
                    styles.cameraFrame,
                    { width: scannerFrameWidth, height: scannerFrameHeight },
                  ]}>
                  <CameraView
                    style={styles.cameraView}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={isScannerLocked ? undefined : handleQrScanned}
                  />
                  <View pointerEvents="none" style={styles.cameraOverlay}>
                    <View
                      style={[
                        styles.cameraGuide,
                        { width: scannerGuideSize, height: scannerGuideSize },
                      ]}
                    />
                  </View>
                </View>

                <Text style={styles.scannerHelperText}>
                  QR yang valid akan langsung mengisi field URL di form tambah sistem.
                </Text>

                {scannerMessage ? (
                  <Text style={styles.scannerErrorText}>{scannerMessage}</Text>
                ) : null}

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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 8,
    paddingBottom: 20,
  },
  headerBlock: {
    flex: 1,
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
  pinningChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  pinningChipActive: {
    borderColor: '#bfdbfe',
    backgroundColor: '#dbeafe',
  },
  pinningChipDisabled: {
    opacity: 0.6,
  },
  pinningChipText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  pinningChipTextActive: {
    color: '#1d4ed8',
  },
  scrollContent: {
    paddingBottom: 120,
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
    justifyContent: 'space-between',
    rowGap: 18,
  },
  systemTile: {
    minHeight: 118,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 12,
  },
  avatarShell: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0f172a',
    shadowOpacity: 0.1,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 10,
    },
    elevation: 4,
  },
  avatarText: {
    color: '#ffffff',
    fontWeight: '800',
  },
  systemName: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 18,
    textAlign: 'center',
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
  floatingAddButton: {
    position: 'absolute',
    right: 20,
    bottom: 28,
    width: 64,
    height: 64,
    borderRadius: 999,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1d4ed8',
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: {
      width: 0,
      height: 12,
    },
    elevation: 8,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  pinOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  pinCard: {
    alignSelf: 'center',
    borderRadius: 28,
    backgroundColor: '#ffffff',
    paddingHorizontal: 20,
    paddingVertical: 24,
    gap: 16,
    shadowColor: '#0f172a',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: {
      width: 0,
      height: 12,
    },
    elevation: 10,
  },
  pinTitle: {
    color: '#0f172a',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  pinDescription: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  pinValueSurface: {
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#dbeafe',
    backgroundColor: '#f8fbff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  pinValueText: {
    color: '#0f172a',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 8,
    textAlign: 'center',
  },
  pinPlaceholderText: {
    color: '#94a3b8',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  pinErrorText: {
    color: '#dc2626',
    fontSize: 13,
    textAlign: 'center',
  },
  keypadRowsContainer: {
    gap: 10,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  keypadTile: {
    flex: 1,
    aspectRatio: 1,
    maxHeight: 76,
    borderRadius: 22,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  keypadUtilityTile: {
    backgroundColor: '#eef2ff',
  },
  keypadDigit: {
    color: '#0f172a',
    fontSize: 28,
    fontWeight: '700',
  },
  keypadUtilityText: {
    color: '#334155',
    fontSize: 18,
    fontWeight: '800',
  },
  pinActionRow: {
    flexDirection: 'row',
    gap: 12,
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
  iconPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconPickerActions: {
    flex: 1,
    gap: 10,
  },
  iconPickerButton: {
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#dbeafe',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  iconPickerButtonText: {
    color: '#1d4ed8',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  iconResetButton: {
    minHeight: 42,
    borderRadius: 14,
    backgroundColor: '#fee2e2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  iconResetButtonText: {
    color: '#dc2626',
    fontSize: 14,
    fontWeight: '700',
  },
  iconHelperText: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 18,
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
    opacity: 0.55,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  actionOverlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  actionCard: {
    alignSelf: 'center',
    borderRadius: 28,
    backgroundColor: '#ffffff',
    paddingHorizontal: 22,
    paddingVertical: 26,
    alignItems: 'center',
    gap: 14,
  },
  actionTitle: {
    color: '#0f172a',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  actionUrl: {
    color: '#64748b',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  actionButtons: {
    width: '100%',
    gap: 12,
    marginTop: 6,
  },
  actionPrimaryButton: {
    width: '100%',
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: '#2563eb',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  actionPrimaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  actionSecondaryButton: {
    width: '100%',
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  actionSecondaryButtonText: {
    color: '#334155',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  actionDeleteButton: {
    width: '100%',
    minHeight: 54,
    borderRadius: 16,
    backgroundColor: '#fee2e2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  actionDeleteButtonText: {
    color: '#dc2626',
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
    gap: 12,
    paddingTop: 8,
    paddingBottom: 20,
  },
  scannerHeaderTextBlock: {
    flex: 1,
    paddingRight: 8,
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
    flexShrink: 0,
    minWidth: 78,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  scannerCloseText: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '700',
  },
  scannerBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  cameraFrame: {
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
    maxWidth: 360,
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




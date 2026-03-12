import Constants from 'expo-constants';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const APP_PIN = String(Constants.expoConfig?.extra?.appPin ?? '').trim();
const APP_LOCK_ENABLED = APP_PIN.length > 0;

type LockMode = 'unlock' | 'exit' | null;

export default function RootLayout() {
  const router = useRouter();
  const appStateRef = useRef(AppState.currentState);
  const [lockMode, setLockMode] = useState<LockMode>(APP_LOCK_ENABLED ? 'unlock' : null);
  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const openLock = useCallback((mode: Exclude<LockMode, null>) => {
    setLockMode(mode);
    setPinValue('');
    setPinError(null);
  }, []);

  const closeExitPrompt = useCallback(() => {
    setLockMode((currentMode) => {
      if (currentMode !== 'exit') {
        return currentMode;
      }

      return null;
    });
    setPinValue('');
    setPinError(null);
  }, []);

  const handleSubmitPin = useCallback(() => {
    if (!APP_LOCK_ENABLED || !lockMode) {
      return;
    }

    if (pinValue.trim() !== APP_PIN) {
      setPinError(
        lockMode === 'exit' ? 'PIN tidak sesuai. Aplikasi tetap terbuka.' : 'PIN tidak sesuai. Coba lagi.'
      );
      return;
    }

    setPinValue('');
    setPinError(null);
    setLockMode(null);

    if (lockMode === 'exit' && Platform.OS === 'android') {
      BackHandler.exitApp();
    }
  }, [lockMode, pinValue]);

  useEffect(() => {
    if (!APP_LOCK_ENABLED) {
      return undefined;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextState;

      if (previousState === 'active' && nextState !== 'active') {
        return;
      }

      if (previousState !== 'active' && nextState === 'active') {
        openLock('unlock');
      }
    });

    return () => {
      subscription.remove();
    };
  }, [openLock]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !APP_LOCK_ENABLED) {
      return undefined;
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (lockMode === 'unlock' || lockMode === 'exit') {
        return true;
      }

      if (router.canGoBack()) {
        router.back();
        return true;
      }

      openLock('exit');
      return true;
    });

    return () => {
      subscription.remove();
    };
  }, [lockMode, openLock, router]);

  return (
    <SafeAreaProvider>
      <View style={styles.appShell}>
        <Stack>
          <Stack.Screen
            name="index"
            options={{
              title: 'Dashboard',
              headerShadowVisible: false,
              headerStyle: {
                backgroundColor: '#f8fafc',
              },
              headerTintColor: '#0f172a',
              contentStyle: {
                backgroundColor: '#f8fafc',
              },
            }}
          />
          <Stack.Screen
            name="system/[id]"
            options={{
              title: 'Sistem',
              headerBackTitle: 'Dashboard',
              headerShadowVisible: false,
              headerStyle: {
                backgroundColor: '#0f172a',
              },
              headerTintColor: '#f8fafc',
              contentStyle: {
                backgroundColor: '#0f172a',
              },
            }}
          />
        </Stack>

        {APP_LOCK_ENABLED && lockMode ? (
          <View style={styles.lockOverlay}>
            <SafeAreaView style={styles.lockSafeArea} edges={['top', 'right', 'bottom', 'left']}>
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={styles.lockKeyboard}>
                <View style={styles.lockCard}>
                  <Text style={styles.lockOverline}>
                    {lockMode === 'exit' ? 'KELUAR APLIKASI' : 'ASM DIGITAL'}
                  </Text>
                  <Text style={styles.lockTitle}>
                    {lockMode === 'exit' ? 'Masukkan PIN untuk keluar' : 'Aplikasi terkunci'}
                  </Text>
                  <Text style={styles.lockDescription}>
                    {lockMode === 'exit'
                      ? 'Aplikasi tidak bisa ditutup sebelum PIN benar dimasukkan.'
                      : 'Masukkan PIN dari konfigurasi aplikasi untuk membuka kembali akses.'}
                  </Text>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>PIN</Text>
                    <TextInput
                      autoFocus
                      autoCapitalize="none"
                      autoCorrect={false}
                      contextMenuHidden
                      keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
                      maxLength={20}
                      onChangeText={(value) => {
                        setPinValue(value);
                        if (pinError) {
                          setPinError(null);
                        }
                      }}
                      onSubmitEditing={handleSubmitPin}
                      placeholder="Masukkan PIN"
                      placeholderTextColor="#64748b"
                      secureTextEntry
                      selectTextOnFocus
                      style={styles.pinInput}
                      textContentType="oneTimeCode"
                      value={pinValue}
                    />
                    {pinError ? <Text style={styles.pinError}>{pinError}</Text> : null}
                  </View>

                  <View style={styles.lockActions}>
                    {lockMode === 'exit' ? (
                      <Pressable style={styles.cancelButton} onPress={closeExitPrompt}>
                        <Text style={styles.cancelButtonText}>Batal</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={[styles.unlockButton, lockMode === 'unlock' && styles.unlockButtonFull]}
                      onPress={handleSubmitPin}>
                      <Text style={styles.unlockButtonText}>
                        {lockMode === 'exit' ? 'Keluar' : 'Buka Aplikasi'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </KeyboardAvoidingView>
            </SafeAreaView>
          </View>
        ) : null}
      </View>
      <StatusBar style={APP_LOCK_ENABLED && lockMode ? 'light' : 'dark'} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appShell: {
    flex: 1,
  },
  lockOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#020617',
    zIndex: 100,
    elevation: 20,
  },
  lockSafeArea: {
    flex: 1,
  },
  lockKeyboard: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  lockCard: {
    borderRadius: 28,
    backgroundColor: '#0f172a',
    paddingHorizontal: 22,
    paddingVertical: 24,
    gap: 18,
    borderWidth: 1,
    borderColor: '#1e293b',
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 28,
    shadowOffset: {
      width: 0,
      height: 16,
    },
    elevation: 12,
  },
  lockOverline: {
    color: '#60a5fa',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  lockTitle: {
    color: '#f8fafc',
    fontSize: 30,
    fontWeight: '800',
  },
  lockDescription: {
    color: '#cbd5e1',
    fontSize: 15,
    lineHeight: 22,
  },
  inputGroup: {
    gap: 8,
  },
  inputLabel: {
    color: '#e2e8f0',
    fontSize: 14,
    fontWeight: '700',
  },
  pinInput: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#020617',
    color: '#f8fafc',
    fontSize: 18,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  pinError: {
    color: '#fca5a5',
    fontSize: 13,
    lineHeight: 18,
  },
  lockActions: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 15,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#cbd5e1',
    fontSize: 15,
    fontWeight: '700',
  },
  unlockButton: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: '#2563eb',
    paddingVertical: 15,
    alignItems: 'center',
  },
  unlockButtonFull: {
    flex: 0,
    width: '100%',
  },
  unlockButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
});

import { useFocusEffect } from '@react-navigation/native';
import { Camera } from 'expo-camera';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import type {
  ShouldStartLoadRequest,
  WebViewNavigation,
  WebViewOpenWindowEvent,
} from 'react-native-webview/lib/WebViewTypes';

import { getStoredSystemById } from '@/lib/system-storage';
import type { SystemItem } from '@/types/system';

const VIEWPORT_SCRIPT = `
  (function () {
    var content = 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover';
    var meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'viewport');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', content);

    if (!document.getElementById('asm-webview-wide-style')) {
      var style = document.createElement('style');
      style.id = 'asm-webview-wide-style';
      style.textContent = 'html, body { width: 100%; min-width: 100%; overflow-x: hidden; -webkit-text-size-adjust: 100%; }';
      document.head.appendChild(style);
    }
  })();
  true;
`;

type PermissionState = 'idle' | 'checking' | 'ready' | 'blocked';

const INTERNAL_WEBVIEW_PROTOCOLS = new Set(['http:', 'https:', 'about:', 'data:', 'blob:']);

export default function SystemWebViewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const webViewRef = useRef<WebView>(null);
  const [system, setSystem] = useState<SystemItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [hasInitialPageLoaded, setHasInitialPageLoaded] = useState(false);
  const [permissionState, setPermissionState] = useState<PermissionState>(
    Platform.OS === 'web' ? 'ready' : 'idle'
  );
  const [permissionMessage, setPermissionMessage] = useState<string | null>(null);

  const requestNativePermissions = useCallback(async () => {
    if (Platform.OS === 'web') {
      setPermissionState('ready');
      return;
    }

    setPermissionState('checking');
    setPermissionMessage(null);

    try {
      const currentPermission = await Camera.getCameraPermissionsAsync();
      const cameraPermission = currentPermission.granted
        ? currentPermission
        : await Camera.requestCameraPermissionsAsync();

      if (!cameraPermission.granted) {
        setPermissionState('blocked');
        setPermissionMessage('Izin kamera perlu diaktifkan agar halaman web bisa ambil foto dari perangkat.');
        return;
      }

      setPermissionState('ready');
    } catch {
      setPermissionState('blocked');
      setPermissionMessage('Akses kamera belum tersedia. Coba lagi atau buka pengaturan aplikasi.');
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadSystem() {
      try {
        const storedSystem = await getStoredSystemById(id ?? '');
        if (isMounted) {
          setSystem(storedSystem);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadSystem();

    return () => {
      isMounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (!system || Platform.OS === 'web' || permissionState !== 'idle') {
      return;
    }

    requestNativePermissions();
  }, [permissionState, requestNativePermissions, system]);

  useEffect(() => {
    if (!system) {
      return;
    }

    setHasError(false);
    setHasInitialPageLoaded(false);
  }, [system]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') {
        return undefined;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!canGoBack) {
          return false;
        }

        webViewRef.current?.goBack();
        return true;
      });

      return () => {
        subscription.remove();
      };
    }, [canGoBack])
  );

  function handleNavigationStateChange(state: WebViewNavigation) {
    setCanGoBack(state.canGoBack);
  }

  function shouldLoadInsideWebView(url: string) {
    if (url === 'about:blank') {
      return true;
    }

    const protocolMatch = url.match(/^([a-z][a-z0-9+.-]*:)/i);
    return protocolMatch ? INTERNAL_WEBVIEW_PROTOCOLS.has(protocolMatch[1].toLowerCase()) : true;
  }

  const handleShouldStartLoadWithRequest = useCallback((request: ShouldStartLoadRequest) => {
    if (shouldLoadInsideWebView(request.url)) {
      return true;
    }

    void Linking.openURL(request.url).catch(() => undefined);
    return false;
  }, []);

  const handleOpenWindow = useCallback((event: WebViewOpenWindowEvent) => {
    const targetUrl = event.nativeEvent.targetUrl;

    if (!targetUrl) {
      return;
    }

    if (shouldLoadInsideWebView(targetUrl)) {
      const escapedTargetUrl = JSON.stringify(targetUrl);
      webViewRef.current?.injectJavaScript(`window.location.href = ${escapedTargetUrl}; true;`);
      return;
    }

    void Linking.openURL(targetUrl).catch(() => undefined);
  }, []);

  function handleReload() {
    setHasError(false);
    setHasInitialPageLoaded(false);
    webViewRef.current?.reload();
  }

  if (!isLoading && !system) {
    return (
      <SafeAreaView style={styles.feedbackContainer} edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ title: 'Sistem tidak ditemukan' }} />
        <Text style={styles.feedbackTitle}>Sistem tidak ditemukan</Text>
        <Text style={styles.feedbackBody}>
          Data sistem ini tidak ada di penyimpanan lokal. Kembali ke dashboard lalu tambahkan ulang
          jika perlu.
        </Text>
      </SafeAreaView>
    );
  }

  if (Platform.OS === 'web' && system) {
    return (
      <SafeAreaView style={styles.feedbackContainer} edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ title: system.name }} />
        <Text style={styles.feedbackTitle}>{system.name}</Text>
        <Text style={styles.feedbackBody}>
          WebView native dipakai untuk akses cookie, kamera, dan file upload. Saat dijalankan di web,
          sistem ini dibuka lewat browser tab biasa.
        </Text>
        <Pressable style={styles.primaryButton} onPress={() => Linking.openURL(system.url)}>
          <Text style={styles.primaryButtonText}>Buka URL</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (permissionState === 'blocked' && system) {
    return (
      <SafeAreaView style={styles.feedbackContainer} edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ title: system.name }} />
        <Text style={styles.feedbackTitle}>Izin kamera diperlukan</Text>
        <Text style={styles.feedbackBody}>
          {permissionMessage ?? 'Akses kamera belum tersedia untuk WebView ini.'}
        </Text>
        <View style={styles.permissionActions}>
          <Pressable style={styles.primaryButton} onPress={requestNativePermissions}>
            <Text style={styles.primaryButtonText}>Coba Lagi</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => Linking.openSettings()}>
            <Text style={styles.secondaryButtonText}>Buka Pengaturan</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const loaderMessage = isLoading
    ? 'Menyiapkan WebView...'
    : permissionState === 'checking'
      ? 'Menyiapkan akses kamera...'
      : system
        ? `Memuat ${system.name}...`
        : 'Menyiapkan WebView...';

  const showLoader = !hasError && (isLoading || permissionState === 'checking' || !hasInitialPageLoaded);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: system?.name ?? 'Memuat sistem...' }} />
      <View style={styles.webviewStage}>
        {system && permissionState === 'ready' ? (
          <WebView
            ref={webViewRef}
            source={{ uri: system.url }}
            style={styles.webview}
            containerStyle={styles.webviewContainer}
            originWhitelist={['*']}
            javaScriptEnabled
            javaScriptCanOpenWindowsAutomatically
            domStorageEnabled
            cacheEnabled
            allowFileAccess
            allowFileAccessFromFileURLs
            allowUniversalAccessFromFileURLs
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            allowsBackForwardNavigationGestures
            allowsProtectedMedia
            automaticallyAdjustContentInsets
            contentInsetAdjustmentBehavior="always"
            mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
            mediaPlaybackRequiresUserAction={false}
            mixedContentMode="always"
            scalesPageToFit
            setBuiltInZoomControls={false}
            setDisplayZoomControls={false}
            setSupportMultipleWindows={false}
            sharedCookiesEnabled
            showsHorizontalScrollIndicator={false}
            thirdPartyCookiesEnabled
            injectedJavaScriptBeforeContentLoaded={VIEWPORT_SCRIPT}
            onLoadStart={() => setHasError(false)}
            onLoad={() => {
              setHasError(false);
              setHasInitialPageLoaded(true);
            }}
            onError={() => {
              setHasError(true);
              setHasInitialPageLoaded(true);
            }}
            onHttpError={() => {
              setHasError(true);
              setHasInitialPageLoaded(true);
            }}
            onOpenWindow={handleOpenWindow}
            onNavigationStateChange={handleNavigationStateChange}
            onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
          />
        ) : null}

        {showLoader ? (
          <View style={styles.loaderOverlay}>
            <ActivityIndicator size="large" color="#60a5fa" />
            <Text style={styles.loadingText}>{loaderMessage}</Text>
          </View>
        ) : null}

        {hasError ? (
          <View style={styles.errorOverlay}>
            <Text style={styles.errorTitle}>Halaman belum bisa dimuat</Text>
            <Text style={styles.errorText}>
              Periksa URL sistem, koneksi internet, atau server tujuan lalu coba lagi.
            </Text>
            <Pressable style={styles.primaryButton} onPress={handleReload}>
              <Text style={styles.primaryButtonText}>Muat Ulang</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  webviewStage: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#0f172a',
  },
  webviewContainer: {
    flex: 1,
  },
  webview: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#0f172a',
    paddingHorizontal: 24,
  },
  loadingText: {
    color: '#cbd5e1',
    fontSize: 15,
    textAlign: 'center',
  },
  feedbackContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
    backgroundColor: '#0f172a',
  },
  feedbackTitle: {
    color: '#f8fafc',
    fontSize: 26,
    fontWeight: '800',
  },
  feedbackBody: {
    color: '#cbd5e1',
    fontSize: 15,
    lineHeight: 22,
  },
  permissionActions: {
    marginTop: 10,
    gap: 12,
  },
  primaryButton: {
    borderRadius: 16,
    backgroundColor: '#2563eb',
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#cbd5e1',
    fontSize: 15,
    fontWeight: '700',
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    paddingHorizontal: 24,
  },
  errorTitle: {
    color: '#f8fafc',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  errorText: {
    color: '#cbd5e1',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
});


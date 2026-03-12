import { useFocusEffect } from '@react-navigation/native';
import { Camera } from 'expo-camera';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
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

import { type AppThemeColors, useAppTheme } from '@/lib/app-theme';
import { setPendingDashboardError } from '@/lib/dashboard-error-store';
import { getStoredSystemById } from '@/lib/system-storage';
import type { SystemItem } from '@/types/system';

const SPLASH_ICON = require('../../assets/images/splash-icon.png');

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

function WebViewSplashLoader({ colors }: { colors: AppThemeColors }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 3400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 2200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    pulseLoop.start();
    spinLoop.start();
    driftLoop.start();

    return () => {
      pulseLoop.stop();
      spinLoop.stop();
      driftLoop.stop();
      pulse.stopAnimation();
      spin.stopAnimation();
      drift.stopAnimation();
      pulse.setValue(0);
      spin.setValue(0);
      drift.setValue(0);
    };
  }, [drift, pulse, spin]);

  const backdropOpacity = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [0.08, 0.16],
  });
  const backdropScale = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.16, 0.36],
  });
  const glowScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1.08],
  });
  const circleScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.98, 1.03],
  });
  const circleTranslateY = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -5],
  });
  const ringRotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const ringOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.36, 0.8],
  });

  return (
    <View style={styles.loaderContent}>
      <Animated.Image
        source={SPLASH_ICON}
        resizeMode="contain"
        style={[
          styles.loaderBackdropArtwork,
          {
            opacity: backdropOpacity,
            transform: [{ scale: backdropScale }],
          },
        ]}
      />

      <Animated.View
        style={[
          styles.loaderGlow,
          {
            backgroundColor: colors.accent,
            opacity: glowOpacity,
            transform: [{ scale: glowScale }],
          },
        ]}
      />

      <Animated.View
        style={[
          styles.loaderCircle,
          {
            backgroundColor:
              colors.mode === 'dark' ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.84)',
            borderColor: colors.mode === 'dark' ? 'rgba(96, 165, 250, 0.2)' : 'rgba(37, 99, 235, 0.12)',
            shadowColor: colors.shadow,
            transform: [{ translateY: circleTranslateY }, { scale: circleScale }],
          },
        ]}>
        <Animated.View
          style={[
            styles.loaderRing,
            {
              borderTopColor: colors.accent,
              borderRightColor: colors.accent,
              borderBottomColor: 'transparent',
              borderLeftColor: 'transparent',
              opacity: ringOpacity,
              transform: [{ rotate: ringRotate }],
            },
          ]}
        />
        <View style={styles.loaderBrandBlock}>
          <Text style={[styles.loaderBrandText, { color: colors.text }]}>ASM{`\n`}Digital</Text>
        </View>
      </Animated.View>
    </View>
  );
}

export default function SystemWebViewScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const themedStyles = createThemeStyles(colors);
  const webViewRef = useRef<WebView>(null);
  const hasHandledFatalErrorRef = useRef(false);
  const loaderOpacity = useRef(new Animated.Value(1)).current;
  const wasShowingLoaderRef = useRef(true);
  const [isLoaderVisible, setIsLoaderVisible] = useState(true);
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
        setPermissionMessage(
          'Izin kamera perlu diaktifkan agar halaman web bisa ambil foto dari perangkat.'
        );
        return;
      }

      setPermissionState('ready');
    } catch {
      setPermissionState('blocked');
      setPermissionMessage('Akses kamera belum tersedia. Coba lagi atau buka pengaturan aplikasi.');
    }
  }, []);

  useEffect(() => {
    hasHandledFatalErrorRef.current = false;
  }, [id]);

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

    void loadSystem();

    return () => {
      isMounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (!system || Platform.OS === 'web' || permissionState !== 'idle') {
      return;
    }

    void requestNativePermissions();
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

  const returnToDashboardWithError = useCallback(
    (title: string, message: string) => {
      if (hasHandledFatalErrorRef.current) {
        return;
      }

      hasHandledFatalErrorRef.current = true;
      setPendingDashboardError({ title, message });
      setHasError(true);
      setHasInitialPageLoaded(true);
      router.dismissTo('/');
    },
    [router]
  );

  useEffect(() => {
    if (isLoading || system) {
      return;
    }

    returnToDashboardWithError(
      'Sistem tidak ditemukan',
      'Data sistem ini tidak tersedia lagi di perangkat. Kembali ke dashboard lalu tambahkan ulang jika perlu.'
    );
  }, [isLoading, returnToDashboardWithError, system]);

  const shouldShowLoader =
    !hasError && (isLoading || permissionState === 'checking' || !hasInitialPageLoaded);

  useEffect(() => {
    loaderOpacity.stopAnimation();

    if (shouldShowLoader) {
      if (!isLoaderVisible) {
        setIsLoaderVisible(true);
        loaderOpacity.setValue(0);
      }

      if (wasShowingLoaderRef.current) {
        loaderOpacity.setValue(1);
      } else {
        Animated.timing(loaderOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      }
    } else if (isLoaderVisible) {
      Animated.timing(loaderOpacity, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setIsLoaderVisible(false);
        }
      });
    }

    wasShowingLoaderRef.current = shouldShowLoader;
  }, [isLoaderVisible, loaderOpacity, shouldShowLoader]);

  if (!isLoading && !system) {
    return null;
  }

  if (Platform.OS === 'web' && system) {
    return (
      <SafeAreaView
        style={[styles.feedbackContainer, themedStyles.feedbackContainer]}
        edges={['top', 'left', 'right', 'bottom']}>
        <Stack.Screen options={{ title: system.name }} />
        <Text style={[styles.feedbackTitle, themedStyles.feedbackTitle]}>{system.name}</Text>
        <Text style={[styles.feedbackBody, themedStyles.feedbackBody]}>
          WebView native dipakai untuk akses cookie, kamera, dan file upload. Saat dijalankan di
          web, sistem ini dibuka lewat browser tab biasa.
        </Text>
        <Pressable
          style={[styles.primaryButton, themedStyles.primaryButton]}
          onPress={() => Linking.openURL(system.url)}>
          <Text style={[styles.primaryButtonText, themedStyles.primaryButtonText]}>Buka URL</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (permissionState === 'blocked' && system) {
    return (
      <SafeAreaView
        style={[styles.feedbackContainer, themedStyles.feedbackContainer]}
        edges={['top', 'left', 'right', 'bottom']}>
        <Stack.Screen options={{ title: system.name }} />
        <Text style={[styles.feedbackTitle, themedStyles.feedbackTitle]}>
          Izin kamera diperlukan
        </Text>
        <Text style={[styles.feedbackBody, themedStyles.feedbackBody]}>
          {permissionMessage ?? 'Akses kamera belum tersedia untuk WebView ini.'}
        </Text>
        <View style={styles.permissionActions}>
          <Pressable
            style={[styles.primaryButton, themedStyles.primaryButton]}
            onPress={requestNativePermissions}>
            <Text style={[styles.primaryButtonText, themedStyles.primaryButtonText]}>
              Coba Lagi
            </Text>
          </Pressable>
          <Pressable
            style={[styles.secondaryButton, themedStyles.secondaryButton]}
            onPress={() => Linking.openSettings()}>
            <Text style={[styles.secondaryButtonText, themedStyles.secondaryButtonText]}>
              Buka Pengaturan
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, themedStyles.container]}
      edges={['top', 'left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: system?.name ?? 'Memuat sistem...' }} />
      <View style={[styles.webviewStage, themedStyles.webviewStage]}>
        {system && permissionState === 'ready' ? (
          <WebView
            ref={webViewRef}
            source={{ uri: system.url }}
            style={[styles.webview, themedStyles.webview]}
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
            onLoadStart={() => {
              setHasError(false);
              setHasInitialPageLoaded(false);
            }}
            onLoad={() => {
              setHasError(false);
              setHasInitialPageLoaded(true);
            }}
            onError={(event) => {
              const description = event.nativeEvent.description?.trim();
              returnToDashboardWithError(
                'Gagal membuka sistem',
                description
                  ? `Halaman tidak bisa dibuka: ${description}`
                  : 'WebView tidak dapat membuka URL sistem. Periksa alamat atau server tujuan lalu coba lagi.'
              );
            }}
            onHttpError={(event) => {
              const isTopFrame = (event.nativeEvent as { isTopFrame?: boolean }).isTopFrame;
              if (isTopFrame === false) {
                return;
              }

              returnToDashboardWithError(
                'Halaman tidak ditemukan',
                `Server mengembalikan status ${event.nativeEvent.statusCode}. Periksa URL sistem atau ketersediaan server lalu coba lagi.`
              );
            }}
            onOpenWindow={handleOpenWindow}
            onNavigationStateChange={handleNavigationStateChange}
            onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
          />
        ) : null}

        {isLoaderVisible ? (
          <Animated.View style={[styles.loaderOverlay, themedStyles.loaderOverlay, { opacity: loaderOpacity }]}>
            <WebViewSplashLoader colors={colors} />
          </Animated.View>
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
    backgroundColor: 'rgba(2, 6, 23, 0.84)',
    overflow: 'hidden',
    paddingHorizontal: 24,
  },
  loaderContent: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  loaderBackdropArtwork: {
    position: 'absolute',
    width: '74%',
    height: '74%',
  },
  loaderGlow: {
    position: 'absolute',
    width: 204,
    height: 204,
    borderRadius: 999,
  },
  loaderCircle: {
    width: 176,
    height: 176,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 12,
  },
  loaderRing: {
    position: 'absolute',
    width: 148,
    height: 148,
    borderRadius: 999,
    borderWidth: 3,
  },
  loaderBrandBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loaderBrandText: {
    fontSize: 32,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: 0.2,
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


});

function createThemeStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: colors.backgroundMuted,
    },
    webviewStage: {
      backgroundColor: colors.backgroundMuted,
    },
    webview: {
      backgroundColor: colors.surface,
    },
    loaderOverlay: {
      backgroundColor:
        colors.mode === 'dark' ? 'rgba(2, 6, 23, 0.76)' : 'rgba(248, 250, 252, 0.8)',
    },
    feedbackContainer: {
      backgroundColor: colors.backgroundMuted,
    },
    feedbackTitle: {
      color: colors.text,
    },
    feedbackBody: {
      color: colors.textMuted,
    },
    primaryButton: {
      backgroundColor: colors.accent,
    },
    primaryButtonText: {
      color: colors.accentContrast,
    },
    secondaryButton: {
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    secondaryButtonText: {
      color: colors.text,
    },


  });
}







import { useFocusEffect } from '@react-navigation/native';
import { Camera, CameraView, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
  WebViewMessageEvent,
  WebViewNavigation,
  WebViewOpenWindowEvent,
} from 'react-native-webview/lib/WebViewTypes';

import { type AppThemeColors, useAppTheme } from '@/lib/app-theme';
import { setPendingDashboardError } from '@/lib/dashboard-error-store';
import { getStoredSystemById } from '@/lib/system-storage';
import type { SystemItem } from '@/types/system';

type NativeBridgeAction = 'scanQr' | 'takePhoto' | 'pickImage' | 'getCapabilities';
type NativeBridgeStatus = 'success' | 'error' | 'cancelled';
type NativeBridgeRequest = {
  source: 'asm-native-bridge';
  type: 'request';
  action: NativeBridgeAction;
  requestId: string;
  payload?: Record<string, unknown>;
};
type NativeBridgeResponse = {
  source: 'asm-native-bridge';
  type: 'response';
  action: NativeBridgeAction;
  requestId: string;
  status: NativeBridgeStatus;
  payload?: unknown;
  error?: string;
  code?: string;
};
type ScannerState = 'checking' | 'ready' | 'blocked';
type ScannerSession = {
  requestId: string;
};
type NativeImagePayload = {
  uri: string;
  width: number | null;
  height: number | null;
  mimeType: string;
  fileName: string;
  fileSize: number | null;
  base64: string | null;
  dataUrl: string | null;
};
type NativeImagePayloadOptions = {
  includeBase64: boolean;
  includeDataUrl: boolean;
};

const NATIVE_BRIDGE_ACTIONS = ['scanQr', 'takePhoto', 'pickImage', 'getCapabilities'] as const;
const BRIDGE_CAPABILITIES = {
  version: 1,
  actions: [...NATIVE_BRIDGE_ACTIONS],
  fileInputInterception: true,
  qrScanner: true,
  photoCapture: true,
  imagePicker: true,
};
const INTERNAL_WEBVIEW_PROTOCOLS = new Set(['http:', 'https:', 'about:', 'data:', 'blob:']);
const WEBVIEW_BOOTSTRAP_SCRIPT = `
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

    if (window.__asmNativeBridgeReady) {
      return;
    }

    var requestCounter = 0;
    var pendingRequests = {};
    var bridgeCapabilities = {
      version: 1,
      actions: ['scanQr', 'takePhoto', 'pickImage', 'getCapabilities'],
      fileInputInterception: true,
      qrScanner: true,
      photoCapture: true,
      imagePicker: true,
    };

    function createBridgeError(message, code) {
      var error = new Error(message || 'Native action failed.');
      if (code) {
        error.code = code;
      }
      return error;
    }

    function bridgeRequest(action, payload) {
      return new Promise(function (resolve, reject) {
        if (!window.ReactNativeWebView || typeof window.ReactNativeWebView.postMessage !== 'function') {
          reject(createBridgeError('Native bridge belum tersedia.', 'E_BRIDGE_UNAVAILABLE'));
          return;
        }

        requestCounter += 1;
        var requestId = 'asm-' + Date.now() + '-' + requestCounter;
        pendingRequests[requestId] = { resolve: resolve, reject: reject };

        window.ReactNativeWebView.postMessage(
          JSON.stringify({
            source: 'asm-native-bridge',
            type: 'request',
            action: action,
            requestId: requestId,
            payload: payload || {},
          })
        );
      });
    }

    function dispatchBridgeEvent(name, detail) {
      try {
        window.dispatchEvent(new CustomEvent(name, { detail: detail }));
      } catch (error) {
        // ignored
      }
    }

    window.__asmNativeReceive = function (response) {
      if (!response || response.source !== 'asm-native-bridge' || response.type !== 'response') {
        return;
      }

      var pending = pendingRequests[response.requestId];
      if (!pending) {
        dispatchBridgeEvent('asm-native-response', response);
        return;
      }

      delete pendingRequests[response.requestId];
      dispatchBridgeEvent('asm-native-response', response);

      if (response.status === 'success') {
        pending.resolve(response.payload || null);
        return;
      }

      pending.reject(
        createBridgeError(
          response.error || 'Native action failed.',
          response.code || (response.status === 'cancelled' ? 'E_CANCELLED' : 'E_NATIVE_FAILED')
        )
      );
    };

    function resolveFileInput(target) {
      if (!target) {
        return null;
      }

      if (target.matches && target.matches('input[type="file"]')) {
        return target;
      }

      if (!target.closest) {
        return null;
      }

      var input = target.closest('input[type="file"]');
      if (input) {
        return input;
      }

      var label = target.closest('label');
      if (!label) {
        return null;
      }

      if (label.control && label.control.matches && label.control.matches('input[type="file"]')) {
        return label.control;
      }

      var htmlFor = label.getAttribute('for');
      if (!htmlFor) {
        return null;
      }

      var linkedInput = document.getElementById(htmlFor);
      if (linkedInput && linkedInput.matches && linkedInput.matches('input[type="file"]')) {
        return linkedInput;
      }

      return null;
    }

    function parseAcceptTokens(accept) {
      return String(accept || '')
        .toLowerCase()
        .split(',')
        .map(function (token) {
          return token.trim();
        })
        .filter(Boolean);
    }

    function isImageAcceptToken(token) {
      return token === 'image/*' || token.indexOf('image/') === 0;
    }

    function isPureImageAccept(accept) {
      var tokens = parseAcceptTokens(accept);
      return tokens.length > 0 && tokens.every(isImageAcceptToken);
    }

    function shouldUseNativeFileBridge(input) {
      if (!input || String(input.type || '').toLowerCase() !== 'file' || input.disabled || input.multiple) {
        return false;
      }

      var accept = String(input.getAttribute('accept') || '');
      var capture = String(input.getAttribute('capture') || '').toLowerCase();
      if (capture) {
        return !accept || isPureImageAccept(accept);
      }

      if (!accept) {
        return false;
      }

      return isPureImageAccept(accept);
    }

    function chooseNativeFileAction(input) {
      var capture = String(input.getAttribute('capture') || '').toLowerCase();
      if (capture && capture !== 'filesystem') {
        return 'takePhoto';
      }

      return 'pickImage';
    }

    function dataUrlToFile(dataUrl, fileName, mimeType) {
      if (typeof dataUrl !== 'string' || dataUrl.indexOf('base64,') === -1 || typeof File === 'undefined') {
        return null;
      }

      var parts = dataUrl.split(',');
      var inferredMime = mimeType || ((parts[0].match(/data:(.*?);base64/) || [])[1] || 'application/octet-stream');
      var binary = atob(parts[1]);
      var length = binary.length;
      var bytes = new Uint8Array(length);
      for (var index = 0; index < length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }

      return new File([bytes], fileName || ('upload-' + Date.now()), { type: inferredMime });
    }

    function assignAssetToInput(input, asset) {
      if (!input || !asset || typeof DataTransfer === 'undefined') {
        return false;
      }

      var file = dataUrlToFile(asset.dataUrl, asset.fileName, asset.mimeType);
      if (!file) {
        return false;
      }

      try {
        var transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
        input.dispatchEvent(new window.Event('change', { bubbles: true }));
        return true;
      } catch (error) {
        return false;
      }
    }

    function clearBusyFlag(input) {
      if (input && input.dataset) {
        delete input.dataset.asmNativeBusy;
      }
    }

    function bridgeFileInput(input) {
      if (!shouldUseNativeFileBridge(input)) {
        return false;
      }

      if (input.dataset && input.dataset.asmNativeBusy === '1') {
        return true;
      }

      if (input.dataset) {
        input.dataset.asmNativeBusy = '1';
      }

      var action = chooseNativeFileAction(input);
      bridgeRequest(action, {
        source: 'file-input',
        accept: String(input.getAttribute('accept') || ''),
        capture: String(input.getAttribute('capture') || ''),
        multiple: !!input.multiple,
        includeDataUrl: true,
        includeBase64: false,
      })
        .then(function (asset) {
          var assigned = assignAssetToInput(input, asset);
          if (!assigned) {
            dispatchBridgeEvent('asm-native-file-selected', {
              action: action,
              asset: asset,
              assignedToInput: false,
            });
          }
        })
        .catch(function (error) {
          dispatchBridgeEvent('asm-native-file-error', {
            action: action,
            message: error && error.message ? error.message : 'Native file action failed.',
            code: error && error.code ? error.code : 'E_NATIVE_FILE_FAILED',
          });
        })
        .finally(function () {
          clearBusyFlag(input);
        });

      return true;
    }

    var originalInputClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      if (bridgeFileInput(this)) {
        return;
      }

      return originalInputClick.apply(this, arguments);
    };

    document.addEventListener(
      'click',
      function (event) {
        var fileInput = resolveFileInput(event.target);
        if (!fileInput) {
          return;
        }

        if (!shouldUseNativeFileBridge(fileInput)) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        bridgeFileInput(fileInput);
      },
      true
    );

    window.ASMDigitalNative = Object.assign({}, window.ASMDigitalNative || {}, {
      version: 1,
      capabilities: bridgeCapabilities,
      scanQr: function (payload) {
        return bridgeRequest('scanQr', payload);
      },
      takePhoto: function (payload) {
        return bridgeRequest('takePhoto', payload);
      },
      pickImage: function (payload) {
        return bridgeRequest('pickImage', payload);
      },
      getCapabilities: function () {
        return Promise.resolve(bridgeCapabilities);
      },
    });

    window.__asmNativeBridgeReady = true;
    dispatchBridgeEvent('asm-native-ready', bridgeCapabilities);
  })();
  true;
`;

function isNativeBridgeAction(value: string): value is NativeBridgeAction {
  return NATIVE_BRIDGE_ACTIONS.some((action) => action === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseBridgeRequest(raw: string): NativeBridgeRequest | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return null;
    }

    if (
      parsed.source !== 'asm-native-bridge' ||
      parsed.type !== 'request' ||
      typeof parsed.action !== 'string' ||
      !isNativeBridgeAction(parsed.action) ||
      typeof parsed.requestId !== 'string'
    ) {
      return null;
    }

    return {
      source: 'asm-native-bridge',
      type: 'request',
      action: parsed.action,
      requestId: parsed.requestId,
      payload: isRecord(parsed.payload) ? parsed.payload : undefined,
    };
  } catch {
    return null;
  }
}

function mimeTypeToExtension(mimeType: string) {
  const [, subtype = 'jpg'] = mimeType.split('/');
  return subtype.replace(/[^a-z0-9]+/gi, '') || 'jpg';
}

function getPayloadBooleanFlag(payload: Record<string, unknown> | undefined, key: string) {
  return payload?.[key] === true;
}

function buildNativeImagePayload(
  asset: ImagePicker.ImagePickerAsset,
  options: NativeImagePayloadOptions
): NativeImagePayload {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const extension = mimeTypeToExtension(mimeType);
  const fileName = asset.fileName ?? `capture-${Date.now()}.${extension}`;
  const rawBase64 = asset.base64 ?? null;
  const dataUrl = options.includeDataUrl && rawBase64 ? `data:${mimeType};base64,${rawBase64}` : null;
  const base64 = options.includeBase64 ? rawBase64 : null;

  return {
    uri: asset.uri,
    width: asset.width ?? null,
    height: asset.height ?? null,
    mimeType,
    fileName,
    fileSize: asset.fileSize ?? null,
    base64,
    dataUrl,
  };
}

function buildBridgeResponseScript(response: NativeBridgeResponse) {
  const serializedResponse = JSON.stringify(response);
  return `
    (function () {
      var response = ${serializedResponse};
      if (typeof window.__asmNativeReceive === 'function') {
        window.__asmNativeReceive(response);
      } else {
        try {
          window.dispatchEvent(new CustomEvent('asm-native-response', { detail: response }));
        } catch (error) {
          // ignored
        }
      }
    })();
    true;
  `;
}

function shouldLoadInsideWebView(url: string) {
  if (url === 'about:blank') {
    return true;
  }

  const protocolMatch = url.match(/^([a-z][a-z0-9+.-]*:)/i);
  return protocolMatch ? INTERNAL_WEBVIEW_PROTOCOLS.has(protocolMatch[1].toLowerCase()) : true;
}

function WebViewSplashLoader({ colors }: { colors: AppThemeColors }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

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

    pulseLoop.start();
    spinLoop.start();

    return () => {
      pulseLoop.stop();
      spinLoop.stop();
      pulse.stopAnimation();
      spin.stopAnimation();
      pulse.setValue(0);
      spin.setValue(0);
    };
  }, [pulse, spin]);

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
            borderColor:
              colors.mode === 'dark' ? 'rgba(96, 165, 250, 0.2)' : 'rgba(37, 99, 235, 0.12)',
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
  const activeBridgeRequestIdRef = useRef<string | null>(null);
  const loaderOpacity = useRef(new Animated.Value(1)).current;
  const wasShowingLoaderRef = useRef(true);
  const hasResolvedInitialLoadRef = useRef(false);
  const [isLoaderVisible, setIsLoaderVisible] = useState(true);
  const [system, setSystem] = useState<SystemItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [hasInitialPageLoaded, setHasInitialPageLoaded] = useState(false);
  const [scannerSession, setScannerSession] = useState<ScannerSession | null>(null);
  const [scannerState, setScannerState] = useState<ScannerState>('checking');
  const [scannerMessage, setScannerMessage] = useState<string | null>(null);
  const [isScannerLocked, setIsScannerLocked] = useState(false);

  const emitBridgeResponse = useCallback((response: NativeBridgeResponse) => {
    webViewRef.current?.injectJavaScript(buildBridgeResponseScript(response));
  }, []);

  const emitBridgeSuccess = useCallback(
    (requestId: string, action: NativeBridgeAction, payload: unknown) => {
      emitBridgeResponse({
        source: 'asm-native-bridge',
        type: 'response',
        action,
        requestId,
        status: 'success',
        payload,
      });
    },
    [emitBridgeResponse]
  );

  const emitBridgeError = useCallback(
    (requestId: string, action: NativeBridgeAction, error: string, code = 'E_NATIVE_FAILED') => {
      emitBridgeResponse({
        source: 'asm-native-bridge',
        type: 'response',
        action,
        requestId,
        status: 'error',
        error,
        code,
      });
    },
    [emitBridgeResponse]
  );

  const emitBridgeCancelled = useCallback(
    (requestId: string, action: NativeBridgeAction, error: string, code = 'E_CANCELLED') => {
      emitBridgeResponse({
        source: 'asm-native-bridge',
        type: 'response',
        action,
        requestId,
        status: 'cancelled',
        error,
        code,
      });
    },
    [emitBridgeResponse]
  );

  const closeScannerOverlay = useCallback(() => {
    setScannerSession(null);
    setScannerState('checking');
    setScannerMessage(null);
    setIsScannerLocked(false);
  }, []);

  const releaseBridgeLock = useCallback((requestId: string) => {
    if (activeBridgeRequestIdRef.current === requestId) {
      activeBridgeRequestIdRef.current = null;
    }
  }, []);

  const beginBridgeAction = useCallback(
    (request: NativeBridgeRequest) => {
      if (
        activeBridgeRequestIdRef.current &&
        activeBridgeRequestIdRef.current !== request.requestId
      ) {
        emitBridgeError(
          request.requestId,
          request.action,
          'Aksi native lain masih berjalan. Selesaikan atau tutup dulu proses sebelumnya.',
          'E_NATIVE_BUSY'
        );
        return false;
      }

      activeBridgeRequestIdRef.current = request.requestId;
      return true;
    },
    [emitBridgeError]
  );

  const requestScannerPermission = useCallback(async () => {
    setScannerState('checking');
    setScannerMessage(null);

    try {
      const currentPermission = await Camera.getCameraPermissionsAsync();
      const permission = currentPermission.granted
        ? currentPermission
        : await Camera.requestCameraPermissionsAsync();

      if (!permission.granted) {
        setScannerState('blocked');
        setScannerMessage('Izin kamera diperlukan untuk scan QR native dari aplikasi.');
        return;
      }

      setScannerState('ready');
    } catch {
      setScannerState('blocked');
      setScannerMessage('Akses kamera belum tersedia. Coba lagi atau buka pengaturan aplikasi.');
    }
  }, []);

  const cancelScannerSession = useCallback(
    (message = 'Pemindaian QR dibatalkan.') => {
      if (!scannerSession) {
        closeScannerOverlay();
        return;
      }

      emitBridgeCancelled(scannerSession.requestId, 'scanQr', message);
      releaseBridgeLock(scannerSession.requestId);
      closeScannerOverlay();
    },
    [closeScannerOverlay, emitBridgeCancelled, releaseBridgeLock, scannerSession]
  );

  const handleScannerResult = useCallback(
    ({ data, type }: BarcodeScanningResult) => {
      if (!scannerSession || isScannerLocked) {
        return;
      }

      setIsScannerLocked(true);
      emitBridgeSuccess(scannerSession.requestId, 'scanQr', {
        data,
        type,
        scannedAt: new Date().toISOString(),
      });
      releaseBridgeLock(scannerSession.requestId);
      closeScannerOverlay();
    },
    [closeScannerOverlay, emitBridgeSuccess, isScannerLocked, releaseBridgeLock, scannerSession]
  );

  const openNativeScanner = useCallback(
    async (request: NativeBridgeRequest) => {
      if (!beginBridgeAction(request)) {
        return;
      }

      setScannerSession({ requestId: request.requestId });
      setIsScannerLocked(false);
      void requestScannerPermission();
    },
    [beginBridgeAction, requestScannerPermission]
  );

  const runNativeImageAction = useCallback(
    async (request: NativeBridgeRequest) => {
      if (!beginBridgeAction(request)) {
        return;
      }

      try {
        const shouldIncludeDataUrl =
          request.payload?.source === 'file-input' ||
          getPayloadBooleanFlag(request.payload, 'includeDataUrl');
        const shouldIncludeBase64 = getPayloadBooleanFlag(request.payload, 'includeBase64');
        const shouldReadBase64 = shouldIncludeDataUrl || shouldIncludeBase64;

        if (request.action === 'takePhoto') {
          const currentPermission = await ImagePicker.getCameraPermissionsAsync();
          const permission = currentPermission.granted
            ? currentPermission
            : await ImagePicker.requestCameraPermissionsAsync();

          if (!permission.granted) {
            emitBridgeError(
              request.requestId,
              request.action,
              'Izin kamera diperlukan untuk mengambil foto dari aplikasi.',
              'E_CAMERA_PERMISSION_DENIED'
            );
            return;
          }

          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            allowsEditing: false,
            quality: 0.65,
            base64: shouldReadBase64,
            exif: false,
          });

          if (result.canceled || !result.assets?.length) {
            emitBridgeCancelled(request.requestId, request.action, 'Pengambilan foto dibatalkan.');
            return;
          }

          emitBridgeSuccess(
            request.requestId,
            request.action,
            buildNativeImagePayload(result.assets[0], {
              includeBase64: shouldIncludeBase64,
              includeDataUrl: shouldIncludeDataUrl,
            })
          );
          return;
        }

        const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
        const permission = currentPermission.granted
          ? currentPermission
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (!permission.granted) {
          emitBridgeError(
            request.requestId,
            request.action,
            'Izin galeri diperlukan untuk memilih foto dari perangkat.',
            'E_MEDIA_LIBRARY_PERMISSION_DENIED'
          );
          return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 0.7,
          base64: shouldReadBase64,
          exif: false,
        });

        if (result.canceled || !result.assets?.length) {
          emitBridgeCancelled(request.requestId, request.action, 'Pemilihan gambar dibatalkan.');
          return;
        }

        emitBridgeSuccess(
          request.requestId,
          request.action,
          buildNativeImagePayload(result.assets[0], {
            includeBase64: shouldIncludeBase64,
            includeDataUrl: shouldIncludeDataUrl,
          })
        );
      } catch {
        emitBridgeError(
          request.requestId,
          request.action,
          request.action === 'takePhoto'
            ? 'Kamera native belum bisa dibuka sekarang.'
            : 'Galeri native belum bisa dibuka sekarang.'
        );
      } finally {
        releaseBridgeLock(request.requestId);
      }
    },
    [beginBridgeAction, emitBridgeCancelled, emitBridgeError, emitBridgeSuccess, releaseBridgeLock]
  );

  const handleBridgeRequest = useCallback(
    async (request: NativeBridgeRequest) => {
      if (request.action === 'getCapabilities') {
        emitBridgeSuccess(request.requestId, request.action, BRIDGE_CAPABILITIES);
        return;
      }

      if (request.action === 'scanQr') {
        await openNativeScanner(request);
        return;
      }

      await runNativeImageAction(request);
    },
    [emitBridgeSuccess, openNativeScanner, runNativeImageAction]
  );

  const handleWebViewMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const request = parseBridgeRequest(event.nativeEvent.data);
      if (!request) {
        return;
      }

      void handleBridgeRequest(request);
    },
    [handleBridgeRequest]
  );

  const markInitialPageLoaded = useCallback(() => {
    if (hasHandledFatalErrorRef.current || hasResolvedInitialLoadRef.current) {
      return;
    }

    hasResolvedInitialLoadRef.current = true;
    setHasError(false);
    setHasInitialPageLoaded(true);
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
    if (!system) {
      return;
    }

    hasResolvedInitialLoadRef.current = false;
    setHasError(false);
    setHasInitialPageLoaded(false);
  }, [system]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') {
        return undefined;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (scannerSession) {
          cancelScannerSession();
          return true;
        }

        if (!canGoBack) {
          return false;
        }

        webViewRef.current?.goBack();
        return true;
      });

      return () => {
        subscription.remove();
      };
    }, [canGoBack, cancelScannerSession, scannerSession])
  );

  const returnToDashboardWithError = useCallback(
    (title: string, message: string) => {
      if (hasHandledFatalErrorRef.current) {
        return;
      }

      hasHandledFatalErrorRef.current = true;
      activeBridgeRequestIdRef.current = null;
      closeScannerOverlay();
      setPendingDashboardError({ title, message });
      setHasError(true);
      setHasInitialPageLoaded(true);
      router.dismissTo('/');
    },
    [closeScannerOverlay, router]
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

  const shouldShowLoader = !hasError && (isLoading || !hasInitialPageLoaded);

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

  const handleNavigationStateChange = useCallback((state: WebViewNavigation) => {
    setCanGoBack(state.canGoBack);
  }, []);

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
          Bridge native kamera dan upload hanya aktif di app Android atau iPhone. Saat dijalankan di
          browser, sistem ini tetap dibuka lewat tab biasa.
        </Text>
        <Pressable
          style={[styles.primaryButton, themedStyles.primaryButton]}
          onPress={() => Linking.openURL(system.url)}>
          <Text style={[styles.primaryButtonText, themedStyles.primaryButtonText]}>Buka URL</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, themedStyles.container]}
      edges={['top', 'left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: system?.name ?? 'Memuat sistem...' }} />
      <View style={[styles.webviewStage, themedStyles.webviewStage]}>
        {system ? (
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
            injectedJavaScriptBeforeContentLoaded={WEBVIEW_BOOTSTRAP_SCRIPT}
            injectedJavaScript={WEBVIEW_BOOTSTRAP_SCRIPT}
            onMessage={handleWebViewMessage}
            onLoadStart={() => {
              if (!hasResolvedInitialLoadRef.current) {
                setHasError(false);
                setHasInitialPageLoaded(false);
              }
            }}
            onLoadProgress={(event) => {
              if (
                !hasResolvedInitialLoadRef.current &&
                event.nativeEvent.progress >= 0.45 &&
                !hasHandledFatalErrorRef.current
              ) {
                markInitialPageLoaded();
              }
            }}
            onLoad={() => {
              markInitialPageLoaded();
            }}
            onLoadEnd={() => {
              webViewRef.current?.injectJavaScript(WEBVIEW_BOOTSTRAP_SCRIPT);
              markInitialPageLoaded();
            }}
            onError={(event) => {
              const description = event.nativeEvent.description?.trim();
              const normalizedDescription = description?.toUpperCase();
              const message = normalizedDescription?.includes('ERR_CLEARTEXT_NOT_PERMITTED')
                ? 'Koneksi HTTP ke server ini masih diblokir oleh build Android yang terpasang. Jika ini server LAN atau IP lokal, pakai URL http:// lalu install ulang build terbaru yang sudah membawa izin cleartext traffic.'
                : description
                  ? `Halaman tidak bisa dibuka: ${description}`
                  : 'WebView tidak dapat membuka URL sistem. Periksa alamat atau server tujuan lalu coba lagi.';

              returnToDashboardWithError('Gagal membuka sistem', message);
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
          <Animated.View
            style={[styles.loaderOverlay, themedStyles.loaderOverlay, { opacity: loaderOpacity }]}>
            <WebViewSplashLoader colors={colors} />
          </Animated.View>
        ) : null}

        {scannerSession ? (
          <View style={[styles.scannerOverlay, themedStyles.scannerOverlay]}>
            <SafeAreaView style={styles.scannerScreen} edges={['top', 'left', 'right', 'bottom']}>
              <View style={styles.scannerHeader}>
                <View style={styles.scannerHeaderTextBlock}>
                  <Text style={styles.scannerTitle}>Scan QR Native</Text>
                  <Text style={styles.scannerSubtitle}>
                    Kamera perangkat dibuka dari aplikasi agar tetap bisa dipakai meski halaman web
                    berjalan di HTTP.
                  </Text>
                </View>
                <Pressable style={styles.scannerCloseButton} onPress={() => cancelScannerSession()}>
                  <Text style={styles.scannerCloseText}>Tutup</Text>
                </Pressable>
              </View>

              {scannerState === 'ready' ? (
                <View style={styles.scannerBody}>
                  <View style={styles.cameraFrame}>
                    <CameraView
                      facing="back"
                      onBarcodeScanned={handleScannerResult}
                      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                      style={styles.cameraView}
                    />
                    <View style={[styles.cameraOverlay, themedStyles.cameraOverlay]}>
                      <View style={[styles.cameraGuide, themedStyles.cameraGuide]} />
                    </View>
                  </View>
                  <Text style={styles.scannerHelperText}>
                    Arahkan kamera ke QR code. Hasil scan akan dikirim balik ke halaman web.
                  </Text>
                </View>
              ) : scannerState === 'checking' ? (
                <View style={styles.scannerCenteredState}>
                  <ActivityIndicator size="large" color={colors.accent} />
                  <Text style={styles.scannerErrorTitle}>Menyiapkan kamera</Text>
                  <Text style={styles.scannerErrorText}>
                    Izin kamera sedang dicek sebelum scanner native dibuka.
                  </Text>
                </View>
              ) : (
                <View style={styles.scannerCenteredState}>
                  <Text style={styles.scannerErrorTitle}>Izin kamera dibutuhkan</Text>
                  <Text style={styles.scannerErrorText}>
                    {scannerMessage ??
                      'Akses kamera belum tersedia untuk scan QR native dari aplikasi.'}
                  </Text>
                  <View style={styles.scannerButtonStack}>
                    <Pressable
                      style={[styles.primaryButton, themedStyles.primaryButton]}
                      onPress={() => {
                        void requestScannerPermission();
                      }}>
                      <Text style={[styles.primaryButtonText, themedStyles.primaryButtonText]}>
                        Coba Lagi
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.secondaryWideButton, themedStyles.secondaryWideButton]}
                      onPress={() => Linking.openSettings()}>
                      <Text
                        style={[styles.secondaryWideButtonText, themedStyles.secondaryWideButtonText]}>
                        Buka Pengaturan
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </SafeAreaView>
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
  scannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
  },
  scannerScreen: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.92)',
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  scannerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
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
    color: '#cbd5e1',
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
    width: '100%',
    maxWidth: 420,
    aspectRatio: 0.82,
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
    width: '56%',
    aspectRatio: 1,
    maxWidth: 220,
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
    textAlign: 'center',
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
    scannerOverlay: {
      backgroundColor: colors.overlay,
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
    secondaryWideButton: {
      borderColor: colors.border,
      backgroundColor: colors.mode === 'dark' ? colors.surfaceAlt : 'transparent',
    },
    secondaryWideButtonText: {
      color: colors.mode === 'dark' ? '#e2e8f0' : colors.text,
    },
    cameraOverlay: {
      backgroundColor: colors.scannerOverlay,
    },
    cameraGuide: {
      borderColor: colors.scannerBorder,
    },
  });
}


















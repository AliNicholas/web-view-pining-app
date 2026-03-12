import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppThemeProvider, useAppTheme } from '@/lib/app-theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const LAUNCH_SPLASH_VISIBLE_MS = 1500;
const LAUNCH_SPLASH_EXIT_MS = 360;

function ThemeToggleButton() {
  const { colors, mode, toggleMode } = useAppTheme();

  return (
    <Pressable
      accessibilityLabel={mode === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
      style={[
        styles.themeToggle,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderSoft,
          shadowColor: colors.shadow,
        },
      ]}
      onPress={toggleMode}>
      <MaterialCommunityIcons
        name={mode === 'dark' ? 'weather-sunny' : 'moon-waning-crescent'}
        size={18}
        color={colors.accent}
      />
    </Pressable>
  );
}

type LaunchSplashOverlayProps = {
  onHidden: Dispatch<SetStateAction<boolean>>;
};

function LaunchSplashOverlay({ onHidden }: LaunchSplashOverlayProps) {
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  const orbitReverse = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const orbitLoop = Animated.loop(
      Animated.timing(orbit, {
        toValue: 1,
        duration: 3400,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const orbitReverseLoop = Animated.loop(
      Animated.timing(orbitReverse, {
        toValue: 1,
        duration: 2600,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const shimmerLoop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    orbitLoop.start();
    orbitReverseLoop.start();
    shimmerLoop.start();

    const animationFrame = requestAnimationFrame(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
    });

    const exitTimer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: LAUNCH_SPLASH_EXIT_MS,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(overlayScale, {
          toValue: 1.04,
          duration: LAUNCH_SPLASH_EXIT_MS,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]).start(() => {
        onHidden(false);
      });
    }, LAUNCH_SPLASH_VISIBLE_MS);

    return () => {
      cancelAnimationFrame(animationFrame);
      clearTimeout(exitTimer);
      pulseLoop.stop();
      orbitLoop.stop();
      orbitReverseLoop.stop();
      shimmerLoop.stop();
    };
  }, [onHidden, orbit, orbitReverse, overlayOpacity, overlayScale, pulse, shimmer]);

  const orbitRotation = orbit.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const orbitReverseRotation = orbitReverse.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.05],
  });

  const pulseGlow = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.28, 0.62],
  });

  const shimmerTranslateX = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-120, 120],
  });

  return (
    <Animated.View style={[styles.launchOverlay, { opacity: overlayOpacity }]}>
      <Animated.View
        style={[
          styles.launchOverlayScale,
          {
            transform: [{ scale: overlayScale }],
          },
        ]}>
        <LinearGradient
          colors={['#020617', '#0b1f54', '#173f95']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <Animated.View
          style={[
            styles.launchNebula,
            styles.launchNebulaTop,
            {
              opacity: pulseGlow,
              transform: [{ scale: pulseScale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.launchNebula,
            styles.launchNebulaBottom,
            {
              transform: [{ scale: pulseScale }],
            },
          ]}
        />
        <View style={styles.launchVignette} />
        <View style={styles.launchContent}>
          <Animated.View
            style={[
              styles.launchOrbitalRing,
              styles.launchOrbitalRingOuter,
              {
                transform: [{ rotate: orbitRotation }, { scale: pulseScale }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.launchOrbitalRing,
              styles.launchOrbitalRingInner,
              {
                transform: [{ rotate: orbitReverseRotation }],
              },
            ]}
          />
          <Animated.View style={[styles.launchCore, { transform: [{ scale: pulseScale }] }]}>
            <Text style={styles.launchEyebrow}>ASM Digital</Text>
            <Text style={styles.launchTitle}>Memuat Sistem</Text>
            <View style={styles.launchProgressTrack}>
              <Animated.View
                style={[
                  styles.launchProgressBeam,
                  {
                    transform: [{ translateX: shimmerTranslateX }],
                  },
                ]}
              />
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function RootNavigator() {
  const { colors, mode } = useAppTheme();
  const [isLaunchSplashVisible, setIsLaunchSplashVisible] = useState(true);

  return (
    <>
      <Stack>
        <Stack.Screen
          name="index"
          options={{
            title: 'ASM Digital',
            headerBackVisible: false,
            headerShadowVisible: false,
            headerStyle: {
              backgroundColor: colors.background,
            },
            headerTintColor: colors.accent,
            headerTitleStyle: {
              color: colors.accent,
              fontSize: 24,
              fontWeight: '800',
            },
            headerRight: () => <ThemeToggleButton />,
            contentStyle: {
              backgroundColor: colors.background,
            },
          }}
        />
        <Stack.Screen
          name="system/[id]"
          options={{
            headerShown: false,
            contentStyle: {
              backgroundColor: colors.backgroundMuted,
            },
          }}
        />
      </Stack>
      {isLaunchSplashVisible ? <LaunchSplashOverlay onHidden={setIsLaunchSplashVisible} /> : null}
      <StatusBar style={isLaunchSplashVisible || mode === 'dark' ? 'light' : 'dark'} />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <RootNavigator />
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  themeToggle: {
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 4,
  },
  launchOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
  },
  launchOverlayScale: {
    flex: 1,
  },
  launchNebula: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: 'rgba(125, 211, 252, 0.15)',
  },
  launchNebulaTop: {
    width: 360,
    height: 360,
    top: -120,
    right: -90,
  },
  launchNebulaBottom: {
    width: 420,
    height: 420,
    bottom: -170,
    left: -130,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
  },
  launchVignette: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(2, 6, 23, 0.2)',
  },
  launchContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  launchOrbitalRing: {
    position: 'absolute',
    borderRadius: 999,
    borderColor: 'rgba(191, 219, 254, 0.45)',
  },
  launchOrbitalRingOuter: {
    width: 290,
    height: 290,
    borderWidth: 3,
    borderTopColor: '#93c5fd',
    borderRightColor: '#60a5fa',
    borderBottomColor: 'rgba(147, 197, 253, 0.1)',
    borderLeftColor: 'rgba(147, 197, 253, 0.1)',
  },
  launchOrbitalRingInner: {
    width: 236,
    height: 236,
    borderWidth: 2,
    borderTopColor: 'rgba(191, 219, 254, 0.15)',
    borderRightColor: '#bfdbfe',
    borderBottomColor: '#60a5fa',
    borderLeftColor: 'rgba(191, 219, 254, 0.15)',
  },
  launchCore: {
    width: 210,
    height: 210,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(2, 6, 23, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(191, 219, 254, 0.22)',
    shadowColor: '#0f172a',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 14,
  },
  launchEyebrow: {
    color: 'rgba(191, 219, 254, 0.85)',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 2.8,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  launchTitle: {
    color: '#eff6ff',
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 22,
  },
  launchProgressTrack: {
    width: 126,
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(147, 197, 253, 0.12)',
  },
  launchProgressBeam: {
    width: 72,
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#bfdbfe',
    opacity: 0.96,
  },
});

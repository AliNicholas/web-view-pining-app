import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet } from 'react-native';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppThemeProvider, useAppTheme } from '@/lib/app-theme';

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

function RootNavigator() {
  const { colors, mode } = useAppTheme();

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
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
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
});




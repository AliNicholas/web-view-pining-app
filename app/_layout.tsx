import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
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
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

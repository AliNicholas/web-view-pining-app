import { Platform, UnavailabilityError, requireOptionalNativeModule } from 'expo-modules-core';

export type ScreenPinningState = 'unsupported' | 'none' | 'pinned' | 'locked';

type ExpoScreenPinningModuleType = {
  getScreenPinningStateAsync(): Promise<ScreenPinningState>;
  startScreenPinningAsync(): Promise<ScreenPinningState>;
  stopScreenPinningAsync(): Promise<ScreenPinningState>;
  isDeviceSecureAsync(): Promise<boolean>;
};

const ExpoScreenPinning = requireOptionalNativeModule<ExpoScreenPinningModuleType>('ExpoScreenPinning');

export async function getScreenPinningStateAsync(): Promise<ScreenPinningState> {
  if (Platform.OS !== 'android' || !ExpoScreenPinning?.getScreenPinningStateAsync) {
    return 'unsupported';
  }

  return ExpoScreenPinning.getScreenPinningStateAsync();
}

export async function isDeviceSecureAsync(): Promise<boolean> {
  if (Platform.OS !== 'android' || !ExpoScreenPinning?.isDeviceSecureAsync) {
    return false;
  }

  return ExpoScreenPinning.isDeviceSecureAsync();
}

export async function startScreenPinningAsync(): Promise<ScreenPinningState> {
  if (Platform.OS !== 'android' || !ExpoScreenPinning?.startScreenPinningAsync) {
    throw new UnavailabilityError('ScreenPinning', 'startScreenPinningAsync');
  }

  return ExpoScreenPinning.startScreenPinningAsync();
}

export async function stopScreenPinningAsync(): Promise<ScreenPinningState> {
  if (Platform.OS !== 'android' || !ExpoScreenPinning?.stopScreenPinningAsync) {
    throw new UnavailabilityError('ScreenPinning', 'stopScreenPinningAsync');
  }

  return ExpoScreenPinning.stopScreenPinningAsync();
}

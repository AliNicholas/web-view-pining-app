npx expo start -c
eas login --sso
eas build:configure

eas build --platform android --profile preview

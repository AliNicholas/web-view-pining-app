npx expo start -c
eas login --sso
eas build:configure

eas build --platform android --profile preview
eas build --platform android --profile production
eas build --platform android --profile production --local
eas build --platform android --profile preview --clear-cache

# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   cp .env.example .env.local
   # Optionally set EXPO_PUBLIC_API_URL as the initial backend address.
   npx expo start
   ```

### API address

The server address is entered on a separate connection screen before device
provisioning and login, then saved on the tablet. `EXPO_PUBLIC_API_URL` is an
optional initial value for local development or the EAS build environment. The
value may include `/api/v1`; the app adds it when omitted.

For a physical tablet, use an address reachable from the tablet network.
`localhost` only works when the backend runs on the same device (or for the web
build on the development computer). `EXPO_PUBLIC_*` values are visible in the
client bundle, so never put device secrets or tokens in them.

### API diagnostics

Request logging is enabled in development. To include real access/refresh tokens,
device secrets and other sensitive request data, set this local-only flag and
restart Expo with a cleared cache:

```bash
EXPO_PUBLIC_API_LOG_SECRETS=1
npx expo start --clear
```

Never enable this flag in a shared or production build. Remove it after debugging.

### Android location and maps

On Android, Expo Go supports the app's foreground location flow. Expo Go does
not support the foreground/background location services used for continuous
tracking, so the app deliberately falls back to updates while it is open. Use
an EAS development build to verify background tracking.

The Android and web map bundles the Leaflet engine with the app, so the route,
markers, and an offline schematic background open without downloading map code.
When a network is available, the default OpenStreetMap raster tiles replace the
schematic background. No Google Maps API key or WebGL support is required.
Hospital geocoding and precise road routing still require network access to
Nominatim and OSRM respectively; a straight route remains available offline.

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

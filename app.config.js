module.exports = {
  expo: {
    name: 'GridTrace',
    slug: 'powergrid-line-record',
    version: '1.0.0',
    orientation: 'portrait',
    scheme: 'gridtrace',
    userInterfaceStyle: 'automatic',
    icon: './assets/icon.png',
    splash: {
      image: './assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#0B192C',
    },
    android: {
      package: 'in.powergrid.gridtrace',
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0B192C',
      },
      permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    },
    plugins: [
      'expo-router',
      'expo-status-bar',
      'expo-font',
      '@maplibre/maplibre-react-native',
      'expo-sqlite',
      'expo-image',
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'GridTrace uses your location to show your position relative to transmission towers, calculate distances, and locate the nearest tower during patrolling.',
        },
      ],
      [
        'expo-document-picker',
        {
          iCloudContainerEnvironment: 'Production',
        },
      ],
    ],
    experiments: {
      typedRoutes: false,
    },
  },
};

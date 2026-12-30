module.exports = {
  expo: {
    name: 'GridTrace',
    slug: 'powergrid-line-record',
    version: '1.1.0',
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
      versionCode: 2,
      allowBackup: false,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0B192C',
      },
      permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
      blockedPermissions: [
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.RECORD_AUDIO',
      ],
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
    extra: {
      eas: {
        projectId: '52e4e4df-3b64-4ed2-9e2b-c7d0e81b7b28',
      },
    },
  },
};

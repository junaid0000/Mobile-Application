import React from 'react';
import { Image, View, Text, Platform } from 'react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LoginScreen from './screens/LoginScreen';
import SignupScreen from './screens/SignupScreen';
import AdminDashboard from './screens/AdminDashboard';
import SellerDashboard from './screens/SellerDashboard';
import AppointmentsScreen from './screens/AppointmentsScreen';
import OfficeChatScreen from './screens/OfficeChatScreen';
import StockUsatoScreen from './screens/StockUsatoScreen';
import PortalHubScreen from './screens/PortalHubScreen';
import PortalListScreen from './screens/PortalListScreen';
import PortalCarDetailScreen from './screens/PortalCarDetailScreen';
import PortalShowcaseScreen from './screens/PortalShowcaseScreen';
import PortalShowcaseDetailScreen from './screens/PortalShowcaseDetailScreen';
import SegnalatoreScreen from './screens/SegnalatoreScreen';
import AdminSegnalatoriScreen from './screens/AdminSegnalatoriScreen';
import QrPreventivoScreen from './screens/QrPreventivoScreen';
import CommercianteScreen from './screens/CommercianteScreen';
import MainTabNavigator from './navigation/MainTabNavigator';

import * as Updates from 'expo-updates';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();
const PUBLIC_WEB_ROUTES = new Set(['Login', 'Signup', 'QrPreventivo']);

function clearWebSession() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem('rossomandi_active_session');
      window.sessionStorage.removeItem('rossomandi_active_user');
    } catch (e) {}
  }
}

function forceLoginScreen() {
  clearWebSession();
  if (navigationRef.isReady()) {
    const current = navigationRef.getCurrentRoute();
    if (current?.name !== 'Login') {
      navigationRef.reset({ index: 0, routes: [{ name: 'Login' }] });
    }
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history) {
    try {
      if (window.location.pathname !== '/' || window.location.search) {
        window.history.replaceState(null, '', '/');
      }
    } catch (e) {}
  }
}

function enforceWebAuthGuard() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !navigationRef.isReady()) {
    return;
  }
  const current = navigationRef.getCurrentRoute();
  const routeName = current?.name;
  if (!routeName) return;

  // Whenever user returns to Login screen, clear active session so browser Forward can NEVER re-enter
  if (routeName === 'Login') {
    clearWebSession();
    return;
  }

  // Public screens (Signup, QR Preventivo) do not require login
  if (PUBLIC_WEB_ROUTES.has(routeName)) {
    return;
  }

  // Every other screen is protected: require active sessionStorage token
  const activeSession = window.sessionStorage?.getItem('rossomandi_active_session');
  if (!activeSession) {
    forceLoginScreen();
  }
}

const linking = {
  prefixes: [
    'https://rossomandi-auto-srl.vercel.app',
    'https://rossomandi-backend.vercel.app',
    'http://localhost:5000',
    'http://localhost:8081',
    'mobile://',
  ],
  config: {
    screens: {
      Login: '',
      Signup: 'signup',
      AdminDashboard: 'admin',
      SellerDashboard: 'seller',
      Appointments: 'appointments',
      OfficeChat: 'chat',
      StockUsato: 'stock',
      PortalHub: 'hub',
      PortalShowcase: 'portale',
      PortalShowcaseDetail: 'portale/:id',
      SegnalatoreScreen: 'segnalatore',
      AdminSegnalatori: 'admin-segnalatori',
      QrPreventivo: 'preventivo-qr',
      Commerciante: 'commerciante',
    },
  },
};

export default function App() {
  React.useEffect(() => {
    async function checkForUpdates() {
      if (Platform.OS !== 'web' && !__DEV__) {
        try {
          const update = await Updates.checkForUpdateAsync();
          if (update.isAvailable) {
            await Updates.fetchUpdateAsync();
            await Updates.reloadAsync();
          }
        } catch (e) {
          console.log('Update check note:', e.message);
        }
      }
    }
    checkForUpdates();
  }, []);

  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    // If user left the application (e.g., pressed Back to outside website/New Tab)
    // and then pressed Forward/Back to come back in, force fresh re-login!
    const handlePageShow = (event) => {
      try {
        const navEntries = window.performance?.getEntriesByType?.('navigation');
        const navType = navEntries && navEntries[0] ? navEntries[0].type : '';
        const isPublicPath =
          window.location.pathname === '/' ||
          window.location.pathname.startsWith('/signup') ||
          window.location.pathname.startsWith('/preventivo-qr');

        if ((event?.persisted || navType === 'back_forward') && !isPublicPath) {
          forceLoginScreen();
          return;
        }
      } catch (e) {}
      enforceWebAuthGuard();
    };

    const handlePopState = () => {
      // Small delay so React Navigation finishes updating route state before guard checks it
      setTimeout(() => {
        enforceWebAuthGuard();
      }, 30);
    };

    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  return (
    <SafeAreaProvider>
      <NavigationContainer
        ref={navigationRef}
        linking={linking}
        onReady={() => {
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            try {
              const navEntries = window.performance?.getEntriesByType?.('navigation');
              const navType = navEntries && navEntries[0] ? navEntries[0].type : '';
              const current = navigationRef.getCurrentRoute();
              if (navType === 'back_forward' && current?.name && !PUBLIC_WEB_ROUTES.has(current.name)) {
                forceLoginScreen();
                return;
              }
            } catch (e) {}
          }
          enforceWebAuthGuard();
        }}
        onStateChange={enforceWebAuthGuard}
      >
        <Stack.Navigator
          initialRouteName="Login"
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: '#0F0F13' },
          }}
        >
          {/* Auth screens */}
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Signup" component={SignupScreen} />

          {/* Seller / Staff Dashboard */}
          <Stack.Screen name="SellerDashboard" component={SellerDashboard} />

          {/* Client: 3-tab bottom navigation */}
          <Stack.Screen
            name="MainTabs"
            component={MainTabNavigator}
            options={{ animation: 'fade' }}
          />

          {/* Admin: full-screen dashboard */}
          <Stack.Screen name="AdminDashboard" component={AdminDashboard} />
          
          {/* Admin Appointments view stack entry */}
          <Stack.Screen name="Appointments" component={AppointmentsScreen} />
          
          {/* Admin Office Chat view stack entry */}
          <Stack.Screen 
            name="OfficeChat" 
            component={OfficeChatScreen} 
            options={{ headerShown: false }} 
          />

          {/* Stock Usato Inventory view stack entry */}
          <Stack.Screen 
            name="StockUsato" 
            component={StockUsatoScreen} 
            options={{ headerShown: false }} 
          />

          {/* Portale Hub & Sub-screens */}
          <Stack.Screen 
            name="PortalHub" 
            component={PortalHubScreen} 
            options={{ headerShown: false }} 
          />
          <Stack.Screen 
            name="PortalList" 
            component={PortalListScreen} 
            options={{ headerShown: false }} 
          />
          <Stack.Screen 
            name="PortalCarDetail" 
            component={PortalCarDetailScreen} 
            options={{ headerShown: false }} 
          />
          <Stack.Screen 
            name="PortalShowcase" 
            component={PortalShowcaseScreen} 
            options={{ headerShown: false }} 
          />
          <Stack.Screen 
            name="PortalShowcaseDetail" 
            component={PortalShowcaseDetailScreen} 
            options={{ headerShown: false }} 
          />

          {/* Segnalatori Access & QR Code Screens */}
          <Stack.Screen 
            name="SegnalatoreScreen" 
            component={SegnalatoreScreen} 
            options={{ headerShown: false }} 
          />
          <Stack.Screen 
            name="AdminSegnalatori" 
            component={AdminSegnalatoriScreen} 
            options={{ headerShown: false }} 
          />
          <Stack.Screen 
            name="QrPreventivo" 
            component={QrPreventivoScreen} 
            options={{ headerShown: false }} 
          />

          {/* Commerciante Car Photo Upload Screen */}
          <Stack.Screen
            name="Commerciante"
            component={CommercianteScreen}
            options={{ headerShown: false }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

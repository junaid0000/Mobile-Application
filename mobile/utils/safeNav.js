import { Platform } from 'react-native';

export function getActiveSessionAuth(routeParams = {}) {
  let activeUser =
    routeParams?.user && typeof routeParams.user === 'object'
      ? routeParams.user
      : null;
  let activeToken = routeParams?.token || null;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      if (!activeToken) {
        activeToken = window.sessionStorage.getItem('rossomandi_active_session');
      }
      if (!activeUser) {
        const cached = window.sessionStorage.getItem('rossomandi_active_user');
        if (cached) activeUser = JSON.parse(cached);
      }
    } catch (e) {}
  }

  return { user: activeUser, token: activeToken };
}

export function safeGoBack(navigation, routeParams = {}, fallbackScreen = null) {
  if (!navigation) return;
  if (typeof navigation.canGoBack === 'function' && navigation.canGoBack()) {
    navigation.goBack();
    return;
  }

  const { user, token } = getActiveSessionAuth(routeParams);

  if (fallbackScreen) {
    navigation.navigate(fallbackScreen, { user, token });
    return;
  }

  if (!token) {
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    return;
  }

  if (user?.role === 'admin') {
    navigation.navigate('AdminDashboard', { user, token });
  } else if (user?.role === 'segnalatore') {
    navigation.navigate('SegnalatoreScreen', { user, token });
  } else {
    navigation.navigate('SellerDashboard', { user, token });
  }
}

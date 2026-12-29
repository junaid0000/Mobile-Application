import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  Platform,
  Image,
  ScrollView,
  Modal,
  TextInput,
  Switch,
  Alert,
  ActivityIndicator,
  useWindowDimensions,
  FlatList,
  StatusBar,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BASE_URL } from '../config/apiConfig';

export default function AdminDashboard({ navigation, route }) {
  const { user, token } = route.params || {};

  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isMobile = width < 768;

  // Settings & Drawer state
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Avatar state
  const [avatarUri, setAvatarUri] = useState(null);

  // Seller / Staff Management state
  const [sellersModalVisible, setSellersModalVisible] = useState(false);
  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userToDelete, setUserToDelete] = useState(null);
  const [deletingUser, setDeletingUser] = useState(false);

  // Add/Edit Seller Form state
  const [editUserModalVisible, setEditUserModalVisible] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null); // null if adding new
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState('seller'); // 'seller' | 'admin'
  const [formSellerCode, setFormSellerCode] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  // Settings toggles
  const [darkMode, setDarkMode] = useState(true);
  const [notifications, setNotifications] = useState(true);
  const [language, setLanguage] = useState('IT'); // 'IT' | 'EN'

  useEffect(() => {
    if (!token) {
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      return;
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
      const activeSession = window.sessionStorage.getItem('rossomandi_active_session');
      if (!activeSession) {
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
        return;
      }
    }
    AsyncStorage.getItem('@app_dark_mode').then(val => {
      if (val !== null) setDarkMode(JSON.parse(val));
    });
    if (user?.id) {
      AsyncStorage.getItem(`@user_avatar_${user.id}`).then(uri => {
        if (uri) setAvatarUri(uri);
      });
    }
  }, [user?.id, token, navigation]);

  const handleToggleDarkMode = async (val) => {
    setDarkMode(val);
    await AsyncStorage.setItem('@app_dark_mode', JSON.stringify(val));
  };

  const pickProfilePicture = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permesso Negato', 'Abilita l\'accesso alla galleria per scegliere una foto profilo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets && result.assets[0].uri) {
        const uri = result.assets[0].uri;
        setAvatarUri(uri);
        if (user?.id) {
          await AsyncStorage.setItem(`@user_avatar_${user.id}`, uri);
        }
      }
    } catch (err) {
      console.error('Error picking avatar image:', err);
    }
  };

  const t = {
    welcome: language === 'IT' ? 'Benvenuto, Amministratore!' : 'Welcome, Administrator!',
    appointments: language === 'IT' ? 'Appuntamenti' : 'Appointments',
    officeChat: language === 'IT' ? 'Chat Ufficio' : 'Office Chat',
    manageSellers: language === 'IT' ? 'Gestione Staff' : 'Manage Staff',
    settings: language === 'IT' ? 'Impostazioni' : 'Settings',
    changePassword: language === 'IT' ? 'Modifica Password' : 'Change Password',
    darkMode: language === 'IT' ? 'Modalità Scura' : 'Dark Mode',
    pushNotifications: language === 'IT' ? 'Notifiche Push' : 'Push Notifications',
    langLabel: language === 'IT' ? 'Lingua' : 'Language',
    langVal: language === 'IT' ? '🇮🇹 Italiano' : '🇬🇧 English',
    support: language === 'IT' ? 'Guida & Supporto' : 'Help & Support',
    about: language === 'IT' ? 'Informazioni App' : 'About App',
    logout: language === 'IT' ? 'Esci dal Account' : 'Log Out',
    save: language === 'IT' ? 'Salva' : 'Save',
    cancel: language === 'IT' ? 'Annulla' : 'Cancel',
    currPass: language === 'IT' ? 'Password attuale' : 'Current password',
    newPass: language === 'IT' ? 'Nuova password' : 'New password',
    confPass: language === 'IT' ? 'Conferma nuova password' : 'Confirm new password',
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await axios.get(`${BASE_URL}/api/admin/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUsersList(res.data.users || res.data || []);
    } catch (err) {
      console.error('Error fetching users:', err.message);
      Alert.alert('Errore', 'Impossibile caricare gli utenti. Controlla la connessione.');
    } finally {
      setLoadingUsers(false);
    }
  };

  const openAddUserModal = () => {
    setSelectedUser(null);
    setFormName('');
    setFormEmail('');
    setFormPassword('');
    setFormRole('seller');
    setFormSellerCode('');
    setEditUserModalVisible(true);
  };

  const openEditUserModal = (usr) => {
    setSelectedUser(usr);
    setFormName(usr.name || '');
    setFormEmail(usr.email || '');
    setFormPassword('');
    setFormRole(usr.role || 'seller');
    setFormSellerCode(usr.venditore_code || '');
    setEditUserModalVisible(true);
  };

  const handleSaveUser = async () => {
    if (!formName || !formEmail) {
      Alert.alert('Errore', 'Inserisci nome ed email');
      return;
    }
    if (!selectedUser && !formPassword) {
      Alert.alert('Errore', 'La password è obbligatoria per i nuovi utenti');
      return;
    }

    setSavingUser(true);
    try {
      if (selectedUser) {
        // Update user
        await axios.put(
          `${BASE_URL}/api/admin/users/${selectedUser.id}`,
          { name: formName, email: formEmail, role: formRole, venditore_code: formSellerCode, password: formPassword },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        Alert.alert('Successo', 'Utente aggiornato con successo');
      } else {
        // Create user
        await axios.post(
          `${BASE_URL}/api/admin/users`,
          { name: formName, email: formEmail, role: formRole, venditore_code: formSellerCode, password: formPassword },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        Alert.alert('Successo', 'Nuovo utente creato con successo');
      }
      setEditUserModalVisible(false);
      fetchUsers();
    } catch (err) {
      Alert.alert('Errore', err.response?.data?.error || 'Impossibile salvare l\'utente');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (userId, userName) => {
    setDeletingUser(true);
    try {
      await axios.delete(`${BASE_URL}/api/admin/users/${userId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUserToDelete(null);
      if (Platform.OS === 'web') {
        alert('Utente eliminato con successo');
      } else {
        Alert.alert('Successo', 'Utente eliminato');
      }
      fetchUsers();
    } catch (err) {
      if (Platform.OS === 'web') {
        alert(err.response?.data?.error || 'Impossibile eliminare l\'utente');
      } else {
        Alert.alert('Errore', err.response?.data?.error || 'Impossibile eliminare l\'utente');
      }
    } finally {
      setDeletingUser(false);
    }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword || !confirmPassword) {
      Alert.alert(language === 'IT' ? 'Errore' : 'Error', language === 'IT' ? 'Compila tutti i campi' : 'Please fill all fields');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(language === 'IT' ? 'Errore' : 'Error', language === 'IT' ? 'Le nuove password non coincidono' : 'New passwords do not match');
      return;
    }

    setChangingPassword(true);
    try {
      await axios.post(
        `${BASE_URL}/api/auth/change-password`,
        { oldPassword, newPassword },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      Alert.alert(language === 'IT' ? 'Successo' : 'Success', language === 'IT' ? 'Password aggiornata con successo!' : 'Password updated successfully!');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalVisible(false);
    } catch (error) {
      Alert.alert(language === 'IT' ? 'Errore' : 'Error', error.response?.data?.error || 'Impossibile aggiornare la password');
    } finally {
      setChangingPassword(false);
    }
  };

  const showSupportInfo = () => {
    Alert.alert(
      t.support,
      `Rossomandi Automotive Support\n\n✉️ Email: junaidmunir.janjua@rossomandi.com\n📞 Tel: +39-3481714322\n🕒 Lun - Ven: 09:00 - 18:00`
    );
  };

  const showAboutInfo = () => {
    Alert.alert(
      t.about,
      `Rossomandi Client Service & Sales System\nVersione: 1.0.4 (Build 2026)\n\nApplicazione ufficiale Rossomandi Automotive per la gestione in tempo reale degli appuntamenti di vendita, sync con il database aziendale, chat d'ufficio e notifiche per lo staff.`
    );
  };

  const isCompactPhone = width < 400;

  const dashboardRows = [
    [
      {
        key: 'appointments',
        title: t.appointments,
        emoji: '📅',
        bg: '#E84B0E',
        webBg: 'linear-gradient(180deg, #FF7B33 0%, #E84B0E 100%)',
        lip: '#9A2B04',
        glow: 'rgba(232, 75, 14, 0.38)',
        shadowColor: '#EA4B0E',
        onPress: () => navigation.navigate('Appointments', { user, token }),
      },
      {
        key: 'stock',
        title: 'Stock Usato',
        emoji: '🚗',
        bg: '#05855A',
        webBg: 'linear-gradient(180deg, #16C784 0%, #05855A 100%)',
        lip: '#045238',
        glow: 'rgba(5, 133, 90, 0.36)',
        shadowColor: '#059669',
        onPress: () => navigation.navigate('StockUsato', { user, token }),
      },
    ],
    [
      {
        key: 'portale',
        title: 'Portale',
        emoji: '📋',
        bg: '#0369A1',
        webBg: 'linear-gradient(180deg, #2AA8F7 0%, #0369A1 100%)',
        lip: '#064368',
        glow: 'rgba(3, 105, 161, 0.38)',
        shadowColor: '#0284C7',
        onPress: () => navigation.navigate('PortalHub', { user, token }),
      },
      {
        key: 'segnalatore',
        title: 'Segnalatore',
        emoji: '📣',
        bg: '#C21138',
        webBg: 'linear-gradient(180deg, #F64160 0%, #C21138 100%)',
        lip: '#7A0922',
        glow: 'rgba(194, 17, 56, 0.38)',
        shadowColor: '#D90429',
        onPress: () => navigation.navigate('AdminSegnalatori', { user, token }),
      },
    ],
    [
      {
        key: 'chat',
        title: t.officeChat,
        emoji: '💬',
        bg: '#3730A3',
        webBg: 'linear-gradient(180deg, #6366F1 0%, #3730A3 100%)',
        lip: '#211B69',
        glow: 'rgba(55, 48, 163, 0.38)',
        shadowColor: '#4338CA',
        onPress: () => navigation.navigate('OfficeChat', { user, token }),
      },
      {
        key: 'staff',
        title: t.manageSellers,
        emoji: '👥',
        bg: '#7E22CE',
        webBg: 'linear-gradient(180deg, #A855F7 0%, #7E22CE 100%)',
        lip: '#4B1080',
        glow: 'rgba(126, 34, 206, 0.38)',
        shadowColor: '#7E22CE',
        onPress: () => {
          setSellersModalVisible(true);
          fetchUsers();
        },
      },
    ],
  ];

  const isLightTheme = !darkMode;

  return (
    <SafeAreaView
      style={[
        styles.container,
        isLightTheme && styles.containerLight,
        Platform.OS === 'web' && {
          backgroundImage: isLightTheme
            ? 'radial-gradient(ellipse 85% 55% at 50% 0%, #FFFFFF 0%, #EEF2F7 58%, #E2E8F0 100%)'
            : 'radial-gradient(ellipse 80% 50% at 50% 0%, #1C263B 0%, #0C1018 52%, #07090F 100%)',
        },
      ]}
    >
      <StatusBar barStyle={isLightTheme ? 'dark-content' : 'light-content'} />
      {/* ── Top Header ────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.drawerButton, isLightTheme && styles.drawerButtonLight]}
          hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
          activeOpacity={0.65}
          onPress={() => setDrawerVisible(true)}
        >
          <Text style={[styles.hamburgerIcon, isLightTheme && { color: '#0F172A' }]}>☰</Text>
        </TouchableOpacity>
        <View style={{ width: 40 }} />
      </View>

      {/* ── Centered Main Content ─────────────────────────────────────── */}
      <ScrollView
        contentContainerStyle={[
          styles.mainContent,
          { paddingHorizontal: isCompactPhone ? 14 : 20 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.centeredContainer}>
          <View style={styles.bannerContainer}>
            <Image
              source={require('../assets/images/banner.png')}
              style={[
                styles.bannerImage,
                isLightTheme && Platform.OS === 'web' && { filter: 'invert(1) hue-rotate(180deg)' },
              ]}
              resizeMode="contain"
            />
          </View>

          <Text style={[styles.middleWelcomeTitle, isLightTheme && { color: '#0F172A' }]}>
            {t.welcome}
          </Text>

          {/* ── Frosted Luxury Glass Console (Default 2-Column 3D Grid) ── */}
          <View
            style={[
              styles.glassConsole,
              isLightTheme && styles.glassConsoleLight,
              {
                maxWidth: isMobile ? 420 : 480,
                padding: isCompactPhone ? 10 : 14,
              },
              Platform.OS === 'web' && {
                backdropFilter: 'blur(14px)',
                boxShadow: isLightTheme
                  ? 'inset 0 1px 0 #FFFFFF, 0 12px 28px rgba(15,23,42,0.08)'
                  : 'inset 0 1px 0 rgba(255,255,255,0.09), 0 16px 36px rgba(0,0,0,0.42)',
              },
            ]}
          >
            {dashboardRows.map((row, rowIdx) => (
              <View
                key={`row-${rowIdx}`}
                style={[styles.gridRow, { gap: isCompactPhone ? 9 : 11 }]}
              >
                {row.map((btn) => (
                  <Pressable
                    key={btn.key}
                    onPress={btn.onPress}
                    style={({ pressed }) => [
                      styles.hd3DButton,
                      {
                        backgroundColor: btn.bg,
                        borderBottomColor: btn.lip,
                        shadowColor: btn.shadowColor,
                        height: isCompactPhone ? 48 : 50,
                        paddingHorizontal: isCompactPhone ? 9 : 12,
                      },
                      Platform.OS === 'web' && {
                        backgroundImage: btn.webBg,
                        boxShadow: pressed
                          ? `0 2px 6px ${btn.glow}, inset 0 1px 0.5px rgba(255,255,255,0.35)`
                          : `0 6px 14px ${btn.glow}, 0 2px 4px rgba(0,0,0,0.28), inset 0 1px 0.5px rgba(255,255,255,0.45)`,
                        transition: 'transform 110ms ease, box-shadow 120ms ease, filter 140ms ease',
                        cursor: 'pointer',
                      },
                      pressed && styles.hd3DButtonPressed,
                    ]}
                  >
                    <View pointerEvents="none" style={styles.hd3DTopSheen} />
                    <View style={styles.hd3DInner}>
                      <View style={[styles.hd3DIconBox, isCompactPhone && { width: 26, height: 26 }]}>
                        <Text style={[styles.hd3DEmoji, isCompactPhone && { fontSize: 13 }]}>
                          {btn.emoji}
                        </Text>
                      </View>
                      <Text
                        style={[styles.hd3DText, isCompactPhone && { fontSize: 12.5 }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                      >
                        {btn.title}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        </View>

        {/* ── Footer ──────────────────────────────────────────────── */}
        <View style={styles.footerContainer}>
          <Text style={[styles.footerText, isLightTheme && { color: '#64748B' }]}>
            Rossomandi Automotive © 2026 • v1.2.0
          </Text>
        </View>
      </ScrollView>

      {/* ── Left-Side Slide-Out Drawer Modal ──────────────────────────── */}
      <Modal
        visible={drawerVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setDrawerVisible(false)}
      >
        <View style={styles.drawerOverlay}>
          <View style={[
            styles.leftDrawerContainer,
            {
              width: isMobile ? Math.min(310, Math.round(width * 0.8)) : 290,
              paddingTop: Math.max(insets.top + 10, Platform.OS === 'ios' ? 64 : 24),
              paddingBottom: Math.max(insets.bottom + 8, 16),
            },
          ]}>
            <View style={styles.drawerHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={{ fontSize: 20 }}>⚙️</Text>
                <Text style={styles.drawerTitle}>{t.settings}</Text>
              </View>
              <TouchableOpacity onPress={() => setDrawerVisible(false)} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.drawerScroll} showsVerticalScrollIndicator={true}>
              <View style={styles.profileCard}>
                <TouchableOpacity style={styles.profileAvatar} onPress={pickProfilePicture} activeOpacity={0.8}>
                  {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={{ width: 44, height: 44, borderRadius: 22 }} />
                  ) : (
                    <Text style={{ fontSize: 24 }}>👤</Text>
                  )}
                  <View style={{
                    position: 'absolute',
                    bottom: -2,
                    right: -2,
                    backgroundColor: '#FF5500',
                    borderRadius: 9,
                    width: 18,
                    height: 18,
                    justifyContent: 'center',
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: '#FFF',
                  }}>
                    <Text style={{ fontSize: 10 }}>📷</Text>
                  </View>
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.profileName}>{user?.name || 'Amministratore'}</Text>
                  <Text style={styles.profileEmail}>{user?.email || 'admin@rossomandi.com'}</Text>
                  <View style={styles.roleTagBadge}>
                    <Text style={styles.roleTagBadgeText}>{user?.role?.toUpperCase() || 'ADMIN'}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.drawerList}>
                <TouchableOpacity
                  style={styles.drawerItem}
                  onPress={() => {
                    setDrawerVisible(false);
                    setPasswordModalVisible(true);
                  }}
                >
                  <Text style={styles.drawerIcon}>🔒</Text>
                  <Text style={styles.drawerText}>{t.changePassword}</Text>
                  <Text style={styles.drawerArrow}>➔</Text>
                </TouchableOpacity>

                <View style={styles.drawerItem}>
                  <Text style={styles.drawerIcon}>🌙</Text>
                  <Text style={styles.drawerText}>{t.darkMode}</Text>
                  <Switch
                    value={darkMode}
                    onValueChange={handleToggleDarkMode}
                    trackColor={{ false: '#333', true: '#FF5500' }}
                    thumbColor="#FFF"
                  />
                </View>

                <View style={styles.drawerItem}>
                  <Text style={styles.drawerIcon}>🔔</Text>
                  <Text style={styles.drawerText}>{t.pushNotifications}</Text>
                  <Switch
                    value={notifications}
                    onValueChange={setNotifications}
                    trackColor={{ false: '#333', true: '#FF5500' }}
                    thumbColor="#FFF"
                  />
                </View>

                <TouchableOpacity
                  style={styles.drawerItem}
                  onPress={() => setLanguage(l => l === 'IT' ? 'EN' : 'IT')}
                >
                  <Text style={styles.drawerIcon}>🌐</Text>
                  <Text style={styles.drawerText}>{t.langLabel}</Text>
                  <Text style={styles.langValue}>{t.langVal}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.drawerItem} onPress={showSupportInfo}>
                  <Text style={styles.drawerIcon}>❓</Text>
                  <Text style={styles.drawerText}>{t.support}</Text>
                  <Text style={styles.drawerArrow}>➔</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.drawerItem} onPress={showAboutInfo}>
                  <Text style={styles.drawerIcon}>ℹ️</Text>
                  <Text style={styles.drawerText}>{t.about}</Text>
                  <Text style={styles.drawerArrow}>➔</Text>
                </TouchableOpacity>

                {/* Permanent Delete Account Button (Underneath Informazioni App) */}
                <TouchableOpacity
                  style={styles.drawerItem}
                  onPress={() => {
                    const performDeleteAccount = async () => {
                      try {
                        if (token) {
                          await axios.delete(`${BASE_URL}/api/auth/delete-account`, {
                            headers: { Authorization: `Bearer ${token}` }
                          });
                        }
                        await AsyncStorage.clear();
                        if (Platform.OS === 'web' && typeof window !== 'undefined') {
                          window.alert('Account eliminato con successo dal database!');
                        } else {
                          Alert.alert('Account Eliminato', 'Il tuo account è stato rimosso definitivamente dal database.');
                        }
                        setDrawerVisible(false);
                        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
                      } catch (err) {
                        const errMsg = 'Impossibile eliminare l\'account. Riprova più tardi.';
                        if (Platform.OS === 'web' && typeof window !== 'undefined') {
                          window.alert(errMsg);
                        } else {
                          Alert.alert('Errore', errMsg);
                        }
                      }
                    };

                    if (Platform.OS === 'web' && typeof window !== 'undefined') {
                      if (window.confirm('Sei sicuro di voler eliminare definitivamente il tuo account? Tutti i tuoi dati verranno rimossi dal database.')) {
                        performDeleteAccount();
                      }
                    } else {
                      Alert.alert(
                        'Elimina Account Definitivamente',
                        'Sei sicuro di voler eliminare definitivamente il tuo account? Tutti i tuoi dati verranno rimossi dal server e potrai registrarti nuovamente in qualsiasi momento.',
                        [
                          { text: 'Annulla', style: 'cancel' },
                          { text: 'Elimina Definitivamente', style: 'destructive', onPress: performDeleteAccount }
                        ]
                      );
                    }
                  }}
                >
                  <Text style={styles.drawerIcon}>🗑️</Text>
                  <Text style={[styles.drawerText, { color: '#E53935', fontWeight: 'bold' }]}>
                    Elimina Account
                  </Text>
                  <Text style={styles.drawerArrow}>➔</Text>
                </TouchableOpacity>

                {/* Log Out Button (At Bottom) */}
                <TouchableOpacity
                  style={[styles.drawerItem, { borderBottomWidth: 0, marginTop: 12 }]}
                  onPress={() => {
                    setDrawerVisible(false);
                    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
                  }}
                >
                  <Text style={styles.drawerIcon}>🚪</Text>
                  <Text style={[styles.drawerText, { color: '#FFA500', fontWeight: 'bold' }]}>
                    Disconnetti (Log Out)
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>

          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setDrawerVisible(false)}
          />
        </View>
      </Modal>

      {/* ── Gestione Venditori (Sellers Management Modal) ──────────────── */}
      <Modal
        visible={sellersModalVisible}
        animationType="slide"
        transparent={true}
        statusBarTranslucent={true}
        onRequestClose={() => {
          if (editUserModalVisible) {
            setEditUserModalVisible(false);
          } else {
            setSellersModalVisible(false);
          }
        }}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)' }}>
          <View style={styles.dialogOverlay}>
            {editUserModalVisible ? (
              /* ── Add / Edit User Sub-View ─────────────────────────────────── */
              <View style={[styles.dialogBox, { width: '90%', maxWidth: 420 }]}>
                <Text style={styles.dialogTitle}>
                  {selectedUser ? '✏️ Modifica Utente' : '➕ Nuovo Venditore / Admin'}
                </Text>

                <TextInput
                  style={styles.dialogInput}
                  placeholder="Nome e Cognome"
                  placeholderTextColor="#888"
                  value={formName}
                  onChangeText={setFormName}
                />
                <TextInput
                  style={styles.dialogInput}
                  placeholder="Email Ufficiale"
                  placeholderTextColor="#888"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={formEmail}
                  onChangeText={setFormEmail}
                />
                <TextInput
                  style={styles.dialogInput}
                  placeholder={selectedUser ? "Nuova Password (lascia vuoto per non cambiare)" : "Password"}
                  placeholderTextColor="#888"
                  secureTextEntry
                  value={formPassword}
                  onChangeText={setFormPassword}
                />

                {/* Role Pills */}
                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
                  <TouchableOpacity
                    style={[styles.rolePill, formRole === 'seller' && styles.rolePillActive]}
                    onPress={() => setFormRole('seller')}
                  >
                    <Text style={[styles.rolePillText, formRole === 'seller' && styles.rolePillTextActive]}>💼 Venditore</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.rolePill, formRole === 'admin' && styles.rolePillActive]}
                    onPress={() => setFormRole('admin')}
                  >
                    <Text style={[styles.rolePillText, formRole === 'admin' && styles.rolePillTextActive]}>👑 Admin</Text>
                  </TouchableOpacity>
                </View>

                {formRole === 'seller' && (
                  <TextInput
                    style={[styles.dialogInput, { borderColor: '#FF5500' }]}
                    placeholder="Codice Venditore (es. GC, MR, AP)"
                    placeholderTextColor="#FF9966"
                    autoCapitalize="characters"
                    value={formSellerCode}
                    onChangeText={setFormSellerCode}
                  />
                )}

                <View style={styles.dialogBtnRow}>
                  <TouchableOpacity style={styles.dialogCancelBtn} onPress={() => setEditUserModalVisible(false)}>
                    <Text style={styles.dialogCancelText}>{t.cancel}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.dialogSubmitBtn} onPress={handleSaveUser} disabled={savingUser}>
                    {savingUser ? (
                      <ActivityIndicator color="#FFF" size="small" />
                    ) : (
                      <Text style={styles.dialogSubmitText}>{t.save}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              /* ── Staff List View ─────────────────────────────────── */
              <View style={[styles.dialogBox, { width: '92%', maxWidth: 500, maxHeight: '85%' }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <Text style={styles.dialogTitle}>👥 Gestione Staff</Text>
                  <TouchableOpacity onPress={() => setSellersModalVisible(false)} style={styles.closeBtn}>
                    <Text style={styles.closeBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity style={styles.addUserBtn} onPress={openAddUserModal}>
                  <Text style={styles.addUserBtnText}>➕ Aggiungi Nuovo Staff / Admin</Text>
                </TouchableOpacity>

                {loadingUsers ? (
                  <ActivityIndicator size="large" color="#FF5500" style={{ marginVertical: 30 }} />
                ) : (
                  <FlatList
                    data={usersList}
                    keyExtractor={(item) => item.id.toString()}
                    style={{ marginTop: 10 }}
                    renderItem={({ item }) => (
                      <View style={styles.userCardItem}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={styles.userNameText}>{item.name}</Text>
                            {item.role === 'admin' ? (
                              <View style={styles.adminBadge}><Text style={styles.badgeText}>ADMIN</Text></View>
                            ) : (
                              <View style={styles.sellerBadge}><Text style={styles.badgeText}>#{item.venditore_code || 'VEND'}</Text></View>
                            )}
                          </View>
                          <Text style={styles.userEmailText}>{item.email}</Text>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 10 }}>
                          <TouchableOpacity onPress={() => openEditUserModal(item)} style={styles.actionIconBtn}>
                            <Text style={{ fontSize: 16 }}>✏️</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => setUserToDelete(item)} style={styles.actionIconBtn}>
                            <Text style={{ fontSize: 16 }}>🗑️</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  />
                )}
              </View>
            )}
          </View>
        </SafeAreaView>
      </Modal>

      {/* ── Confirm Delete Modal ────────────────────────────────────── */}
      <Modal
        visible={!!userToDelete}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setUserToDelete(null)}
      >
        <View style={styles.dialogOverlay}>
          <View style={[styles.dialogBox, { maxWidth: 380, alignItems: 'center' }]}>
            <Text style={{ fontSize: 36, marginBottom: 8 }}>⚠️</Text>
            <Text style={[styles.dialogTitle, { textAlign: 'center', marginBottom: 8 }]}>Conferma Eliminazione</Text>
            <Text style={{ color: '#CCC', fontSize: 14, textAlign: 'center', marginBottom: 20, lineHeight: 20 }}>
              Sei sicuro di voler eliminare l'utente <Text style={{ fontWeight: 'bold', color: '#FFF' }}>"{userToDelete?.name}"</Text>?
            </Text>

            <View style={{ flexDirection: 'row', gap: 12, width: '100%', justifyContent: 'center' }}>
              <TouchableOpacity
                style={[styles.dialogCancelBtn, { flex: 1, alignItems: 'center' }]}
                onPress={() => setUserToDelete(null)}
              >
                <Text style={styles.dialogCancelText}>{t.cancel}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.dialogSubmitBtn, { flex: 1, backgroundColor: '#E53935', alignItems: 'center' }]}
                onPress={() => handleDeleteUser(userToDelete?.id, userToDelete?.name)}
                disabled={deletingUser}
              >
                {deletingUser ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Text style={{ color: '#FFF', fontWeight: 'bold' }}>Elimina</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Change Password Dialog Box ────────────────────────────────── */}
      <Modal
        visible={passwordModalVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={[styles.dialogBox, { maxWidth: isMobile ? '90%' : 400 }]}>
            <Text style={styles.dialogTitle}>🔒 {t.changePassword}</Text>

            <TextInput
              style={styles.dialogInput}
              placeholder={t.currPass}
              placeholderTextColor="#888"
              secureTextEntry
              value={oldPassword}
              onChangeText={setOldPassword}
            />
            <TextInput
              style={styles.dialogInput}
              placeholder={t.newPass}
              placeholderTextColor="#888"
              secureTextEntry
              value={newPassword}
              onChangeText={setNewPassword}
            />
            <TextInput
              style={styles.dialogInput}
              placeholder={t.confPass}
              placeholderTextColor="#888"
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />

            <View style={styles.dialogBtnRow}>
              <TouchableOpacity
                style={styles.dialogCancelBtn}
                onPress={() => setPasswordModalVisible(false)}
              >
                <Text style={styles.dialogCancelText}>{t.cancel}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.dialogSubmitBtn}
                onPress={handleChangePassword}
                disabled={changingPassword}
              >
                {changingPassword ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Text style={styles.dialogSubmitText}>{t.save}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090D16',
  },
  containerLight: {
    backgroundColor: '#EEF2F7',
  },
  header: {
    height: 56,
    paddingHorizontal: 16,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 100,
    elevation: 10,
  },
  drawerButton: {
    width: 40,
    height: 40,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 101,
    elevation: 11,
  },
  drawerButtonLight: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderBottomColor: '#CBD5E1',
  },
  hamburgerIcon: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '700',
  },
  logo: {
    width: 180,
    height: 56,
  },
  bannerContainer: {
    width: '100%',
    maxWidth: 360,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 8,
  },
  bannerImage: {
    width: '100%',
    height: 90,
    resizeMode: 'contain',
    transform: [{ scale: 1.5 }],
  },
  mainContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 22,
    alignItems: 'center',
  },
  centeredContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  middleWelcomeTitle: {
    color: '#F8FAFC',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.2,
    textAlign: 'center',
    marginBottom: 18,
  },
  glassConsole: {
    width: '100%',
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.11)',
    gap: 10,
  },
  glassConsoleLight: {
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderColor: 'rgba(15,23,42,0.08)',
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  hd3DButton: {
    flex: 1,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    borderBottomWidth: 3.5,
    justifyContent: 'center',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.36,
    shadowRadius: 10,
    elevation: 6,
  },
  hd3DButtonPressed: {
    transform: [{ translateY: 2.5 }],
    opacity: 0.94,
  },
  hd3DTopSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  hd3DInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hd3DIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.20)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  hd3DEmoji: {
    fontSize: 14,
  },
  hd3DText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.15,
    textShadowColor: 'rgba(0,0,0,0.28)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  footerContainer: {
    alignItems: 'center',
    paddingTop: 18,
  },
  footerText: {
    color: '#64748B',
    fontSize: 11.5,
    fontWeight: '600',
  },
  drawerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    flexDirection: 'row',
  },
  leftDrawerContainer: {
    backgroundColor: '#12141F',
    height: '100%',
    paddingTop: Platform.OS === 'ios' ? 55 : 30,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,85,0,0.15)',
    shadowColor: '#000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 12,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,85,0,0.12)',
  },
  drawerTitle: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  closeBtn: {
    padding: 6,
  },
  closeBtnText: {
    color: '#888',
    fontSize: 20,
  },
  drawerScroll: {
    flex: 1,
    paddingHorizontal: 16,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
    padding: 14,
    marginVertical: 16,
    borderWidth: 1,
    borderColor: '#2A2D3A',
  },
  profileAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2A2D3A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileName: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  profileEmail: {
    color: '#888',
    fontSize: 12,
  },
  roleTagBadge: {
    backgroundColor: 'rgba(255,85,0,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  roleTagBadgeText: {
    color: '#FF5500',
    fontSize: 10,
    fontWeight: 'bold',
  },
  drawerList: {
    gap: 2,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
    marginVertical: 1,
  },
  drawerIcon: {
    fontSize: 16,
    marginRight: 10,
    width: 24,
    textAlign: 'center',
  },
  drawerText: {
    color: '#CCC',
    fontSize: 14,
    flex: 1,
  },
  drawerArrow: {
    color: '#444',
    fontSize: 12,
  },
  langValue: {
    color: '#FF5500',
    fontSize: 13,
    fontWeight: 'bold',
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialogBox: {
    backgroundColor: '#1A1C28',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#2A2D3A',
  },
  dialogTitle: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  dialogInput: {
    backgroundColor: '#11131C',
    borderRadius: 10,
    padding: 14,
    color: '#FFF',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2A2D3A',
    fontSize: 14,
  },
  dialogBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 16,
  },
  dialogCancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#2A2D3A',
  },
  dialogCancelText: {
    color: '#AAA',
    fontWeight: '600',
  },
  dialogSubmitBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: '#FF5500',
  },
  dialogSubmitText: {
    color: '#FFF',
    fontWeight: 'bold',
  },
  addUserBtn: {
    backgroundColor: '#6A1B9A',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  addUserBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  userCardItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#11131C',
    padding: 12,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#2A2D3A',
  },
  userNameText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  userEmailText: {
    color: '#888',
    fontSize: 12,
    marginTop: 2,
  },
  adminBadge: {
    backgroundColor: 'rgba(229,57,53,0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sellerBadge: {
    backgroundColor: 'rgba(255,85,0,0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    color: '#FF5500',
    fontSize: 10,
    fontWeight: 'bold',
  },
  actionIconBtn: {
    padding: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 6,
  },
  rolePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#11131C',
    borderWidth: 1,
    borderColor: '#2A2D3A',
    alignItems: 'center',
  },
  rolePillActive: {
    backgroundColor: 'rgba(255,85,0,0.18)',
    borderColor: '#FF5500',
  },
  rolePillText: {
    color: '#888',
    fontSize: 12,
    fontWeight: '600',
  },
  rolePillTextActive: {
    color: '#FF5500',
    fontWeight: 'bold',
  },
});

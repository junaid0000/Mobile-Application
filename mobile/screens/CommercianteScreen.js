import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  ScrollView,
  Platform,
  Alert,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import axios from 'axios';
import { BASE_URL } from '../config/apiConfig';
import { safeGoBack } from '../utils/safeNav';

export default function CommercianteScreen({ navigation, route }) {
  const { user, token } = route.params || {};
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isDesktopWide = width >= 1100;

  // Resolve user even after web F5 reload
  const resolvedUser = useMemo(() => {
    if (user && typeof user === 'object' && (user.name || user.email)) return user;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
      try {
        const cached = window.sessionStorage.getItem('rossomandi_active_user');
        if (cached) return JSON.parse(cached);
      } catch (e) { }
    }
    return { name: 'Venditore', venditore_code: '', email: '' };
  }, [user]);

  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState(null); // { type: 'success' | 'error', text }

  // Upload form state
  const [selectedPreviewUri, setSelectedPreviewUri] = useState(null);
  const [selectedBase64, setSelectedBase64] = useState(null);
  const [selectedFilename, setSelectedFilename] = useState('auto.jpg');
  const [title, setTitle] = useState('');
  const [targa, setTarga] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [note, setNote] = useState('');

  // Fullscreen image preview modal
  const [zoomCar, setZoomCar] = useState(null);

  const webFileInputRef = useRef(null);

  const showNotice = (titleTxt, msg, isError = false) => {
    setStatusBanner({ type: isError ? 'error' : 'success', text: msg });
    if (Platform.OS !== 'web') {
      Alert.alert(titleTxt, msg);
    }
  };

  const fetchCars = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await axios.get(`${BASE_URL}/api/commerciante/cars`);
      if (res.data?.cars) {
        setCars(res.data.cars);
      }
    } catch (err) {
      console.log('Commerciante fetch error:', err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCars(false);
  }, [fetchCars]);

  // Compress image on Web via HTML5 Canvas so even 10MB+ phone photos upload instantly (<1MB)
  const compressWebImageFile = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Errore lettura file'));
      reader.onload = (ev) => {
        const img = new window.Image();
        img.onerror = () => resolve({ dataUrl: ev.target.result, filename: file.name || 'auto.jpg' });
        img.onload = () => {
          try {
            const MAX_DIM = 1400;
            let w = img.width;
            let h = img.height;
            if (w > MAX_DIM || h > MAX_DIM) {
              if (w >= h) {
                h = Math.round((h * MAX_DIM) / w);
                w = MAX_DIM;
              } else {
                w = Math.round((w * MAX_DIM) / h);
                h = MAX_DIM;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.84);
            resolve({
              dataUrl: compressedDataUrl,
              filename: (file.name || 'auto').replace(/\.[^.]+$/, '') + '.jpg',
            });
          } catch (canvasErr) {
            resolve({ dataUrl: ev.target.result, filename: file.name || 'auto.jpg' });
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleWebFileChange = async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    setStatusBanner(null);
    try {
      const { dataUrl, filename } = await compressWebImageFile(file);
      setSelectedPreviewUri(dataUrl);
      setSelectedBase64(dataUrl);
      setSelectedFilename(filename);
    } catch (err) {
      showNotice('Errore', 'Impossibile leggere questa immagine.', true);
    }
    if (e.target) e.target.value = '';
  };

  const handlePickImage = async (useCamera = false) => {
    setStatusBanner(null);

    if (Platform.OS === 'web') {
      if (webFileInputRef.current) {
        webFileInputRef.current.click();
      }
      return;
    }

    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permesso Fotocamera', 'Consenti l\'accesso alla fotocamera per scattare la foto dell\'auto.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Permesso Galleria', 'Consenti l\'accesso alla galleria per selezionare la foto dell\'auto.');
          return;
        }
      }

      const pickerFn = useCamera
        ? ImagePicker.launchCameraAsync
        : ImagePicker.launchImageLibraryAsync;

      const result = await pickerFn({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.72,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedPreviewUri(asset.uri);
        if (asset.base64) {
          const mime = asset.mimeType || 'image/jpeg';
          setSelectedBase64(`data:${mime};base64,${asset.base64}`);
        } else {
          setSelectedBase64(null);
        }
        setSelectedFilename(asset.fileName || `auto_${Date.now()}.jpg`);
      }
    } catch (err) {
      showNotice('Errore', 'Impossibile selezionare la foto: ' + err.message, true);
    }
  };

  const clearSelectedPhoto = () => {
    setSelectedPreviewUri(null);
    setSelectedBase64(null);
    setSelectedFilename('auto.jpg');
  };

  const handleUploadCar = async () => {
    if (!selectedBase64 && !selectedPreviewUri) {
      showNotice('Foto mancante', 'Seleziona prima una foto dell\'auto da caricare.', true);
      return;
    }

    try {
      setUploading(true);
      setStatusBanner(null);

      const payload = {
        title: title.trim() || 'Vettura Commerciante',
        targa: targa.trim().toUpperCase(),
        prezzo: prezzo.trim(),
        note: note.trim(),
        uploaded_by_name: resolvedUser?.name || 'Venditore',
        uploaded_by_code: resolvedUser?.venditore_code || '',
        uploaded_by_email: resolvedUser?.email || '',
        image_base64: selectedBase64,
        filename: selectedFilename,
        content_type: 'image/jpeg',
      };

      const res = await axios.post(`${BASE_URL}/api/commerciante/upload`, payload, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        timeout: 30000,
      });

      if (res.data?.success && res.data?.car) {
        setCars((prev) => [res.data.car, ...prev]);
        setTitle('');
        setTarga('');
        setPrezzo('');
        setNote('');
        clearSelectedPhoto();
        showNotice('Successo', '✅ Foto auto caricata con successo!', false);
      } else {
        showNotice('Errore', res.data?.error || 'Caricamento non riuscito.', true);
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Errore durante il caricamento';
      showNotice('Errore', msg, true);
    } finally {
      setUploading(false);
    }
  };

  const performDelete = async (carId) => {
    try {
      setDeletingId(carId);
      await axios.delete(`${BASE_URL}/api/commerciante/cars/${carId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      setCars((prev) => prev.filter((c) => c.id !== carId));
      if (zoomCar?.id === carId) setZoomCar(null);
      setStatusBanner({ type: 'success', text: '🗑️ Foto eliminata con successo.' });
    } catch (err) {
      showNotice('Errore', 'Impossibile eliminare la foto.', true);
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (car) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Vuoi eliminare "${car.title || 'questa foto'}"?`)) {
        performDelete(car.id);
      }
    } else {
      Alert.alert(
        'Elimina Foto',
        `Vuoi eliminare "${car.title || 'questa foto'}"?`,
        [
          { text: 'Annulla', style: 'cancel' },
          { text: 'Elimina', style: 'destructive', onPress: () => performDelete(car.id) },
        ]
      );
    }
  };

  const filteredCars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cars;
    return cars.filter(
      (c) =>
        String(c.title || '').toLowerCase().includes(q) ||
        String(c.targa || '').toLowerCase().includes(q) ||
        String(c.prezzo || '').toLowerCase().includes(q) ||
        String(c.note || '').toLowerCase().includes(q) ||
        String(c.uploaded_by_name || '').toLowerCase().includes(q)
    );
  }, [cars, searchQuery]);

  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('it-IT', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const cardWidth = isDesktopWide ? '31.8%' : isMobile ? '100%' : '48.5%';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Hidden Web File Input */}
      {Platform.OS === 'web' && (
        <input
          ref={webFileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleWebFileChange}
        />
      )}

      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => safeGoBack(navigation, route.params)}
            activeOpacity={0.75}
          >
            <Text style={styles.backBtnText}>← Indietro</Text>
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={[styles.headerTitle, isMobile && { fontSize: 16 }]} numberOfLines={1}>🏪 Area Commerciante</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              Caricamento Foto Vetture • {resolvedUser?.name || 'Venditore'}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>🚗 {cars.length}</Text>
          </View>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => fetchCars(false)}
            activeOpacity={0.8}
          >
            <Text style={styles.refreshBtnText}>↻ Aggiorna</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.pageInner}>
          {/* Status Banner */}
          {statusBanner && (
            <View
              style={[
                styles.statusBanner,
                statusBanner.type === 'error'
                  ? styles.statusBannerError
                  : styles.statusBannerSuccess,
              ]}
            >
              <Text style={styles.statusBannerText}>{statusBanner.text}</Text>
              <TouchableOpacity onPress={() => setStatusBanner(null)}>
                <Text style={styles.statusBannerClose}>✕</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── UPLOAD CARD ─────────────────────────────────────────────── */}
          <View style={[styles.uploadCard, isMobile && { padding: 14 }]}>
            <View style={styles.uploadCardHeader}>
              <View>
                <Text style={styles.sectionEyebrow}>CARICAMENTO RAPIDO</Text>
                <Text style={styles.sectionTitle}>📸 Carica Foto Auto</Text>
              </View>
              <View style={styles.trialBadge}>
                <Text style={styles.trialBadgeText}>DEMO / PROVA</Text>
              </View>
            </View>

            <View style={[styles.uploadLayout, isMobile && { flexDirection: 'column' }]}>
              {/* Left: Photo Picker & Preview */}
              <View style={[styles.photoPickerCol, isMobile && { width: '100%' }]}>
                {selectedPreviewUri ? (
                  <View style={styles.previewBox}>
                    <Image
                      source={{ uri: selectedPreviewUri }}
                      style={styles.previewImage}
                      resizeMode="cover"
                    />
                    <TouchableOpacity
                      style={styles.changePhotoOverlayBtn}
                      onPress={() => handlePickImage(false)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.changePhotoOverlayText}>🔄 Cambia Foto</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.removePreviewBtn}
                      onPress={clearSelectedPhoto}
                    >
                      <Text style={styles.removePreviewBtnText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.dropZone}
                    onPress={() => handlePickImage(false)}
                    activeOpacity={0.82}
                  >
                    <Text style={styles.dropZoneEmoji}>📷</Text>
                    <Text style={styles.dropZoneTitle}>Seleziona Foto dell'Auto</Text>
                    <Text style={styles.dropZoneSub}>
                      {Platform.OS === 'web'
                        ? 'Clicca per scegliere JPG, PNG o WEBP dal PC o telefono'
                        : 'Tocca per scegliere dalla Galleria'}
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Native Camera Button on Phone */}
                {Platform.OS !== 'web' && (
                  <TouchableOpacity
                    style={styles.cameraBtn}
                    onPress={() => handlePickImage(true)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.cameraBtnText}>📸 Scatta con Fotocamera</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Right: Optional Car Info Inputs */}
              <View style={styles.formCol}>
                <Text style={styles.inputLabel}>Marca e Modello (opzionale)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="es. Fiat 500 Hybrid / Kia Picanto"
                  placeholderTextColor="#64748B"
                  value={title}
                  onChangeText={setTitle}
                />

                <View style={styles.twoColRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.inputLabel}>Targa (opzionale)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="es. GK123AB"
                      placeholderTextColor="#64748B"
                      autoCapitalize="characters"
                      value={targa}
                      onChangeText={setTarga}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.inputLabel}>Prezzo € (opzionale)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="es. 12.900"
                      placeholderTextColor="#64748B"
                      keyboardType="numeric"
                      value={prezzo}
                      onChangeText={setPrezzo}
                    />
                  </View>
                </View>

                <Text style={styles.inputLabel}>Note Vettura (opzionale)</Text>
                <TextInput
                  style={[styles.input, styles.noteInput]}
                  placeholder="Anno, Km, stato carrozzeria o dettagli..."
                  placeholderTextColor="#64748B"
                  multiline
                  numberOfLines={2}
                  value={note}
                  onChangeText={setNote}
                />

                <TouchableOpacity
                  style={[
                    styles.uploadSubmitBtn,
                    (!selectedPreviewUri || uploading) && { opacity: 0.6 },
                  ]}
                  onPress={handleUploadCar}
                  disabled={uploading}
                  activeOpacity={0.86}
                >
                  {uploading ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <ActivityIndicator color="#0F0F13" size="small" />
                      <Text style={styles.uploadSubmitBtnText}>Caricamento in corso...</Text>
                    </View>
                  ) : (
                    <Text style={styles.uploadSubmitBtnText}>⬆️ Carica Foto Auto</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* ── GALLERY SECTION ─────────────────────────────────────────── */}
          <View style={styles.galleryHeaderRow}>
            <View>
              <Text style={styles.sectionEyebrow}>VETRINA COMMERCIANTE</Text>
              <Text style={styles.sectionTitle}>
                🚗 Foto Auto Caricate ({filteredCars.length})
              </Text>
            </View>

            <View style={[styles.searchBox, isMobile && { width: '100%', marginTop: 10 }]}>
              <Text style={{ fontSize: 14, marginRight: 6 }}>🔍</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Cerca modello, targa o venditore..."
                placeholderTextColor="#64748B"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Text style={{ color: '#94A3B8', paddingHorizontal: 4 }}>✕</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {loading ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="large" color="#F59E0B" />
              <Text style={styles.emptySubText}>Caricamento galleria auto...</Text>
            </View>
          ) : filteredCars.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyEmoji}>🚘</Text>
              <Text style={styles.emptyTitle}>
                {cars.length === 0
                  ? 'Nessuna foto auto caricata ancora'
                  : 'Nessun risultato per la ricerca'}
              </Text>
              <Text style={styles.emptySubText}>
                {cars.length === 0
                  ? 'Usa il riquadro qui sopra per caricare la prima foto vettura!'
                  : 'Prova con un altro modello o targa.'}
              </Text>
            </View>
          ) : (
            <View style={styles.galleryGrid}>
              {filteredCars.map((car) => (
                <View key={car.id} style={[styles.carCard, { width: cardWidth }]}>
                  <TouchableOpacity
                    activeOpacity={0.9}
                    onPress={() => setZoomCar(car)}
                    style={styles.carImageWrap}
                  >
                    <Image
                      source={{ uri: car.image_url }}
                      style={styles.carImage}
                      resizeMode="cover"
                    />
                    {car.targa ? (
                      <View style={styles.targaChip}>
                        <Text style={styles.targaChipText}>{car.targa}</Text>
                      </View>
                    ) : null}
                    {car.prezzo ? (
                      <View style={styles.priceChip}>
                        <Text style={styles.priceChipText}>
                          {String(car.prezzo).includes('€') ? car.prezzo : `€ ${car.prezzo}`}
                        </Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>

                  <View style={styles.carCardBody}>
                    <Text style={styles.carTitle} numberOfLines={1}>
                      {car.title || 'Vettura Commerciante'}
                    </Text>

                    {car.note ? (
                      <Text style={styles.carNote} numberOfLines={2}>
                        {car.note}
                      </Text>
                    ) : null}

                    <View style={styles.carMetaRow}>
                      <Text style={styles.carVendorText} numberOfLines={1}>
                        👤 {car.uploaded_by_name || 'Venditore'}
                        {car.uploaded_by_code ? ` (${car.uploaded_by_code})` : ''}
                      </Text>
                      <Text style={styles.carDateText}>{formatDate(car.created_at)}</Text>
                    </View>

                    <View style={styles.carActionsRow}>
                      <TouchableOpacity
                        style={styles.zoomBtn}
                        onPress={() => setZoomCar(car)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.zoomBtnText}>🔍 Apri Foto</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.deleteBtn}
                        onPress={() => confirmDelete(car)}
                        disabled={deletingId === car.id}
                        activeOpacity={0.8}
                      >
                        {deletingId === car.id ? (
                          <ActivityIndicator size="small" color="#F87171" />
                        ) : (
                          <Text style={styles.deleteBtnText}>🗑️ Elimina</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Fullscreen Zoom Modal */}
      <Modal
        visible={Boolean(zoomCar)}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setZoomCar(null)}
      >
        <View style={styles.zoomOverlay}>
          <View style={styles.zoomBox}>
            <View style={styles.zoomTopBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.zoomTitle} numberOfLines={1}>
                  {zoomCar?.title || 'Foto Vettura'}
                </Text>
                <Text style={styles.zoomSub}>
                  {[
                    zoomCar?.targa ? `Targa: ${zoomCar.targa}` : null,
                    zoomCar?.prezzo
                      ? `Prezzo: ${String(zoomCar.prezzo).includes('€') ? zoomCar.prezzo : `€ ${zoomCar.prezzo}`}`
                      : null,
                    zoomCar?.uploaded_by_name ? `Caricato da: ${zoomCar.uploaded_by_name}` : null,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.zoomCloseBtn}
                onPress={() => setZoomCar(null)}
              >
                <Text style={styles.zoomCloseText}>✕ Chiudi</Text>
              </TouchableOpacity>
            </View>

            {zoomCar?.image_url ? (
              <Image
                source={{ uri: zoomCar.image_url }}
                style={styles.zoomFullImage}
                resizeMode="contain"
              />
            ) : null}

            {zoomCar?.note ? (
              <Text style={styles.zoomNoteText}>{zoomCar.note}</Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0E',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#111118',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 158, 11, 0.25)',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 220,
    gap: 10,
  },
  backBtn: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
    flexShrink: 0,
  },
  backBtnText: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 13,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FBBF24',
    fontSize: 18,
    fontWeight: '900',
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countPill: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  countPillText: {
    color: '#FBBF24',
    fontWeight: '800',
    fontSize: 12,
  },
  refreshBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  refreshBtnText: {
    color: '#E2E8F0',
    fontWeight: '700',
    fontSize: 12,
  },
  scrollContent: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  pageInner: {
    width: '100%',
    maxWidth: 1120,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
  },
  statusBannerSuccess: {
    backgroundColor: 'rgba(22, 163, 74, 0.16)',
    borderColor: 'rgba(34, 197, 94, 0.45)',
  },
  statusBannerError: {
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  statusBannerText: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 13,
    flex: 1,
  },
  statusBannerClose: {
    color: '#CBD5E1',
    fontWeight: '800',
    fontSize: 14,
    paddingLeft: 12,
  },
  uploadCard: {
    backgroundColor: '#13141C',
    borderRadius: 18,
    padding: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    marginBottom: 26,
  },
  uploadCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  sectionEyebrow: {
    color: '#F59E0B',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  trialBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderColor: '#F59E0B',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  trialBadgeText: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  uploadLayout: {
    flexDirection: 'row',
    gap: 20,
  },
  photoPickerCol: {
    width: 310,
    gap: 10,
  },
  dropZone: {
    height: 230,
    borderRadius: 14,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 158, 11, 0.55)',
    backgroundColor: 'rgba(245, 158, 11, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  dropZoneEmoji: {
    fontSize: 42,
    marginBottom: 8,
  },
  dropZoneTitle: {
    color: '#FBBF24',
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
  },
  dropZoneSub: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
  },
  previewBox: {
    height: 230,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0B0C10',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  changePhotoOverlayBtn: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  changePhotoOverlayText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  removePreviewBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(220, 38, 38, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removePreviewBtnText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
  cameraBtn: {
    backgroundColor: '#1E293B',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  cameraBtnText: {
    color: '#FBBF24',
    fontWeight: '800',
    fontSize: 13,
  },
  formCol: {
    flex: 1,
  },
  inputLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
  },
  input: {
    backgroundColor: '#0B0C10',
    borderWidth: 1,
    borderColor: '#272936',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 12,
  },
  noteInput: {
    minHeight: 58,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
  },
  uploadSubmitBtn: {
    backgroundColor: '#F59E0B',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 5,
  },
  uploadSubmitBtnText: {
    color: '#0F0F13',
    fontWeight: '900',
    fontSize: 15,
  },
  galleryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    marginBottom: 16,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#13141C',
    borderWidth: 1,
    borderColor: '#272936',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    width: 300,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
  },
  emptyBox: {
    backgroundColor: '#13141C',
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  emptyEmoji: {
    fontSize: 42,
    marginBottom: 8,
  },
  emptyTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  emptySubText: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  carCard: {
    backgroundColor: '#13141C',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  carImageWrap: {
    width: '100%',
    height: 200,
    backgroundColor: '#0B0C10',
    position: 'relative',
  },
  carImage: {
    width: '100%',
    height: '100%',
  },
  targaChip: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  targaChipText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 11,
    letterSpacing: 0.7,
  },
  priceChip: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  priceChipText: {
    color: '#0F0F13',
    fontWeight: '900',
    fontSize: 13,
  },
  carCardBody: {
    padding: 14,
  },
  carTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  carNote: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  carMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
    gap: 8,
  },
  carVendorText: {
    color: '#FBBF24',
    fontSize: 11,
    fontWeight: '700',
    flex: 1,
  },
  carDateText: {
    color: '#64748B',
    fontSize: 11,
  },
  carActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  zoomBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  zoomBtnText: {
    color: '#E2E8F0',
    fontWeight: '700',
    fontSize: 12,
  },
  deleteBtn: {
    backgroundColor: 'rgba(220, 38, 38, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    color: '#F87171',
    fontWeight: '700',
    fontSize: 12,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  zoomBox: {
    width: '100%',
    maxWidth: 920,
    backgroundColor: '#13141C',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  zoomTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 10,
  },
  zoomTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
  },
  zoomSub: {
    color: '#FBBF24',
    fontSize: 12,
    marginTop: 2,
  },
  zoomCloseBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  zoomCloseText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  zoomFullImage: {
    width: '100%',
    height: 460,
    borderRadius: 12,
    backgroundColor: '#000000',
  },
  zoomNoteText: {
    color: '#CBD5E1',
    fontSize: 13,
    marginTop: 12,
  },
});

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  StatusBar,
  useWindowDimensions,
  Platform,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import axios from 'axios';
import { BASE_URL } from '../config/apiConfig';
import { safeGoBack } from '../utils/safeNav';

// Clean, Compact, Responsive Progress-Line Row for Admin Unified All-Clients View
function AdminClientProgressRow({ item, idx, isPhone = false, showSegnalatoreBadge = false, onPressSegnalatore }) {
  const progress = item.progress || 25;
  const step1Done = progress >= 25;
  const step2Done = progress >= 50;
  const step3Done = progress >= 75;
  const step4Done = progress >= 100;

  const badgeBg =
    progress === 100
      ? '#DCFCE7'
      : progress === 75
        ? '#EDE9FE'
        : progress === 50
          ? '#DBEAFE'
          : '#FEF3C7';

  const badgeColor =
    progress === 100
      ? '#15803D'
      : progress === 75
        ? '#6D28D9'
        : progress === 50
          ? '#1D4ED8'
          : '#B45309';

  const barFillColor =
    progress === 100
      ? '#16A34A'
      : progress === 75
        ? '#7C3AED'
        : progress === 50
          ? '#2563EB'
          : '#F59E0B';

  const steps = [
    {
      pct: '25%',
      label: 'Richiesta BDC',
      sub: item.qr_date
        ? new Date(item.qr_date).toLocaleDateString('it-IT')
        : 'Inviata',
      done: step1Done,
    },
    {
      pct: '50%',
      label: 'Preventivo',
      sub: item.preventivo_data || 'In attesa',
      done: step2Done,
    },
    {
      pct: '75%',
      label: 'Contratto',
      sub: item.approvazione_finanziamento || 'In attesa',
      done: step3Done,
    },
    {
      pct: '100%',
      label: 'Consegna',
      sub: item.consegne || 'In attesa',
      done: step4Done,
    },
  ];

  const isEven = idx % 2 === 0;

  return (
    <View
      style={[
        styles.compactDiagramCard,
        { backgroundColor: isEven ? '#FFFFFF' : '#FAFCFF' },
      ]}
    >
      {/* Top Row: Client Name + Pratica on Left | Clean Percentage Pill (+ Segnalatore in Chronological mode) */}
      <View style={styles.compactCardTop}>
        <View style={styles.compactNameRow}>
          <Text style={styles.compactRowNum}>{idx + 1}.</Text>
          <Text style={styles.compactClientName} numberOfLines={1}>
            {item.client_name}
          </Text>
          {item.indice ? (
            <View style={styles.compactPraticaBadge}>
              <Text style={styles.compactPraticaText}>#{item.indice}</Text>
            </View>
          ) : null}
          {item.client_phone ? (
            <Text style={styles.compactPhoneText}>📞 {item.client_phone}</Text>
          ) : null}
        </View>

        <View style={styles.compactRightGroup}>
          <View style={[styles.compactPctPill, { backgroundColor: badgeBg }]}>
            <Text style={[styles.compactPctPillText, { color: badgeColor }]}>
              {progress}% {progress === 100 ? '✓ Completato' : 'In corso'}
            </Text>
          </View>

          {showSegnalatoreBadge && (
            <TouchableOpacity
              style={styles.segAttributionPill}
              activeOpacity={0.75}
              onPress={() => onPressSegnalatore && onPressSegnalatore(item)}
            >
              <Text style={styles.segAttributionLabel} numberOfLines={1}>
                📣 {item.segnalatore_name || 'Segnalatore'}
              </Text>
              <View style={styles.segAttributionCodeBadge}>
                <Text style={styles.segAttributionCodeText}>
                  {item.segnalatore_code || '-'}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Sleek Visual Progress Line */}
      <View style={styles.compactBarTrack}>
        <View
          style={[
            styles.compactBarFill,
            { width: `${progress}%`, backgroundColor: barFillColor },
          ]}
        />
      </View>

      {/* Simple 4-Step Inline Row (4-col on desktop/tablet, crisp 2x2 grid on phones) */}
      <View style={[styles.compactStepsRow, isPhone && styles.compactStepsRowPhone]}>
        {steps.map((st, sIdx) => (
          <View key={st.pct} style={isPhone ? styles.compactStepColPhone : styles.compactStepCol}>
            <View style={styles.compactStepHeader}>
              <View
                style={[
                  styles.compactCircle,
                  st.done && {
                    backgroundColor: barFillColor,
                    borderColor: barFillColor,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.compactCircleText,
                    st.done && { color: '#FFFFFF', fontWeight: '900' },
                  ]}
                >
                  {st.done ? '✓' : sIdx + 1}
                </Text>
              </View>
              <Text
                style={[
                  styles.compactStepPct,
                  st.done && { color: barFillColor, fontWeight: '800' },
                ]}
              >
                {st.pct}
              </Text>
              <Text
                style={[
                  styles.compactStepLabel,
                  st.done && { color: '#0F172A', fontWeight: '700' },
                ]}
                numberOfLines={1}
              >
                {st.label}
              </Text>
            </View>
            <Text
              style={[
                styles.compactStepDate,
                st.done && { color: '#475569', fontWeight: '600' },
              ]}
              numberOfLines={1}
            >
              {st.sub}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function AdminSegnalatoriScreen({ navigation, route }) {
  const { user, token } = route.params || {};
  const { width } = useWindowDimensions();
  const isCompact = width < 860;
  const isPhone = width < 700;

  const segFilterScrollRef = useRef(null);
  const segScrollXRef = useRef(0);

  const scrollSegFilters = (delta) => {
    const nextX = Math.max(0, (segScrollXRef.current || 0) + delta);
    segScrollXRef.current = nextX;
    if (segFilterScrollRef.current && segFilterScrollRef.current.scrollTo) {
      segFilterScrollRef.current.scrollTo({ x: nextX, animated: true });
    }
  };

  const [viewMode, setViewMode] = useState('segnalatori'); // 'segnalatori' | 'clients'
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'active' | 'logged'

  // Unified All-Clients Progress Overview state (Admin only)
  const [allClients, setAllClients] = useState([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [clientsLayout, setClientsLayout] = useState('grouped'); // 'grouped' (Per Segnalatore) | 'recent' (Ultimi 20)
  const [selectedSegCode, setSelectedSegCode] = useState('ALL'); // 'ALL' or specific code like '7V'
  const [segPickerVisible, setSegPickerVisible] = useState(false);
  const [segPickerSearch, setSegPickerSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState({}); // { '7V': true }

  const fetchSegnalatori = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      const res = await axios.get(`${BASE_URL}/api/segnalatori/list`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.data?.segnalatori) {
        setList(res.data.segnalatori);
      }
    } catch (err) {
      console.log('Error fetching segnalatori:', err.message);
    } finally {
      if (!isSilent) setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  const fetchAllClients = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoadingClients(true);
      const res = await axios.get(`${BASE_URL}/api/segnalatori/admin/all-clients`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.data?.clients) {
        setAllClients(res.data.clients);
      }
    } catch (err) {
      console.log('Error fetching all segnalatori clients:', err.message);
    } finally {
      if (!isSilent) setLoadingClients(false);
    }
  }, [token]);

  useEffect(() => {
    fetchSegnalatori(false);
    fetchAllClients(false);
    const interval = setInterval(() => {
      fetchSegnalatori(true);
      fetchAllClients(true);
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchSegnalatori, fetchAllClients]);

  const activeCount = useMemo(() => list.filter((x) => x.attivo).length, [list]);
  const loggedCount = useMemo(() => list.filter((x) => x.last_login_at).length, [list]);

  const filteredList = useMemo(() => {
    return list.filter((item) => {
      if (filterMode === 'active' && !item.attivo) return false;
      if (filterMode === 'logged' && !item.last_login_at) return false;
      const q = search.toLowerCase().trim();
      if (!q) return true;
      return (
        String(item.full_code || '').toLowerCase().includes(q) ||
        String(item.cognome_nome || '').toLowerCase().includes(q) ||
        String(item.email || '').toLowerCase().includes(q) ||
        String(item.telefono || '').toLowerCase().includes(q)
      );
    });
  }, [list, search, filterMode]);

  // Unique Segnalatori who have at least 1 client (for quick 1-click Segnalatore filter pills, ordered by Codice)
  const segnalatoriWithClients = useMemo(() => {
    const map = new Map();
    for (const c of allClients) {
      const code = String(c.segnalatore_code || '-').toUpperCase();
      if (!map.has(code)) {
        map.set(code, {
          code,
          num: c.segnalatore_num ?? 999999,
          name: c.segnalatore_name || `Segnalatore ${code}`,
          count: 0,
        });
      }
      map.get(code).count += 1;
    }
    return Array.from(map.values()).sort((a, b) => a.num - b.num);
  }, [allClients]);

  const selectedSegObj = useMemo(
    () => segnalatoriWithClients.find((s) => s.code === selectedSegCode) || null,
    [segnalatoriWithClients, selectedSegCode]
  );

  const filteredSegPickerList = useMemo(() => {
    const q = segPickerSearch.toLowerCase().trim();
    if (!q) return segnalatoriWithClients;
    return segnalatoriWithClients.filter(
      (s) =>
        String(s.code || '').toLowerCase().includes(q) ||
        String(s.name || '').toLowerCase().includes(q)
    );
  }, [segnalatoriWithClients, segPickerSearch]);

  // Filtered clients respecting Search + Segnalatore filter
  const filteredAllClients = useMemo(() => {
    const q = clientSearch.toLowerCase().trim();
    let rows = allClients;
    if (selectedSegCode !== 'ALL') {
      rows = rows.filter(
        (c) => String(c.segnalatore_code || '').toUpperCase() === selectedSegCode
      );
    }
    if (q) {
      rows = rows.filter(
        (c) =>
          String(c.client_name || '').toLowerCase().includes(q) ||
          String(c.indice || '').toLowerCase().includes(q) ||
          String(c.segnalatore_name || '').toLowerCase().includes(q) ||
          String(c.segnalatore_code || '').toLowerCase().includes(q)
      );
    }
    if (clientsLayout === 'recent' && !q && selectedSegCode === 'ALL') {
      return rows.slice(0, 20);
    }
    return rows;
  }, [allClients, clientSearch, selectedSegCode, clientsLayout]);

  // Organized groups: Segnalatore #1 + their clients in order, Segnalatore #2 + their clients in order...
  const groupedBySegnalatore = useMemo(() => {
    const map = new Map();
    for (const c of filteredAllClients) {
      const code = String(c.segnalatore_code || '-').toUpperCase();
      if (!map.has(code)) {
        map.set(code, {
          code,
          num: c.segnalatore_num ?? 999999,
          name: c.segnalatore_name || `Segnalatore ${code}`,
          clients: [],
          completedCount: 0,
        });
      }
      const grp = map.get(code);
      grp.clients.push(c);
      if ((c.progress || 25) === 100) grp.completedCount += 1;
    }
    return Array.from(map.values()).sort((a, b) => a.num - b.num);
  }, [filteredAllClients]);

  const toggleGroupCollapse = (code) => {
    setCollapsedGroups((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const allCollapsed = useMemo(() => {
    if (groupedBySegnalatore.length === 0) return false;
    return groupedBySegnalatore.every((g) => Boolean(collapsedGroups[g.code]));
  }, [groupedBySegnalatore, collapsedGroups]);

  const handleToggleAllGroups = () => {
    if (allCollapsed) {
      setCollapsedGroups({});
    } else {
      const next = {};
      groupedBySegnalatore.forEach((g) => {
        next[g.code] = true;
      });
      setCollapsedGroups(next);
    }
  };

  const handleOpenRow = (item) => {
    navigation.navigate('SegnalatoreScreen', {
      user,
      token,
      isAdminPreview: true,
      previewSegnalatore: item,
    });
  };

  const handleOpenSegnalatoreFromClient = (clientItem) => {
    const match = list.find(
      (s) =>
        String(s.full_code || '').toUpperCase() ===
        String(clientItem.segnalatore_code || '').toUpperCase() ||
        Number(s.codice) === Number(clientItem.segnalatore_num)
    );
    if (match) {
      handleOpenRow(match);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* ── Top Professional Toolbar Header ── */}
      <View style={[styles.topHeader, isPhone && styles.topHeaderPhone]}>
        <View style={[styles.headerLeft, isPhone && { width: '100%', gap: 10 }]}>
          <TouchableOpacity
            style={[styles.backBtn, isPhone && { paddingHorizontal: 10, paddingVertical: 6 }]}
            onPress={() => {
              if (viewMode === 'clients') {
                setViewMode('segnalatori');
              } else {
                safeGoBack(navigation, route.params, 'AdminDashboard');
              }
            }}
          >
            <Text style={styles.backBtnText}>
              {viewMode === 'clients' ? '← Segnalatori' : '← Dashboard'}
            </Text>
          </TouchableOpacity>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[styles.headerTitle, isPhone && { fontSize: 16 }]}
              numberOfLines={1}
            >
              {viewMode === 'clients'
                ? 'Avanzamento Clienti'
                : 'Registro Segnalatori'}
            </Text>
          </View>
        </View>

        {/* Summary KPI Badges + Admin-Only All-Clients Overview Button + Refresh */}
        <View style={[styles.headerRight, isPhone && { width: '100%', gap: 6 }]}>
          <TouchableOpacity
            style={[
              styles.allClientsToggleBtn,
              viewMode === 'clients' && styles.allClientsToggleBtnActive,
              isPhone && { paddingHorizontal: 9, paddingVertical: 6 },
            ]}
            activeOpacity={0.82}
            onPress={() =>
              setViewMode((prev) => (prev === 'clients' ? 'segnalatori' : 'clients'))
            }
          >
            <Text style={[styles.allClientsToggleText, isPhone && { fontSize: 11 }]}>
              {viewMode === 'clients'
                ? '📋 Registro Segnalatori'
                : `📊 Avanzamento Clienti (${allClients.length})`}
            </Text>
          </TouchableOpacity>

          <View style={[styles.kpiPill, isPhone && styles.kpiPillPhone]}>
            <Text style={styles.kpiLabel}>TOT</Text>
            <Text style={styles.kpiValue}>{list.length}</Text>
          </View>
          <View style={[styles.kpiPill, styles.kpiPillGreen, isPhone && styles.kpiPillPhone]}>
            <Text style={[styles.kpiLabel, { color: '#34D399' }]}>ATT</Text>
            <Text style={[styles.kpiValue, { color: '#34D399' }]}>{activeCount}</Text>
          </View>
          <View style={[styles.kpiPill, styles.kpiPillBlue, isPhone && styles.kpiPillPhone]}>
            <Text style={[styles.kpiLabel, { color: '#38BDF8' }]}>ON</Text>
            <Text style={[styles.kpiValue, { color: '#38BDF8' }]}>{loggedCount}</Text>
          </View>
          <TouchableOpacity
            style={[styles.refreshBtn, isPhone && { paddingHorizontal: 9, paddingVertical: 6 }]}
            onPress={() => {
              fetchSegnalatori(false);
              fetchAllClients(false);
            }}
          >
            <Text style={[styles.refreshBtnText, isPhone && { fontSize: 11 }]}>↻ Aggiorna</Text>
          </TouchableOpacity>
        </View>
      </View>

      {viewMode === 'clients' ? (
        /* ═══════════════════════════════════════════════════════════════════
           ADMIN-ONLY ORGANIZED VIEW: GROUPED BY SEGNALATORE + CLEAN FILTERS
           ═══════════════════════════════════════════════════════════════════ */
        <View style={[styles.clientsOverviewOuter, isPhone && { paddingHorizontal: 8, paddingVertical: 8 }]}>
          <View style={[styles.clientsOverviewCard, isPhone && { padding: 10, borderRadius: 10 }]}>
            {/* Row 1: Search Box + Layout Mode Toggle (Per Segnalatore vs Ultimi 20) */}
            <View style={styles.clientsControlsRow}>
              <View style={styles.clientsSearchBox}>
                <Text style={{ fontSize: 13, marginRight: 6 }}>🔍</Text>
                <TextInput
                  style={styles.clientsSearchInput}
                  placeholder="Cerca segnalatore, codice (es. 7V, 9V) o nome cliente..."
                  placeholderTextColor="#94A3B8"
                  value={clientSearch}
                  onChangeText={setClientSearch}
                />
                {clientSearch.length > 0 && (
                  <TouchableOpacity onPress={() => setClientSearch('')}>
                    <Text style={{ color: '#64748B', paddingHorizontal: 5, fontWeight: '800' }}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.layoutToggleGroup}>
                <TouchableOpacity
                  style={[
                    styles.layoutToggleBtn,
                    clientsLayout === 'grouped' && styles.layoutToggleBtnActive,
                  ]}
                  onPress={() => setClientsLayout('grouped')}
                >
                  <Text
                    style={[
                      styles.layoutToggleText,
                      clientsLayout === 'grouped' && styles.layoutToggleTextActive,
                    ]}
                  >
                    📁 Per Segnalatore ({groupedBySegnalatore.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.layoutToggleBtn,
                    clientsLayout === 'recent' && styles.layoutToggleBtnActive,
                  ]}
                  onPress={() => setClientsLayout('recent')}
                >
                  <Text
                    style={[
                      styles.layoutToggleText,
                      clientsLayout === 'recent' && styles.layoutToggleTextActive,
                    ]}
                  >
                    🕒 Ultimi 20
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Row 2: Clean Segnalatore Dropdown Filter + Expand/Collapse */}
            <View style={[styles.segDropdownBar, isPhone && { flexDirection: 'column', alignItems: 'stretch' }]}>
              <TouchableOpacity
                style={[
                  styles.segDropdownTrigger,
                  selectedSegCode !== 'ALL' && styles.segDropdownTriggerActive,
                  isPhone && { width: '100%', minWidth: 0, maxWidth: '100%', flex: 0 },
                ]}
                activeOpacity={0.8}
                onPress={() => {
                  setSegPickerSearch('');
                  setSegPickerVisible(true);
                }}
              >
                <View style={styles.segDropdownLeft}>
                  {selectedSegObj ? (
                    <>
                      <View style={styles.segDropdownCodePill}>
                        <Text style={styles.segDropdownCodeText}>{selectedSegObj.code}</Text>
                      </View>
                      <Text style={styles.segDropdownValueActive} numberOfLines={1}>
                        {selectedSegObj.name} ({selectedSegObj.count})
                      </Text>
                    </>
                  ) : (
                    <>
                      <Text style={{ fontSize: 13 }}>🎯</Text>
                      <Text style={styles.segDropdownLabel} numberOfLines={1}>
                        Segnalatore:{' '}
                        <Text style={styles.segDropdownValue}>
                          Tutti ({segnalatoriWithClients.length})
                        </Text>
                      </Text>
                    </>
                  )}
                </View>

                <View style={styles.segDropdownRight}>
                  {selectedSegCode !== 'ALL' && (
                    <TouchableOpacity
                      style={styles.segDropdownClearBtn}
                      onPress={(e) => {
                        if (e?.stopPropagation) e.stopPropagation();
                        setSelectedSegCode('ALL');
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.segDropdownClearText}>✕</Text>
                    </TouchableOpacity>
                  )}
                  <Text style={styles.segDropdownArrow}>▾</Text>
                </View>
              </TouchableOpacity>

              <View style={styles.segDropdownActionsRight}>
                <View style={styles.totalClientsBadge}>
                  <Text style={styles.totalClientsBadgeText}>
                    👥 {filteredAllClients.length}{' '}
                    {filteredAllClients.length === 1 ? 'Cliente' : 'Clienti'}
                  </Text>
                </View>

                {clientsLayout === 'grouped' && groupedBySegnalatore.length > 1 && (
                  <TouchableOpacity
                    style={styles.collapseAllBtn}
                    onPress={handleToggleAllGroups}
                  >
                    <Text style={styles.collapseAllBtnText}>
                      {allCollapsed ? '▾ Espandi tutti' : '▴ Riduci tutti'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Searchable Segnalatore Picker Modal */}
            <Modal
              visible={segPickerVisible}
              transparent
              animationType="fade"
              onRequestClose={() => setSegPickerVisible(false)}
            >
              <TouchableOpacity
                style={styles.segModalBackdrop}
                activeOpacity={1}
                onPress={() => setSegPickerVisible(false)}
              >
                <TouchableOpacity
                  activeOpacity={1}
                  style={styles.segModalCard}
                  onPress={() => {}}
                >
                  <View style={styles.segModalHeader}>
                    <View>
                      <Text style={styles.segModalTitle}>🎯 Filtra per Segnalatore</Text>
                      <Text style={styles.segModalSubtitle}>
                        {segnalatoriWithClients.length} segnalatori • {allClients.length} clienti totali
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.segModalCloseBtn}
                      onPress={() => setSegPickerVisible(false)}
                    >
                      <Text style={styles.segModalCloseText}>✕</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.segModalSearchBox}>
                    <Text style={{ fontSize: 13, marginRight: 6 }}>🔍</Text>
                    <TextInput
                      style={styles.segModalSearchInput}
                      placeholder="Cerca per codice (es. 1P, 3V) o nome..."
                      placeholderTextColor="#94A3B8"
                      value={segPickerSearch}
                      onChangeText={setSegPickerSearch}
                    />
                    {segPickerSearch.length > 0 && (
                      <TouchableOpacity onPress={() => setSegPickerSearch('')}>
                        <Text style={{ color: '#64748B', fontWeight: '800', paddingHorizontal: 4 }}>✕</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <ScrollView style={styles.segModalList} showsVerticalScrollIndicator={true}>
                    {!segPickerSearch.trim() && (
                      <TouchableOpacity
                        style={[
                          styles.segModalRow,
                          selectedSegCode === 'ALL' && styles.segModalRowActive,
                        ]}
                        onPress={() => {
                          setSelectedSegCode('ALL');
                          setSegPickerVisible(false);
                        }}
                      >
                        <View style={styles.segModalRowLeft}>
                          <View style={[styles.segModalCodeBadge, { backgroundColor: '#0F172A' }]}>
                            <Text style={styles.segModalCodeText}>ALL</Text>
                          </View>
                          <Text
                            style={[
                              styles.segModalRowName,
                              selectedSegCode === 'ALL' && styles.segModalRowNameActive,
                            ]}
                          >
                            Tutti i Segnalatori
                          </Text>
                        </View>
                        <View style={styles.segModalRowRight}>
                          <View style={styles.segModalCountPill}>
                            <Text style={styles.segModalCountText}>{allClients.length} Clienti</Text>
                          </View>
                          {selectedSegCode === 'ALL' && (
                            <Text style={styles.segModalCheck}>✓</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    )}

                    {filteredSegPickerList.length === 0 ? (
                      <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                        <Text style={{ color: '#64748B', fontSize: 13, fontWeight: '600' }}>
                          Nessun segnalatore trovato.
                        </Text>
                      </View>
                    ) : (
                      filteredSegPickerList.map((seg) => {
                        const isSel = selectedSegCode === seg.code;
                        return (
                          <TouchableOpacity
                            key={seg.code}
                            style={[
                              styles.segModalRow,
                              isSel && styles.segModalRowActive,
                            ]}
                            onPress={() => {
                              setSelectedSegCode(seg.code);
                              setSegPickerVisible(false);
                            }}
                          >
                            <View style={styles.segModalRowLeft}>
                              <View style={styles.segModalCodeBadge}>
                                <Text style={styles.segModalCodeText}>{seg.code}</Text>
                              </View>
                              <Text
                                style={[
                                  styles.segModalRowName,
                                  isSel && styles.segModalRowNameActive,
                                ]}
                                numberOfLines={1}
                              >
                                {seg.name}
                              </Text>
                            </View>
                            <View style={styles.segModalRowRight}>
                              <View style={styles.segModalCountPill}>
                                <Text style={styles.segModalCountText}>
                                  {seg.count} {seg.count === 1 ? 'Cliente' : 'Clienti'}
                                </Text>
                              </View>
                              {isSel && <Text style={styles.segModalCheck}>✓</Text>}
                            </View>
                          </TouchableOpacity>
                        );
                      })
                    )}
                  </ScrollView>
                </TouchableOpacity>
              </TouchableOpacity>
            </Modal>

            {loadingClients ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color="#DC002E" />
              </View>
            ) : filteredAllClients.length === 0 ? (
              <View style={styles.centerBox}>
                <Text style={{ color: '#64748B', fontSize: 14, fontWeight: '600' }}>
                  Nessun cliente trovato per i filtri selezionati.
                </Text>
              </View>
            ) : clientsLayout === 'grouped' ? (
              /* ── ORGANIZED GROUPED LIST: SEGNALATORE 1 + CLIENTS, SEGNALATORE 2 + CLIENTS ── */
              <ScrollView style={styles.clientsListScroll} showsVerticalScrollIndicator={true}>
                <View style={styles.groupsStack}>
                  {groupedBySegnalatore.map((group) => {
                    const isCollapsed = Boolean(collapsedGroups[group.code]);
                    return (
                      <View key={group.code} style={styles.segGroupCard}>
                        {/* Clean Segnalatore Group Header */}
                        <TouchableOpacity
                          style={styles.segGroupHeader}
                          activeOpacity={0.8}
                          onPress={() => toggleGroupCollapse(group.code)}
                        >
                          <View style={styles.segGroupHeaderLeft}>
                            <View style={styles.segGroupCodeBadge}>
                              <Text style={styles.segGroupCodeText}>{group.code}</Text>
                            </View>
                            <Text style={styles.segGroupName} numberOfLines={1}>
                              {group.name}
                            </Text>
                            <View style={styles.segGroupCountPill}>
                              <Text style={styles.segGroupCountText}>
                                {group.clients.length}{' '}
                                {group.clients.length === 1 ? 'Cliente' : 'Clienti'}
                              </Text>
                            </View>
                            {group.completedCount > 0 && (
                              <View style={styles.segGroupDonePill}>
                                <Text style={styles.segGroupDoneText}>
                                  ✓ {group.completedCount}{' '}
                                  {group.completedCount === 1 ? 'Consegna' : 'Consegne'}
                                </Text>
                              </View>
                            )}
                          </View>

                          <View style={styles.segGroupHeaderRight}>
                            <TouchableOpacity
                              style={styles.segGroupQrBtn}
                              onPress={() =>
                                handleOpenSegnalatoreFromClient({
                                  segnalatore_code: group.code,
                                  segnalatore_num: group.num,
                                })
                              }
                            >
                              <Text style={styles.segGroupQrBtnText}>QR →</Text>
                            </TouchableOpacity>
                            <Text style={styles.segGroupChevron}>
                              {isCollapsed ? '▸' : '▾'}
                            </Text>
                          </View>
                        </TouchableOpacity>

                        {/* Ordered Client Progress Rows belonging to this Segnalatore */}
                        {!isCollapsed && (
                          <View style={styles.segGroupClientsBody}>
                            {group.clients.map((item, idx) => (
                              <AdminClientProgressRow
                                key={item.id}
                                item={item}
                                idx={idx}
                                isPhone={isPhone}
                                showSegnalatoreBadge={false}
                                onPressSegnalatore={handleOpenSegnalatoreFromClient}
                              />
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            ) : (
              /* ── CHRONOLOGICAL RECENT LIST (Ultimi 20) WITH SEGNALATORE BADGE ON EACH ROW ── */
              <ScrollView style={styles.clientsListScroll} showsVerticalScrollIndicator={true}>
                <View style={styles.compactListContainer}>
                  {filteredAllClients.map((item, idx) => (
                    <AdminClientProgressRow
                      key={item.id}
                      item={item}
                      idx={idx}
                      isPhone={isPhone}
                      showSegnalatoreBadge={true}
                      onPressSegnalatore={handleOpenSegnalatoreFromClient}
                    />
                  ))}
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      ) : (
        <>
          {/* ── Search Bar & Filter Tabs Row ── */}
          <View style={styles.toolbarSection}>
            <View style={[styles.toolbarInner, isCompact && { flexDirection: 'column', alignItems: 'stretch' }]}>
              <View style={styles.searchWrapper}>
                <Text style={styles.searchIcon}>🔍</Text>
                <TextInput
                  style={styles.searchInput}
                  placeholder="Cerca per Codice (es. 20C), Cognome Nome, Email o Telefono..."
                  placeholderTextColor="#64748B"
                  value={search}
                  onChangeText={setSearch}
                />
                {search.length > 0 && (
                  <TouchableOpacity onPress={() => setSearch('')} style={styles.clearSearchBtn}>
                    <Text style={styles.clearSearchText}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>

              <View style={[styles.filterTabsGroup, isPhone && { width: '100%' }]}>
                <TouchableOpacity
                  style={[styles.filterTab, filterMode === 'all' && styles.filterTabActive, isPhone && { flex: 1, paddingHorizontal: 6, alignItems: 'center' }]}
                  onPress={() => setFilterMode('all')}
                >
                  <Text style={[styles.filterTabText, filterMode === 'all' && styles.filterTabTextActive, isPhone && { fontSize: 11 }]} numberOfLines={1}>
                    Tutti ({list.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.filterTab, filterMode === 'active' && styles.filterTabActive, isPhone && { flex: 1, paddingHorizontal: 6, alignItems: 'center' }]}
                  onPress={() => setFilterMode('active')}
                >
                  <Text style={[styles.filterTabText, filterMode === 'active' && styles.filterTabTextActive, isPhone && { fontSize: 11 }]} numberOfLines={1}>
                    ✓ Attivi ({activeCount})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.filterTab, filterMode === 'logged' && styles.filterTabActive, isPhone && { flex: 1, paddingHorizontal: 6, alignItems: 'center' }]}
                  onPress={() => setFilterMode('logged')}
                >
                  <Text style={[styles.filterTabText, filterMode === 'logged' && styles.filterTabTextActive, isPhone && { fontSize: 11 }]} numberOfLines={1}>
                    📱 Online ({loggedCount})
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* ── Main View: Clean Mobile Cards on Phones, Excel Table on Tablet/Desktop ── */}
          {isPhone ? (
            <View style={{ flex: 1, paddingHorizontal: 10, paddingTop: 10 }}>
              {loading ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="large" color="#38BDF8" />
                </View>
              ) : filteredList.length === 0 ? (
                <View style={styles.centerBox}>
                  <Text style={styles.emptyText}>Nessun segnalatore trovato per i filtri selezionati.</Text>
                </View>
              ) : (
                <ScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={() => {
                        setRefreshing(true);
                        fetchSegnalatori(false);
                      }}
                      tintColor="#38BDF8"
                    />
                  }
                >
                  {filteredList.map((item) => {
                    const hasLoggedIn = Boolean(item.last_login_at);
                    const loginDateStr = hasLoggedIn
                      ? new Date(item.last_login_at).toLocaleDateString('it-IT', {
                          day: '2-digit',
                          month: '2-digit',
                          year: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : null;

                    return (
                      <TouchableOpacity
                        key={String(item.codice)}
                        style={styles.mobileSegCard}
                        activeOpacity={0.78}
                        onPress={() => handleOpenRow(item)}
                      >
                        <View style={styles.mobileSegTop}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 }}>
                            <View style={styles.codeChip}>
                              <Text style={styles.codeChipText}>{item.full_code}</Text>
                            </View>
                            <Text style={styles.mobileSegName} numberOfLines={1}>
                              {item.cognome_nome}
                            </Text>
                          </View>

                          <View style={styles.actionQrBtn}>
                            <Text style={styles.actionQrBtnText}>QR →</Text>
                          </View>
                        </View>

                        <View style={styles.mobileSegMetaRow}>
                          <View style={[styles.statusDotBadge, item.attivo ? styles.statusActiveBg : styles.statusInactiveBg]}>
                            <View style={[styles.statusDot, { backgroundColor: item.attivo ? '#10B981' : '#64748B' }]} />
                            <Text style={[styles.statusBadgeLabel, { color: item.attivo ? '#34D399' : '#94A3B8' }]}>
                              {item.attivo ? 'Attivo' : 'Inattivo'}
                            </Text>
                          </View>

                          <Text style={[styles.cellMoneyText, Number(item.tariffa_provv) > 0 && { color: '#FBBF24' }]}>
                            € {Number(item.tariffa_provv || 0)}
                          </Text>

                          {item.data_attivazione ? (
                            <Text style={styles.cellNormalText}>📅 {item.data_attivazione}</Text>
                          ) : null}

                          {hasLoggedIn && (
                            <View style={styles.onlineBadge}>
                              <Text style={styles.onlineBadgeText}>● {loginDateStr}</Text>
                            </View>
                          )}
                        </View>

                        {(item.telefono || item.email) ? (
                          <View style={styles.mobileSegContactRow}>
                            {item.telefono ? (
                              <Text style={styles.cellNormalText} numberOfLines={1}>📞 {item.telefono}</Text>
                            ) : null}
                            {item.email ? (
                              <Text style={styles.cellEmailText} numberOfLines={1}>✉️ {item.email}</Text>
                            ) : null}
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : (
          <View style={styles.tableWrapperOuter}>
            <View style={styles.tableContainer}>
              {/* Sticky Table Header Row */}
              <ScrollView
                horizontal={isCompact}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ flexGrow: 1 }}
              >
                <View style={{ flex: 1, minWidth: isCompact ? 920 : '100%' }}>
                  <View style={styles.tableHeaderRow}>
                    <Text style={[styles.thText, styles.colCode]}>CODICE</Text>
                    <Text style={[styles.thText, styles.colName]}>COGNOME E NOME</Text>
                    <Text style={[styles.thText, styles.colTipo]}>TIPO</Text>
                    <Text style={[styles.thText, styles.colTariffa]}>TARIFFA</Text>
                    <Text style={[styles.thText, styles.colStatus]}>STATO</Text>
                    <Text style={[styles.thText, styles.colDate]}>ATTIVAZIONE</Text>
                    <Text style={[styles.thText, styles.colPhone]}>TELEFONO</Text>
                    <Text style={[styles.thText, styles.colEmail]}>E-MAIL</Text>
                    <Text style={[styles.thText, styles.colLogin]}>ACCESSO APP</Text>
                    <Text style={[styles.thText, styles.colAction]}>AZIONE</Text>
                  </View>

                  {loading ? (
                    <View style={styles.centerBox}>
                      <ActivityIndicator size="large" color="#38BDF8" />
                    </View>
                  ) : filteredList.length === 0 ? (
                    <View style={styles.centerBox}>
                      <Text style={styles.emptyText}>Nessun segnalatore trovato per i filtri selezionati.</Text>
                    </View>
                  ) : (
                    <ScrollView
                      style={styles.tableBodyScroll}
                      refreshControl={
                        <RefreshControl
                          refreshing={refreshing}
                          onRefresh={() => {
                            setRefreshing(true);
                            fetchSegnalatori(false);
                          }}
                          tintColor="#38BDF8"
                        />
                      }
                    >
                      {filteredList.map((item, idx) => {
                        const isEven = idx % 2 === 0;
                        const hasLoggedIn = Boolean(item.last_login_at);
                        const loginDateStr = hasLoggedIn
                          ? new Date(item.last_login_at).toLocaleDateString('it-IT', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                          : null;

                        return (
                          <TouchableOpacity
                            key={String(item.codice)}
                            style={[
                              styles.tableRow,
                              isEven ? styles.tableRowEven : styles.tableRowOdd,
                            ]}
                            activeOpacity={0.75}
                            onPress={() => handleOpenRow(item)}
                          >
                            {/* 1. CODICE */}
                            <View style={[styles.tdCell, styles.colCode]}>
                              <View style={styles.codeChip}>
                                <Text style={styles.codeChipText}>{item.full_code}</Text>
                              </View>
                            </View>

                            {/* 2. COGNOME E NOME */}
                            <View style={[styles.tdCell, styles.colName]}>
                              <Text style={styles.cellNameText} numberOfLines={1}>
                                {item.cognome_nome}
                              </Text>
                            </View>

                            {/* 3. TIPO */}
                            <View style={[styles.tdCell, styles.colTipo]}>
                              <View style={styles.tipoBadge}>
                                <Text style={styles.tipoBadgeText}>{item.tipo || '-'}</Text>
                              </View>
                            </View>

                            {/* 4. TARIFFA */}
                            <View style={[styles.tdCell, styles.colTariffa]}>
                              <Text
                                style={[
                                  styles.cellMoneyText,
                                  Number(item.tariffa_provv) > 0 && { color: '#FBBF24' },
                                ]}
                              >
                                € {Number(item.tariffa_provv || 0)}
                              </Text>
                            </View>

                            {/* 5. STATO (Attivo) */}
                            <View style={[styles.tdCell, styles.colStatus]}>
                              <View
                                style={[
                                  styles.statusDotBadge,
                                  item.attivo ? styles.statusActiveBg : styles.statusInactiveBg,
                                ]}
                              >
                                <View
                                  style={[
                                    styles.statusDot,
                                    { backgroundColor: item.attivo ? '#10B981' : '#64748B' },
                                  ]}
                                />
                                <Text
                                  style={[
                                    styles.statusBadgeLabel,
                                    { color: item.attivo ? '#34D399' : '#94A3B8' },
                                  ]}
                                >
                                  {item.attivo ? 'Attivo' : 'Inattivo'}
                                </Text>
                              </View>
                            </View>

                            {/* 6. DATA ATTIVAZIONE */}
                            <View style={[styles.tdCell, styles.colDate]}>
                              <Text style={styles.cellNormalText}>
                                {item.data_attivazione || '—'}
                              </Text>
                            </View>

                            {/* 7. TELEFONO */}
                            <View style={[styles.tdCell, styles.colPhone]}>
                              <Text style={styles.cellNormalText} numberOfLines={1}>
                                {item.telefono || '—'}
                              </Text>
                            </View>

                            {/* 8. E-MAIL */}
                            <View style={[styles.tdCell, styles.colEmail]}>
                              <Text
                                style={[
                                  styles.cellEmailText,
                                  !item.email && { color: '#475569', fontStyle: 'italic' },
                                ]}
                                numberOfLines={1}
                              >
                                {item.email || '—'}
                              </Text>
                            </View>

                            {/* 9. ACCESSO APP */}
                            <View style={[styles.tdCell, styles.colLogin]}>
                              {hasLoggedIn ? (
                                <View style={styles.onlineBadge}>
                                  <Text style={styles.onlineBadgeText}>● {loginDateStr}</Text>
                                </View>
                              ) : (
                                <Text style={styles.neverLoggedText}>Mai entrato</Text>
                              )}
                            </View>

                            {/* 10. AZIONE (QR Code) */}
                            <View style={[styles.tdCell, styles.colAction]}>
                              <View style={styles.actionQrBtn}>
                                <Text style={styles.actionQrBtnText}>QR Code →</Text>
                              </View>
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              </ScrollView>
            </View>
          </View>
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0F19',
    width: '100%',
    maxWidth: '100%',
    overflow: 'hidden',
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#111827',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 12,
  },
  topHeaderPhone: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flexShrink: 1,
    minWidth: 0,
  },
  backBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 8,
  },
  backBtnText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: 0.2,
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  kpiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 6,
  },
  kpiPillPhone: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    gap: 4,
  },
  kpiPillGreen: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: 'rgba(16,185,129,0.3)',
  },
  kpiPillBlue: {
    backgroundColor: 'rgba(56,189,248,0.1)',
    borderColor: 'rgba(56,189,248,0.3)',
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
  },
  kpiValue: {
    fontSize: 13,
    fontWeight: '900',
    color: '#F8FAFC',
  },
  refreshBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  toolbarSection: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  toolbarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  searchWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 38,
  },
  searchIcon: {
    fontSize: 13,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 13,
    paddingVertical: 0,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  clearSearchBtn: {
    paddingHorizontal: 6,
  },
  clearSearchText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  filterTabsGroup: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    padding: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 4,
  },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
  },
  filterTabActive: {
    backgroundColor: '#2563EB',
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
  },
  filterTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  tableWrapperOuter: {
    flex: 1,
    padding: 16,
  },
  tableContainer: {
    flex: 1,
    backgroundColor: '#111827',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderBottomWidth: 1.5,
    borderBottomColor: '#334155',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  thText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  tableBodyScroll: {
    flex: 1,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  tableRowEven: {
    backgroundColor: '#111827',
  },
  tableRowOdd: {
    backgroundColor: '#151E2E',
  },
  tdCell: {
    justifyContent: 'center',
    paddingRight: 8,
  },
  // Proportional Excel Column Widths
  colCode: { width: 78 },
  colName: { flex: 1.5, minWidth: 170 },
  colTipo: { width: 56, alignItems: 'center' },
  colTariffa: { width: 84 },
  colStatus: { width: 92 },
  colDate: { width: 96 },
  colPhone: { width: 115 },
  colEmail: { flex: 1.6, minWidth: 185 },
  colLogin: { width: 130 },
  colAction: { width: 94, alignItems: 'flex-end', paddingRight: 0 },

  codeChip: {
    backgroundColor: 'rgba(239,68,68,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  codeChipText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cellNameText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  tipoBadge: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    width: 26,
    height: 24,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipoBadgeText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '800',
  },
  cellMoneyText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontWeight: '700',
  },
  statusDotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
    gap: 5,
  },
  statusActiveBg: {
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  statusInactiveBg: {
    backgroundColor: 'rgba(100,116,139,0.15)',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  cellNormalText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
  },
  cellEmailText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '500',
  },
  onlineBadge: {
    backgroundColor: 'rgba(56,189,248,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.3)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  onlineBadgeText: {
    color: '#38BDF8',
    fontSize: 10.5,
    fontWeight: '700',
  },
  neverLoggedText: {
    color: '#475569',
    fontSize: 11.5,
  },
  actionQrBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#3B82F6',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  actionQrBtnText: {
    color: '#60A5FA',
    fontSize: 11,
    fontWeight: '700',
  },
  centerBox: {
    paddingVertical: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 13,
  },

  // ── Admin-Only All-Clients Overview Button & Compact Visual Progress Diagram ──
  allClientsToggleBtn: {
    backgroundColor: 'rgba(220, 0, 46, 0.16)',
    borderWidth: 1,
    borderColor: '#FF4757',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  allClientsToggleBtnActive: {
    backgroundColor: '#DC002E',
    borderColor: '#FF4757',
  },
  allClientsToggleText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  clientsOverviewOuter: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    paddingHorizontal: 16,
    paddingVertical: 14,
    overflow: 'hidden',
  },
  clientsOverviewCard: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  clientsControlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  clientsSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    paddingHorizontal: 10,
    height: 36,
    flex: 1,
    minWidth: 240,
  },
  clientsSearchInput: {
    flex: 1,
    color: '#0F172A',
    fontSize: 12.5,
  },
  clientsFilterChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  clientsFilterChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  clientFilterChip: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  clientFilterChipActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  clientFilterChipText: {
    color: '#334155',
    fontSize: 11.5,
    fontWeight: '700',
  },
  clientFilterChipTextActive: {
    color: '#FFFFFF',
  },
  clientsLegendBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 9,
    paddingVertical: 7,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  clientsLegendItem: {
    fontSize: 11.5,
    color: '#334155',
  },
  clientsListScroll: {
    flex: 1,
  },
  compactListContainer: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    overflow: 'hidden',
  },
  compactDiagramCard: {
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  compactCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  compactNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    flex: 1,
    minWidth: 140,
  },
  compactRowNum: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
  },
  compactClientName: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  compactPraticaBadge: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  compactPraticaText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  compactPhoneText: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '600',
  },
  compactRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  compactPctPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  compactPctPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  segAttributionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    paddingLeft: 8,
    paddingRight: 3,
    paddingVertical: 2,
    borderRadius: 999,
    gap: 5,
  },
  segAttributionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#881337',
    maxWidth: 170,
  },
  segAttributionCodeBadge: {
    backgroundColor: '#DC002E',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  segAttributionCodeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  compactBarTrack: {
    height: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 5,
  },
  compactBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  compactStepsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  compactStepsRowPhone: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
    columnGap: 6,
  },
  compactStepCol: {
    flex: 1,
    alignItems: 'flex-start',
    minWidth: 0,
  },
  compactStepColPhone: {
    width: '48%',
    flexBasis: '48%',
    flexGrow: 0,
    flexShrink: 0,
    alignItems: 'flex-start',
    minWidth: 0,
  },
  compactStepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  compactCircle: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCircleText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#64748B',
  },
  compactStepPct: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  compactStepLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#475569',
    flexShrink: 1,
  },
  compactStepDate: {
    fontSize: 9.5,
    color: '#94A3B8',
    marginLeft: 19,
    marginTop: 0,
  },

  // ── Clean Grouped-By-Segnalatore Styles ──
  layoutToggleGroup: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 9,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 3,
  },
  layoutToggleBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 7,
  },
  layoutToggleBtnActive: {
    backgroundColor: '#0F172A',
  },
  layoutToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  layoutToggleTextActive: {
    color: '#FFFFFF',
  },
  subFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  collapseAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  collapseAllBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  segQuickFilterWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    gap: 6,
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  segScrollArrowBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segScrollArrowText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  segQuickFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  segPillFilter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  segPillFilterActive: {
    backgroundColor: '#DC002E',
    borderColor: '#DC002E',
  },
  segPillFilterCode: {
    fontSize: 11,
    fontWeight: '900',
    color: '#DC002E',
  },
  segPillFilterText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
    maxWidth: 180,
  },
  segPillFilterTextActive: {
    color: '#FFFFFF',
  },
  groupsStack: {
    gap: 10,
    paddingBottom: 14,
  },
  segGroupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
  },
  segGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderLeftWidth: 4,
    borderLeftColor: '#DC002E',
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  segGroupHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  segGroupCodeBadge: {
    backgroundColor: '#DC002E',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  segGroupCodeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  segGroupName: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '900',
  },
  segGroupCountPill: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  segGroupCountText: {
    color: '#334155',
    fontSize: 11,
    fontWeight: '800',
  },
  segGroupDonePill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  segGroupDoneText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '800',
  },
  segGroupHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  segGroupQrBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  segGroupQrBtnText: {
    color: '#1E40AF',
    fontSize: 11,
    fontWeight: '800',
  },
  segGroupChevron: {
    color: '#64748B',
    fontSize: 15,
    fontWeight: '900',
    width: 16,
    textAlign: 'center',
  },
  segGroupClientsBody: {
    backgroundColor: '#FFFFFF',
  },

  // ── Clean Mobile Segnalatori Cards ──
  mobileSegCard: {
    backgroundColor: '#111827',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#1E293B',
    gap: 6,
  },
  mobileSegTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mobileSegName: {
    color: '#F8FAFC',
    fontSize: 13.5,
    fontWeight: '800',
    flex: 1,
  },
  mobileSegMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  mobileSegContactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },

  // ── Clean Segnalatore Dropdown Filter Bar & Searchable Picker Modal ──
  segDropdownBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  segDropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minWidth: 260,
    maxWidth: 420,
    flex: 1,
    gap: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  segDropdownTriggerActive: {
    borderColor: '#DC002E',
    backgroundColor: '#FFF5F6',
  },
  segDropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  segDropdownLabel: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '600',
  },
  segDropdownValue: {
    color: '#0F172A',
    fontWeight: '800',
  },
  segDropdownCodePill: {
    backgroundColor: '#DC002E',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
  },
  segDropdownCodeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  segDropdownValueActive: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '800',
    flex: 1,
  },
  segDropdownRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  segDropdownClearBtn: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segDropdownClearText: {
    color: '#DC002E',
    fontSize: 11,
    fontWeight: '900',
  },
  segDropdownArrow: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '900',
  },
  segDropdownActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexShrink: 0,
  },
  totalClientsBadge: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  totalClientsBadgeText: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '800',
  },
  segModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  segModalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '80%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  segModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 12,
  },
  segModalTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '900',
  },
  segModalSubtitle: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  segModalCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segModalCloseText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '900',
  },
  segModalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
    marginBottom: 10,
  },
  segModalSearchInput: {
    flex: 1,
    color: '#0F172A',
    fontSize: 13.5,
  },
  segModalList: {
    maxHeight: 360,
  },
  segModalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 4,
    gap: 8,
  },
  segModalRowActive: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  segModalRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  segModalCodeBadge: {
    backgroundColor: '#DC002E',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    minWidth: 38,
    alignItems: 'center',
    flexShrink: 0,
  },
  segModalCodeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  segModalRowName: {
    color: '#1E293B',
    fontSize: 13.5,
    fontWeight: '700',
    flex: 1,
  },
  segModalRowNameActive: {
    color: '#9F1239',
    fontWeight: '800',
  },
  segModalRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  segModalCountPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  segModalCountText: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '700',
  },
  segModalCheck: {
    color: '#DC002E',
    fontSize: 15,
    fontWeight: '900',
  },
});

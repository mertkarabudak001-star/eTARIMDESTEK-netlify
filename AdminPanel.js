import React, { useMemo, useState } from 'react';
import { Image, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { apiRequest } from './api';

const APPLICATION_STAGES = ['Başvuruya Açık', 'İnceleniyor', 'Onaylandı', 'Cüzdana Aktarıldı', 'Reddedildi'];
const ACTIVITY_LABELS = { agriculture: 'Tarım', livestock: 'Hayvancılık', other: 'Diğer çiftçilik işleri' };
const PROFILE_FIELDS = [
  ['fullName', 'Ad soyad'], ['age', 'Yaş'], ['email', 'E-posta'], ['phone', 'Telefon'],
  ['cityDistrict', 'İl / ilçe'], ['tcNo', 'T.C. kimlik no'], ['cksNo', 'ÇKS no'],
  ['landSize', 'Arazi büyüklüğü'], ['crops', 'Ekili ürünler'], ['bankName', 'Banka'], ['iban', 'IBAN'],
  ['activities', 'Çalışma alanları'], ['agricultureCrops', 'Tarım ürünleri'], ['agricultureLandSize', 'Tarım alanı'],
  ['largeLivestockDetails', 'Büyükbaş türü'], ['largeLivestockCount', 'Büyükbaş adedi'],
  ['smallLivestockDetails', 'Küçükbaş türü'], ['smallLivestockCount', 'Küçükbaş adedi'],
  ['otherWork', 'Diğer çiftçilik işi'], ['otherProducts', 'Diğer ürün / faaliyet'], ['otherScale', 'Diğer alan / ölçek'],
];

export default function AdminPanel({ branding, onBrandingChange, onExit }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminToken, setAdminToken] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [editProfile, setEditProfile] = useState(null);
  const [notice, setNotice] = useState('');
  const [brandingDraft, setBrandingDraft] = useState(branding);
  const [settingsNotice, setSettingsNotice] = useState('');

  const selectedAccount = accounts.find((account) => account.id === selectedId);
  const activeApplications = accounts.flatMap((account) => (account.applications || []).map((application) => ({ ...application, accountId: account.id })));
  const reviewCount = activeApplications.filter((application) => application.status === 'İnceleniyor').length;
  const approvedCount = activeApplications.filter((application) => application.status === 'Onaylandı').length;

  const beginEdit = (account) => {
    setSelectedId(account.id);
    setEditProfile({ ...account.profile, activities: (Array.isArray(account.profile?.activities) ? account.profile.activities : []).map((key) => ACTIVITY_LABELS[key] || key).join(', '), email: account.email || '', phone: account.phone || '' });
    setNotice('');
  };

  const handleLogin = async () => {
    try {
      const login = await apiRequest('/api/admin/login', { method: 'POST', body: { username, password } });
      const [userResult, settingsResult] = await Promise.all([
        apiRequest('/api/admin/users', { token: login.token }),
        apiRequest('/api/admin/site-settings', { token: login.token }),
      ]);
      setAdminToken(login.token);
      setAccounts(userResult.users);
      setBrandingDraft(settingsResult.settings);
      onBrandingChange(settingsResult.settings);
      setPassword('');
      setIsAuthenticated(true);
      setError('');
    } catch (loginError) {
      setError(loginError.message);
    }
  };

  const saveProfile = async () => {
    if (!selectedAccount || !editProfile) return;
    const email = String(editProfile.email || '').trim().toLowerCase();
    const phone = String(editProfile.phone || '').replace(/[^\d+]/g, '');
    if (!email && !phone) {
      setNotice('E-posta veya telefon numarasından en az biri kalmalı.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNotice('Geçerli bir e-posta adresi girin.');
      return;
    }
    if (phone && phone.replace(/\D/g, '').length < 10) {
      setNotice('Telefon numarası en az 10 rakam içermeli.');
      return;
    }
    if (!Number.isInteger(Number(editProfile.age)) || Number(editProfile.age) < 13 || Number(editProfile.age) > 120) {
      setNotice('Yaş 13 ile 120 arasında bir tam sayı olmalı.');
      return;
    }
    const conflict = accounts.some((account) => account.id !== selectedId && ((email && account.email === email) || (phone && account.phone === phone)));
    if (conflict) {
      setNotice('Bu e-posta veya telefon başka bir kullanıcıda kayıtlı.');
      return;
    }
    try {
      const result = await apiRequest(`/api/admin/users/${selectedId}`, {
        method: 'PATCH', token: adminToken,
        body: { ...editProfile, email, phone, age: Number(editProfile.age) || '' },
      });
      setAccounts((current) => current.map((account) => account.id === selectedId ? result.user : account));
      setEditProfile({ ...result.user.profile, activities: (Array.isArray(result.user.profile?.activities) ? result.user.profile.activities : []).map((key) => ACTIVITY_LABELS[key] || key).join(', '), email: result.user.email, phone: result.user.phone });
      setNotice('Kullanıcı bilgileri proje klasörüne kaydedildi.');
    } catch (saveError) {
      setNotice(saveError.message);
    }
  };

  const updateApplicationStage = async (accountId, applicationId, status) => {
    try {
      const result = await apiRequest(`/api/admin/users/${accountId}/applications/${applicationId}`, {
        method: 'PATCH', token: adminToken, body: { status },
      });
      setAccounts((current) => current.map((account) => account.id === accountId ? result.user : account));
      setNotice('Başvuru aşaması kaydedildi.');
    } catch (stageError) {
      setNotice(stageError.message);
    }
  };

  const saveSiteSettings = async () => {
    const siteName = String(brandingDraft.siteName || '').trim();
    const primaryColor = String(brandingDraft.primaryColor || '').trim();
    if (!siteName) {
      setSettingsNotice('Site adı boş bırakılamaz.');
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
      setSettingsNotice('Ana renk için #RRGGBB biçiminde bir renk kodu girin.');
      return;
    }
    const supportEmail = String(brandingDraft.supportEmail || '').trim();
    const supportPhone = String(brandingDraft.supportPhone || '').trim();
    if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
      setSettingsNotice('Geçerli bir destek e-posta adresi girin.');
      return;
    }
    if (supportPhone && supportPhone.replace(/\D/g, '').length < 10) {
      setSettingsNotice('Destek telefonu en az 10 rakam içermeli.');
      return;
    }
    const updatedSettings = {
      ...brandingDraft,
      siteName,
      tagline: String(brandingDraft.tagline || '').trim(),
      announcement: String(brandingDraft.announcement || '').trim(),
      supportEmail,
      supportPhone,
      logoText: String(brandingDraft.logoText || 'T').trim().slice(0, 4),
      primaryColor,
    };
    try {
      const result = await apiRequest('/api/admin/site-settings', { method: 'PUT', token: adminToken, body: updatedSettings });
      setBrandingDraft(result.settings);
      onBrandingChange(result.settings);
      setSettingsNotice('Site ayarları proje klasörüne kaydedildi.');
    } catch (saveError) {
      setSettingsNotice(saveError.message);
    }
  };

  const pickLogo = () => {
    if (typeof document === 'undefined') {
      setSettingsNotice('Logo dosyası yüklemek için web tarayıcısını kullanın.');
      return;
    }
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/png,image/jpeg,image/webp';
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (!file) return;
      if (file.size > 1400000) {
        setSettingsNotice('Logo dosyası 1,4 MB boyutundan küçük olmalı.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setBrandingDraft((current) => ({ ...current, logoData: String(reader.result || '') }));
        setSettingsNotice('Logo seçildi. Siteye uygulamak için ayarları kaydedin.');
      };
      reader.onerror = () => setSettingsNotice('Logo dosyası okunamadı.');
      reader.readAsDataURL(file);
    };
    picker.click();
  };

  const dashboard = useMemo(() => ({
    users: accounts.length,
    reviews: reviewCount,
    approved: approvedCount,
    applications: activeApplications.length,
  }), [accounts.length, reviewCount, approvedCount, activeApplications.length]);

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.loginPage} keyboardShouldPersistTaps="handled">
          <View style={styles.loginCard}>
            <View style={[styles.brand, branding.logoData && { backgroundColor: branding.primaryColor }]}>
              {branding.logoData ? <Image source={{ uri: branding.logoData }} style={styles.brandImage} /> : <Text style={[styles.brandMark, { color: branding.primaryColor }]}>{branding.logoText || 'T'}</Text>}
            </View>
            <Text style={styles.title}>Yönetici girişi</Text>
            <Text style={styles.subtitle}>{branding.siteName} yönetim paneli</Text>
            <Text style={styles.label}>Kullanıcı adı</Text>
            <TextInput style={styles.input} value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="Yönetici kullanıcı adı" placeholderTextColor="#4B5563" />
            <Text style={styles.label}>Şifre</Text>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="Yönetici şifresi" placeholderTextColor="#4B5563" onSubmitEditing={handleLogin} />
            {!!error && <Text style={styles.error}>{error}</Text>}
            <TouchableOpacity style={styles.primaryButton} onPress={handleLogin}><Text style={styles.primaryButtonText}>Panele giriş yap</Text></TouchableOpacity>
            <Text style={styles.localNote}>Yerel veri sunucusu proje klasöründeki data/store.json dosyasını kullanır. Bu demo gerçek bir çevrimiçi hizmet değildir.</Text>
            <TouchableOpacity style={styles.backButton} onPress={onExit}><Text style={styles.backText}>Giriş ekranına dön</Text></TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <View style={styles.topBarCopy}>
            <Text style={styles.title}>Yönetim paneli</Text>
            <Text style={styles.subtitle}>Kullanıcılar ve destek başvuruları</Text>
          </View>
          <TouchableOpacity style={styles.exitButton} onPress={onExit}><Text style={styles.exitText}>Çıkış</Text></TouchableOpacity>
        </View>

        <View style={styles.statsGrid}>
          <Stat label="Kullanıcı" value={dashboard.users} />
          <Stat label="Toplam başvuru" value={dashboard.applications} />
          <Stat label="İncelemede" value={dashboard.reviews} />
          <Stat label="Onaylandı" value={dashboard.approved} />
        </View>

        <View style={styles.panelCard}>
          <Text style={styles.sectionTitle}>Site görünümü ve önemli bilgiler</Text>
          <Text style={styles.help}>Bu ayarlar giriş ekranı ve ana sayfada görünür; kaydedilince proje klasöründeki yerel veri dosyasına yazılır.</Text>
          <View style={styles.logoEditor}>
            <View style={[styles.logoPreview, brandingDraft.logoData && { backgroundColor: brandingDraft.primaryColor }]}>
              {brandingDraft.logoData ? <Image source={{ uri: brandingDraft.logoData }} style={styles.previewImage} /> : <Text style={[styles.previewText, { color: brandingDraft.primaryColor }]}>{brandingDraft.logoText || 'T'}</Text>}
            </View>
            <View style={styles.logoActions}>
              <TouchableOpacity style={styles.secondaryButton} onPress={pickLogo}><Text style={styles.secondaryButtonText}>Logo dosyası seç</Text></TouchableOpacity>
              {!!brandingDraft.logoData && <TouchableOpacity onPress={() => setBrandingDraft((current) => ({ ...current, logoData: '' }))}><Text style={styles.removeLogo}>Yüklenen logoyu kaldır</Text></TouchableOpacity>}
            </View>
          </View>
          <SettingField label="Logo yerine gösterilecek kısa yazı" value={brandingDraft.logoText} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, logoText: value }))} placeholder="Örn. T" />
          <SettingField label="Site adı" value={brandingDraft.siteName} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, siteName: value }))} placeholder="e-Tarım Destek" />
          <SettingField label="Kısa açıklama" value={brandingDraft.tagline} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, tagline: value }))} placeholder="Tarım desteklerinizi tek yerden takip edin." />
          <SettingField label="Ana sayfa duyurusu" value={brandingDraft.announcement} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, announcement: value }))} placeholder="Kullanıcılara gösterilecek duyuru" multiline />
          <View style={styles.settingsGrid}>
            <SettingField label="Destek e-posta adresi" value={brandingDraft.supportEmail} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, supportEmail: value }))} placeholder="destek@site.com" />
            <SettingField label="Destek telefonu" value={brandingDraft.supportPhone} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, supportPhone: value }))} placeholder="0xxx xxx xx xx" />
          </View>
          <SettingField label="Ana tema rengi (#RRGGBB)" value={brandingDraft.primaryColor} onChangeText={(value) => setBrandingDraft((current) => ({ ...current, primaryColor: value }))} placeholder="#1B5E20" autoCapitalize="characters" />
          <View style={styles.colorPreviewRow}><View style={[styles.colorSwatch, { backgroundColor: /^#[0-9a-fA-F]{6}$/.test(brandingDraft.primaryColor) ? brandingDraft.primaryColor : '#1B5E20' }]} /><Text style={styles.userMeta}>Renk önizlemesi</Text></View>
          {!!settingsNotice && <Text style={styles.notice}>{settingsNotice}</Text>}
          <TouchableOpacity style={[styles.primaryButton, { backgroundColor: branding.primaryColor }]} onPress={saveSiteSettings}><Text style={styles.primaryButtonText}>Site ayarlarını kaydet</Text></TouchableOpacity>
        </View>

        <View style={styles.panelCard}>
          <Text style={styles.sectionTitle}>Kullanıcılar</Text>
          {accounts.length === 0 ? (
            <Text style={styles.empty}>Henüz kayıtlı kullanıcı yok. Kayıt ekranından örnek bir hesap oluşturunca burada görünecek.</Text>
          ) : accounts.map((account) => (
            <TouchableOpacity key={account.id} style={[styles.userRow, account.id === selectedId && styles.userRowSelected]} onPress={() => beginEdit(account)}>
              <View style={styles.userCopy}>
                <Text style={styles.userName}>{account.profile?.fullName || 'İsimsiz kullanıcı'}</Text>
                <Text style={styles.userMeta}>{account.email || account.phone || 'İletişim bilgisi yok'} · {account.profile?.cityDistrict || 'Konum belirtilmemiş'}</Text>
              </View>
              <Text style={styles.selectText}>{account.id === selectedId ? 'Seçildi' : 'Düzenle'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {selectedAccount && editProfile && (
          <View style={styles.panelCard}>
            <Text style={styles.sectionTitle}>Kullanıcı bilgilerini düzenle</Text>
            <View style={styles.fieldsGrid}>
              {PROFILE_FIELDS.map(([key, label]) => (
                <View key={key} style={styles.fieldCell}>
                  <Text style={styles.label}>{label}</Text>
                  <TextInput
                    style={styles.input}
                    value={editProfile[key] === undefined || editProfile[key] === null ? '' : String(editProfile[key])}
                    onChangeText={(value) => setEditProfile((current) => ({ ...current, [key]: value }))}
                    keyboardType={key === 'age' ? 'number-pad' : key === 'phone' ? 'phone-pad' : 'default'}
                    autoCapitalize={key === 'email' ? 'none' : 'sentences'}
                  />
                </View>
              ))}
            </View>
            {!!notice && <Text style={styles.notice}>{notice}</Text>}
            <TouchableOpacity style={styles.primaryButton} onPress={saveProfile}><Text style={styles.primaryButtonText}>Bilgileri kaydet</Text></TouchableOpacity>
          </View>
        )}

        {selectedAccount && (
          <View style={styles.panelCard}>
            <Text style={styles.sectionTitle}>Destek başvurusu aşamaları</Text>
            {(selectedAccount.applications || []).length === 0 ? <Text style={styles.empty}>Bu kullanıcı için başvuru kaydı bulunmuyor.</Text> : (selectedAccount.applications || []).map((application) => (
              <View key={application.id} style={styles.applicationRow}>
                <View style={styles.applicationCopy}>
                  <Text style={styles.userName}>{application.title}</Text>
                  <Text style={styles.userMeta}>{Number(application.amount || 0).toLocaleString('tr-TR')} TL · Mevcut aşama: {application.status}</Text>
                </View>
                <View style={styles.stageChoices}>
                  {APPLICATION_STAGES.map((stage) => (
                    <TouchableOpacity key={stage} style={[styles.stageChip, application.status === stage && styles.stageChipActive]} onPress={() => updateApplicationStage(selectedAccount.id, application.id, stage)}>
                      <Text style={[styles.stageText, application.status === stage && styles.stageTextActive]}>{stage}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.localNote}>Kullanıcılar, başvurular ve site ayarları bu bilgisayardaki proje/data/store.json dosyasında saklanır. Gerçek internet yayını için sunucuyu ayrıca güvenli biçimde barındırmak gerekir.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }) {
  return <View style={styles.statCard}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function SettingField({ label, value, onChangeText, placeholder, multiline = false, autoCapitalize }) {
  return (
    <View style={styles.settingField}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.multilineInput]}
        value={value || ''}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#4B5563"
        multiline={multiline}
        autoCapitalize={autoCapitalize || 'sentences'}
        textAlignVertical={multiline ? 'top' : 'center'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAF8' },
  page: { width: '100%', maxWidth: 980, alignSelf: 'center', padding: 16, paddingBottom: 32, gap: 14 },
  loginPage: { flexGrow: 1, width: '100%', justifyContent: 'center', alignItems: 'center', padding: 20 },
  loginCard: { width: '100%', maxWidth: 430, backgroundColor: '#fff', borderRadius: 18, padding: 24, borderWidth: 1, borderColor: '#E2E8F0' },
  brand: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', borderRadius: 12, backgroundColor: '#EDF4EE', marginBottom: 12 },
  brandMark: { color: '#1B5E20', fontWeight: '800', fontSize: 23 },
  brandImage: { width: '100%', height: '100%', resizeMode: 'contain' },
  title: { color: '#1B5E20', fontSize: 23, lineHeight: 30, fontWeight: '800' },
  subtitle: { color: '#4B5563', fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 14 },
  label: { color: '#4B5563', fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: { minHeight: 44, borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, color: '#111827', backgroundColor: '#fff', fontSize: 14 },
  primaryButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#1B5E20', marginTop: 16, paddingHorizontal: 12 },
  primaryButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  backButton: { alignItems: 'center', marginTop: 15, padding: 8 },
  backText: { color: '#1B5E20', fontWeight: '700', fontSize: 13 },
  localNote: { color: '#4B5563', fontSize: 11, lineHeight: 16, marginTop: 16 },
  error: { color: '#a23434', fontSize: 13, marginTop: 8 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  topBarCopy: { flex: 1, minWidth: 0 },
  exitButton: { borderRadius: 9, backgroundColor: '#EDF4EE', paddingHorizontal: 14, paddingVertical: 10 },
  exitText: { color: '#1B5E20', fontSize: 13, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statCard: { flexGrow: 1, flexBasis: '47%', minWidth: 120, backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  statValue: { color: '#2E7D32', fontSize: 22, fontWeight: '800' },
  statLabel: { color: '#4B5563', fontSize: 12, marginTop: 3 },
  panelCard: { width: '100%', backgroundColor: '#fff', borderRadius: 14, padding: 15, borderWidth: 1, borderColor: '#E2E8F0' },
  sectionTitle: { color: '#1B5E20', fontSize: 17, fontWeight: '750', marginBottom: 10 },
  empty: { color: '#4B5563', fontSize: 13, lineHeight: 19 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  userRowSelected: { backgroundColor: '#F3F7F3', borderRadius: 8 },
  userCopy: { flex: 1, minWidth: 0 },
  userName: { color: '#111827', fontSize: 14, fontWeight: '700' },
  userMeta: { color: '#4B5563', fontSize: 12, lineHeight: 17, marginTop: 3, flexShrink: 1 },
  selectText: { color: '#1B5E20', fontSize: 12, fontWeight: '700' },
  fieldsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fieldCell: { flexGrow: 1, flexBasis: '47%', minWidth: 130 },
  notice: { color: '#1B5E20', fontSize: 13, marginTop: 10 },
  help: { color: '#4B5563', fontSize: 12, lineHeight: 18, marginBottom: 8 },
  logoEditor: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  logoPreview: { width: 62, height: 62, borderRadius: 12, backgroundColor: '#F8FAF8', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  previewImage: { width: '100%', height: '100%', resizeMode: 'contain' },
  previewText: { fontSize: 27, fontWeight: '800' },
  logoActions: { flex: 1, gap: 8, alignItems: 'flex-start' },
  secondaryButton: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, paddingVertical: 9, paddingHorizontal: 11 },
  secondaryButtonText: { color: '#1B5E20', fontSize: 12, fontWeight: '700' },
  removeLogo: { color: '#9b3b35', fontSize: 12 },
  settingsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  settingField: { flexGrow: 1, flexBasis: '47%', minWidth: 150 },
  multilineInput: { minHeight: 86, paddingTop: 10 },
  colorPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 10 },
  colorSwatch: { width: 28, height: 28, borderRadius: 7, borderWidth: 1, borderColor: '#E2E8F0' },
  applicationRow: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 8 },
  applicationCopy: { flex: 1, minWidth: 0 },
  stageChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stageChip: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
  stageChipActive: { backgroundColor: '#1B5E20', borderColor: '#1B5E20' },
  stageText: { color: '#4B5563', fontSize: 11, fontWeight: '600' },
  stageTextActive: { color: '#fff' },
});

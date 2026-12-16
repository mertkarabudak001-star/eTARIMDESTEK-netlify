import React, { useState } from 'react';
import {
  ScrollView,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { TURKEY_PROVINCES } from './turkiyeProvinces';

export default function AuthScreen({
  authMode, setAuthMode, authError, setAuthError, showPassword, setShowPassword,
  loginForm, setLoginForm, registerForm, updateRegisterField, selectedProvince,
  provinceSearch, setProvinceSearch, districtSearch, setDistrictSearch,
  openLocationList, setOpenLocationList, districts, districtLoading,
  districtError, districtRetry,
  handleRegister, handleSignIn, onAdminPress,
  branding,
}) {
  const [activeActivity, setActiveActivity] = useState('');
  const field = (label, value, onChangeText, options = {}) => (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor="#4B5563"
        {...options}
      />
    </>
  );

  const password = (value, onChangeText, placeholder) => (
    <>
      <Text style={styles.label}>Şifre *</Text>
      <View style={styles.passwordRow}>
        <TextInput
          style={styles.passwordInput}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#4B5563"
          secureTextEntry={!showPassword}
          textContentType={authMode === 'login' ? 'password' : 'newPassword'}
        />
        <TouchableOpacity style={styles.passwordToggle} onPress={() => setShowPassword((current) => !current)}>
          <Text style={styles.passwordToggleText}>{showPassword ? 'Gizle' : 'Göster'}</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  const filteredProvinces = TURKEY_PROVINCES.filter((item) =>
    item.name.toLocaleLowerCase('tr-TR').includes(provinceSearch.toLocaleLowerCase('tr-TR')),
  );
  const filteredDistricts = districts.filter((item) =>
    item.name.toLocaleLowerCase('tr-TR').includes(districtSearch.toLocaleLowerCase('tr-TR')),
  );

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <View style={[styles.brandMark, { backgroundColor: branding.logoData ? branding.primaryColor : `${branding.primaryColor}18` }]}>
          {branding.logoData ? <Image source={{ uri: branding.logoData }} style={styles.brandImage} accessibilityLabel={`${branding.siteName} logosu`} /> : <Image source={require("./assets/brand-logo.png")} style={styles.brandImage} accessibilityLabel={`${branding.siteName} logosu`} />}
        </View>
        <Text style={styles.title}>{branding.siteName}</Text>
        <Text style={styles.subtitle}>{branding.tagline}</Text>
        {!!(branding.supportEmail || branding.supportPhone) && <Text style={styles.supportLine}>Destek: {[branding.supportEmail, branding.supportPhone].filter(Boolean).join(' · ')}</Text>}

        <View style={styles.modeRow}>
          {[
            ['login', 'Giriş yap'],
            ['register', 'Kayıt ol'],
          ].map(([mode, label]) => (
            <TouchableOpacity
              key={mode}
              style={[styles.modeButton, authMode === mode && styles.modeButtonActive]}
              onPress={() => { setAuthMode(mode); setAuthError(''); }}
            >
              <Text style={[styles.modeText, authMode === mode && styles.modeTextActive, authMode === mode && { color: branding.primaryColor }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {authMode === 'login' ? (
          <View style={styles.form}>
            <Text style={styles.formTitle}>Hesabınıza giriş yapın</Text>
            <Text style={styles.hint}>Kayıt olurken kullandığınız e-posta veya telefon numarasını girin.</Text>
            {field('E-posta veya telefon numarası *', loginForm.identifier, (value) => {
              setLoginForm((current) => ({ ...current, identifier: value })); setAuthError('');
            }, { placeholder: 'ornek@mail.com veya 05xx…', autoCapitalize: 'none', keyboardType: 'email-address', textContentType: 'username' })}
            {password(loginForm.password, (value) => {
              setLoginForm((current) => ({ ...current, password: value })); setAuthError('');
            }, 'Şifreniz')}
            {!!authError && <Text style={styles.error}>{authError}</Text>}
            <TouchableOpacity style={[styles.submit, { backgroundColor: branding.primaryColor }]} onPress={handleSignIn}>
              <Text style={styles.submitText}>Giriş yap</Text>
            </TouchableOpacity>
            <Text style={styles.footnote}>Hesabınız yok mu? <Text style={[styles.link, { color: branding.primaryColor }]} onPress={() => { setAuthMode('register'); setAuthError(''); }}>Kayıt oluşturun</Text></Text>
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={styles.formTitle}>Yeni hesap oluşturun</Text>
            <Text style={styles.hint}>Yıldızlı alanların tümü zorunludur. E-posta adresinizi veya telefon numaranızı aynı alana yazın.</Text>
            <View style={styles.twoColumns}>
              <View style={styles.column}>{field('Ad *', registerForm.firstName, (value) => updateRegisterField('firstName', value), { placeholder: 'Adınız', autoCapitalize: 'words', textContentType: 'givenName' })}</View>
              <View style={styles.column}>{field('Soyad *', registerForm.lastName, (value) => updateRegisterField('lastName', value), { placeholder: 'Soyadınız', autoCapitalize: 'words', textContentType: 'familyName' })}</View>
            </View>
            {field('Yaş *', registerForm.age, (value) => updateRegisterField('age', value.replace(/\D/g, '').slice(0, 3)), { placeholder: 'Yaşınız', keyboardType: 'number-pad', maxLength: 3 })}
            <Text style={styles.label}>Cinsiyet (destek eşleştirmesi için) *</Text>
            <View style={styles.activityTabs}>
              {[
                ['female', 'Kadın'],
                ['male', 'Erkek'],
                ['unspecified', 'Belirtmek istemiyorum'],
              ].map(([value, label]) => {
                const selected = registerForm.gender === value;
                return (
                  <TouchableOpacity
                    key={value}
                    style={[styles.activityTab, selected && { backgroundColor: branding.primaryColor, borderColor: branding.primaryColor }]}
                    onPress={() => updateRegisterField('gender', value)}
                  ><Text style={[styles.activityTabText, selected && styles.activityTabTextSelected]}>{label}</Text></TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>İl *</Text>
            <TouchableOpacity style={styles.select} onPress={() => { setOpenLocationList(openLocationList === 'province' ? '' : 'province'); setProvinceSearch(''); }}>
              <Text style={registerForm.provinceId ? styles.selectValue : styles.placeholder}>{selectedProvince?.name || 'İl seçin'}</Text>
              <Text style={styles.chevron}>{openLocationList === 'province' ? '−' : '+'}</Text>
            </TouchableOpacity>
            {openLocationList === 'province' && (
              <View style={styles.options}>
                <TextInput style={styles.search} value={provinceSearch} onChangeText={setProvinceSearch} placeholder="İl ara" placeholderTextColor="#4B5563" />
                <ScrollView nestedScrollEnabled style={styles.optionList} keyboardShouldPersistTaps="handled">
                  {filteredProvinces.map((item) => (
                    <TouchableOpacity key={item.id} style={styles.option} onPress={() => {
                      updateRegisterField('provinceId', String(item.id));
                      updateRegisterField('district', '');
                      setOpenLocationList('');
                      setDistrictSearch('');
                    }}>
                      <Text style={styles.optionText}>{item.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            <Text style={styles.label}>İlçe *</Text>
            <TouchableOpacity
              disabled={!selectedProvince || districtLoading}
              style={[styles.select, (!selectedProvince || districtLoading) && styles.selectDisabled]}
              onPress={() => { setOpenLocationList(openLocationList === 'district' ? '' : 'district'); setDistrictSearch(''); }}
            >
              <Text style={registerForm.district ? styles.selectValue : styles.placeholder}>
                {districtLoading ? 'İlçeler yükleniyor…' : registerForm.district || (selectedProvince ? 'İlçe seçin' : 'Önce il seçin')}
              </Text>
              <Text style={styles.chevron}>{openLocationList === 'district' ? '−' : '+'}</Text>
            </TouchableOpacity>
            {!!districtError && <View><Text style={styles.error}>{districtError}</Text><Text style={styles.link} onPress={() => districtRetry()}>Yeniden dene</Text></View>}
            {openLocationList === 'district' && (
              <View style={styles.options}>
                <TextInput style={styles.search} value={districtSearch} onChangeText={setDistrictSearch} placeholder="İlçe ara" placeholderTextColor="#4B5563" />
                <ScrollView nestedScrollEnabled style={styles.optionList} keyboardShouldPersistTaps="handled">
                  {filteredDistricts.map((item) => (
                    <TouchableOpacity key={item.id} style={styles.option} onPress={() => { updateRegisterField('district', item.name); setOpenLocationList(''); }}>
                      <Text style={styles.optionText}>{item.name}</Text>
                    </TouchableOpacity>
                  ))}
                  {!districtLoading && districts.length === 0 && !districtError && <Text style={styles.empty}>İlçe bulunamadı.</Text>}
                </ScrollView>
              </View>
            )}

            <Text style={styles.label}>Çalışma alanlarınız *</Text>
            <Text style={styles.hint}>İlk seçtiğiniz alan ana çalışma alanınız olur ve zorunludur. Birden fazla iş yapıyorsanız diğer sekmeleri de doldurabilirsiniz.</Text>
            <View style={styles.activityTabs}>
              {[
                ['agriculture', 'Tarım'],
                ['livestock', 'Hayvancılık'],
                ['other', 'Diğer çiftçilik işleri'],
              ].map(([key, label]) => {
                const selected = (registerForm.activities || []).includes(key);
                const isPrimary = selected && registerForm.activities[0] === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.activityTab, selected && { backgroundColor: branding.primaryColor, borderColor: branding.primaryColor }]}
                    onPress={() => {
                      const next = selected ? registerForm.activities : [...(registerForm.activities || []), key];
                      updateRegisterField('activities', next);
                      setActiveActivity(key);
                    }}
                  >
                    <Text style={[styles.activityTabText, selected && styles.activityTabTextSelected]}>{isPrimary ? '★ Ana: ' : selected ? '✓ ' : '+ '}{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {activeActivity && (registerForm.activities || []).includes(activeActivity) ? (
              <View style={styles.activityPanel}>
                {activeActivity === 'agriculture' && <>
                  <Text style={styles.activityTitle}>Tarım bilgileri</Text>
                  {field('Ekilen ürünler *', registerForm.agricultureCrops, (value) => updateRegisterField('agricultureCrops', value), { placeholder: 'Örn. buğday, arpa, şeker pancarı' })}
                  {field('Tarla büyüklüğü *', registerForm.agricultureLandSize, (value) => updateRegisterField('agricultureLandSize', value), { placeholder: 'Örn. 45 dekar' })}
                </>}
                {activeActivity === 'livestock' && <>
                  <Text style={styles.activityTitle}>Hayvancılık bilgileri</Text>
                  <Text style={styles.hint}>En az bir hayvan grubu için tür ve adet bilgisi girin.</Text>
                  {field('Büyükbaş türü', registerForm.largeLivestockDetails, (value) => updateRegisterField('largeLivestockDetails', value), { placeholder: 'Örn. süt ineği, besi danası' })}
                  {field('Büyükbaş adedi', registerForm.largeLivestockCount, (value) => updateRegisterField('largeLivestockCount', value.replace(/\D/g, '').slice(0, 6)), { placeholder: 'Adet', keyboardType: 'number-pad' })}
                  {field('Küçükbaş türü', registerForm.smallLivestockDetails, (value) => updateRegisterField('smallLivestockDetails', value), { placeholder: 'Örn. koyun, keçi' })}
                  {field('Küçükbaş adedi', registerForm.smallLivestockCount, (value) => updateRegisterField('smallLivestockCount', value.replace(/\D/g, '').slice(0, 6)), { placeholder: 'Adet', keyboardType: 'number-pad' })}
                </>}
                {activeActivity === 'other' && <>
                  <Text style={styles.activityTitle}>Diğer çiftçilik işleri</Text>
                  {field('Yaptığınız iş *', registerForm.otherWork, (value) => updateRegisterField('otherWork', value), { placeholder: 'Örn. arıcılık, seracılık, mantar yetiştiriciliği' })}
                  {field('Ürün veya faaliyet detayları *', registerForm.otherProducts, (value) => updateRegisterField('otherProducts', value), { placeholder: 'Ürün, tür veya hizmet bilgisi' })}
                  {field('Alan veya üretim ölçeği *', registerForm.otherScale, (value) => updateRegisterField('otherScale', value), { placeholder: 'Örn. 2 sera, 30 kovan, 1 dekar' })}
                </>}
                <TouchableOpacity style={styles.removeActivity} onPress={() => {
                  const fieldsByActivity = {
                    agriculture: ['agricultureCrops', 'agricultureLandSize'],
                    livestock: ['largeLivestockDetails', 'largeLivestockCount', 'smallLivestockDetails', 'smallLivestockCount'],
                    other: ['otherWork', 'otherProducts', 'otherScale'],
                  };
                  updateRegisterField('activities', registerForm.activities.filter((item) => item !== activeActivity));
                  fieldsByActivity[activeActivity].forEach((key) => updateRegisterField(key, ''));
                  setActiveActivity(registerForm.activities.find((item) => item !== activeActivity) || '');
                }}>
                  <Text style={styles.removeActivityText}>Bu çalışma alanını kaldır</Text>
                </TouchableOpacity>
              </View>
            ) : <Text style={styles.activityHint}>Bilgilerini girmek için yukarıdan bir çalışma alanı seçin.</Text>}

            {field('E-posta veya telefon numarası *', registerForm.contact, (value) => updateRegisterField('contact', value), { placeholder: 'ornek@mail.com veya 05xx xxx xx xx', autoCapitalize: 'none', keyboardType: 'email-address', textContentType: 'username' })}
            {password(registerForm.password, (value) => updateRegisterField('password', value), 'En az 8 karakter')}
            {!!authError && <Text style={styles.error}>{authError}</Text>}
            <TouchableOpacity style={[styles.submit, { backgroundColor: branding.primaryColor }]} onPress={handleRegister}>
              <Text style={styles.submitText}>Hesap oluştur</Text>
            </TouchableOpacity>
            <Text style={styles.footnote}>Zaten hesabınız var mı? <Text style={[styles.link, { color: branding.primaryColor }]} onPress={() => { setAuthMode('login'); setAuthError(''); }}>Giriş yapın</Text></Text>
          </View>
        )}
        <Text style={styles.demoNote}>Hesaplarınız ve başvurularınız bu bilgisayarda, proje klasöründeki data/store.json dosyasında saklanır. Bu uygulama yerel bir demo ortamıdır.</Text>
        <TouchableOpacity style={styles.adminLinkButton} onPress={onAdminPress}><Text style={styles.adminLinkText}>Yönetici girişi</Text></TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#F8FAF8' },
  card: { width: '100%', maxWidth: 520, backgroundColor: '#ffffff', borderRadius: 18, padding: 24, borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#111827', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 7 }, elevation: 3 },
  brandMark: { width: 54, height: 54, borderRadius: 13, backgroundColor: '#EDF4EE', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 12, overflow: 'hidden' },
  brandLetter: { fontSize: 26, fontWeight: '800', color: '#1B5E20' },
  brandImage: { width: '100%', height: '100%', resizeMode: 'contain' },
  title: { fontSize: 26, fontWeight: '800', color: '#1B5E20', textAlign: 'center' },
  subtitle: { fontSize: 14, lineHeight: 21, color: '#4B5563', textAlign: 'center', marginTop: 6, marginBottom: 20 },
  supportLine: { color: '#4B5563', fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: -12, marginBottom: 14 },
  modeRow: { flexDirection: 'row', padding: 4, borderRadius: 11, backgroundColor: '#F3F7F3', marginBottom: 20 },
  modeButton: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  modeButtonActive: { backgroundColor: '#ffffff', shadowColor: '#111827', shadowOpacity: 0.08, shadowRadius: 4, elevation: 1 },
  modeText: { fontSize: 14, fontWeight: '600', color: '#4B5563' },
  modeTextActive: { color: '#2E7D32' },
  form: { width: '100%' },
  formTitle: { fontSize: 19, fontWeight: '700', color: '#1B5E20', marginBottom: 5 },
  hint: { color: '#4B5563', fontSize: 13, lineHeight: 19, marginBottom: 16 },
  label: { color: '#4B5563', fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  optional: { fontSize: 11, color: '#4B5563', fontWeight: '400' },
  input: { width: '100%', minHeight: 46, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#ffffff', color: '#111827', fontSize: 15 },
  twoColumns: { flexDirection: 'row', gap: 12 },
  activityTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  activityTab: { minHeight: 38, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAF8', borderRadius: 20 },
  activityTabText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  activityTabTextSelected: { color: '#fff' },
  activityPanel: { marginTop: 10, padding: 12, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, backgroundColor: '#F8FAF8' },
  activityTitle: { color: '#4B5563', fontSize: 15, fontWeight: '700' },
  activityHint: { marginTop: 8, color: '#4B5563', fontSize: 13 },
  removeActivity: { alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 2, marginTop: 8 },
  removeActivityText: { color: '#9b3d36', fontSize: 12, fontWeight: '600' },
  column: { flex: 1, minWidth: 0 },
  passwordRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, backgroundColor: '#ffffff' },
  passwordInput: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 12, color: '#111827', fontSize: 15 },
  passwordToggle: { paddingHorizontal: 12, paddingVertical: 10 },
  passwordToggleText: { color: '#1B5E20', fontSize: 13, fontWeight: '700' },
  select: { width: '100%', minHeight: 46, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#ffffff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectDisabled: { backgroundColor: '#F8FAF8' },
  selectValue: { color: '#111827', fontSize: 15 },
  placeholder: { color: '#4B5563', fontSize: 15 },
  chevron: { color: '#1B5E20', fontSize: 20, fontWeight: '500' },
  options: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, marginTop: 6, overflow: 'hidden', backgroundColor: '#ffffff' },
  search: { minHeight: 42, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', color: '#111827' },
  optionList: { maxHeight: 180 },
  option: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#F3F7F3' },
  optionText: { color: '#111827', fontSize: 14 },
  empty: { padding: 12, color: '#4B5563', fontSize: 13 },
  error: { color: '#a23434', fontSize: 13, lineHeight: 18, marginTop: 10 },
  submit: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B5E20', borderRadius: 10, marginTop: 18 },
  submitText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  footnote: { color: '#4B5563', fontSize: 13, textAlign: 'center', marginTop: 18 },
  link: { color: '#1B5E20', fontWeight: '700' },
  demoNote: { color: '#4B5563', fontSize: 11, lineHeight: 16, marginTop: 24, textAlign: 'center' },
  adminLinkButton: { alignSelf: 'center', padding: 10, marginTop: 6 },
  adminLinkText: { color: '#1B5E20', fontSize: 12, fontWeight: '700' },
});

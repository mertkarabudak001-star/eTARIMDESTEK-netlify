# Netlify yayını

Bu proje Netlify'da statik web arayüzü ve Netlify Function API olarak çalışır. API kullanıcı/veri işlemlerini Netlify Blobs üzerinde saklar. Gemini anahtarı tarayıcı koduna gönderilmez.

## Netlify kurulumu

1. Projeyi GitHub'da özel (private) bir depoya gönderin. `.env`, `node_modules` ve `data/store.json` depoya eklenmemelidir; `.gitignore` bunları dışarıda bırakır.
2. Netlify'da **Add new project > Import an existing project** ile depoyu bağlayın. `netlify.toml` web derlemesini ve Functions klasörünü ayarlar.
3. Site ayarlarının **Environment variables** bölümünde aşağıdaki değişkenleri oluşturun ve Functions kapsamına izin verin. Gizli değerleri sohbet veya kod dosyalarına yazmayın:
   - `ETARIM_GEMINI_API_KEY`: Gemini API anahtarı (secret)
   - `ETARIM_SESSION_SECRET`: uzun, tahmin edilmesi zor rastgele metin (secret)
   - `ETARIM_ADMIN_USER`: yönetici kullanıcı adı
   - `ETARIM_ADMIN_PASSWORD`: güçlü yönetici parolası (secret)
4. Değişkenleri kaydettikten sonra **Clear cache and deploy site** ile yeniden dağıtım yapın.
5. Netlify'dan verilen site adresinde kayıt/giriş ve `/admin` akışını kontrol edin.

Sadece `dist` klasörünü sürükleyip bırakmak yeterli değildir; bu yöntem Netlify Function API'sini yayımlamaz. Git bağlantısı veya Netlify CLI ile proje kaynağını dağıtın.

Netlify Blobs ilk API yazımıyla siteye bağlı kalıcı veri deposunu oluşturur. Yerel `data/store.json` Git'e eklenmediği için yerel demo hesapları çevrim içi veriye otomatik taşınmaz. Blobs aynı anahtara eşzamanlı çakışan yazılarda güncellemeyi reddedip 409 döndürür; böylece mevcut kullanıcı verisinin üzerine sessizce yazılmaz.

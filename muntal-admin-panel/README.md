# MUNTAL Admin Panel (GitHub Pages)

Bu klasör tamamen bağımsızdır; hiçbir kurulum, derleme veya ek paket gerektirmez.

## GitHub Pages'e Yükleme (3 Adım)

1. GitHub'da yeni bir repo oluştur (ör. `muntal-admin`).
2. **Bu klasörün içindeki tüm dosyaları** reponun ana dizinine yükle (`.nojekyll`, `index.html`, `styles.css`, `app.js`, `config.js`, `logo.png`, `favicon-32x32.png`, `robots.txt`).
3. Repo içinde **Settings → Pages → Build and deployment** kısmından:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` seç ve **Save** de.

1-2 dakika içinde panelin `https://KULLANICI_ADIN.github.io/REPO_ADIN/` adresinde açılır.

## Güvenlik Notu

- `config.js` içindeki **Project URL** ve **`sb_publishable_...`** anahtarı tarayıcıda kullanılmak üzere üretilmiş açık anahtarlardır; verileriniz Supabase üzerindeki **Row Level Security (RLS)** ve `admin_users` yetki kontrolüyle korunur.
- `service_role` veya `secret` anahtarını **asla** bu klasöre veya GitHub'a yüklemeyin.
- Yeni admin eklemek veya kaldırmak için yalnızca Supabase **SQL Editor** kullanın.
- Dışarıdan kayıt olunamaması için Supabase **Authentication → Sign In / Providers** bölümünde **Allow new users to sign up** ayarının kapalı olduğundan emin olun.

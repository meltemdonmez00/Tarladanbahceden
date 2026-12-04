# TarladanBahçeden – gerçek sürüm

Üretici ilan verir, alıcı telefonla ya da WhatsApp ile doğrudan ulaşır. Komisyon yok.
Sunucu kodu yok: site statik dosyalardan oluşur, veri ve giriş Supabase'de durur (ücretsiz plan yeter).

## Kurulum (yaklaşık 15 dakika)

### 1. Supabase projesi
1. https://supabase.com adresinde hesap açın, **New project** deyin (bölge: Frankfurt).
2. Sol menüden **SQL Editor** > **New query**. `schema.sql` dosyasının tamamını yapıştırıp **Run** deyin.
3. **Project Settings > API** sayfasındaki **Project URL** ve **anon public** anahtarını `config.js` içine yazın.

### 1b. Kendinizi yönetici yapın
Önce sitede kendi e-postanızla bir kez giriş yapın. Sonra Supabase **SQL Editor**'de şunu çalıştırın (e-postayı değiştirin):

```sql
insert into public.tb_admins (email) values ('sizin-epostaniz@gmail.com');
```
Çıkış yapıp tekrar girince menüde **Yönetim** görünür. İlanları kaldırabilir/silebilir, şikâyetleri görebilirsiniz. Başka yönetici eklemek için aynı komutu başka e-postayla çalıştırın.

### 2. E-posta kodunu açın
Supabase varsayılan e-postası "sihirli bağlantı" gönderir. Biz 6 haneli kod kullanıyoruz:
1. **Authentication > Emails > Templates > Magic Link** (ve **Confirm signup**) şablonunu açın.
2. İçeriğe `{{ .Token }}` yazın. Örnek: `<p>TarladanBahçeden giriş kodunuz: <b>{{ .Token }}</b></p>`
3. **Authentication > Providers > Email** bölümünde "Confirm email" açık kalabilir.

### 3. Gerçek kullanıma geçmeden önce e-posta servisi (önemli)
Supabase'in yerleşik e-postası çok düşük limitlidir (saatte birkaç e-posta). Ücretsiz bir SMTP bağlayın:
**Authentication > Emails > SMTP Settings**. Brevo, Resend ya da Mailgun uygundur. Alan adınız yoksa Brevo tek e-posta adresini doğrulatıp başlayabilir.

### 4. Yayınlama
Dosyalar tarayıcıda doğrudan (file://) açılmaz, bir web sunucusu gerekir.
- **Netlify Drop** (en kolay): https://app.netlify.com/drop adresine klasörü sürükleyin.
- Ya da Cloudflare Pages, Vercel, GitHub Pages.
- Yayın adresinizi Supabase'de **Authentication > URL Configuration > Site URL** alanına yazın.
- Yerelde denemek için klasörde: `python3 -m http.server 8000`

`tarladanbahceden.com.tr` alan adınızı Netlify/Cloudflare panelinden "Custom domain" ile bağlayabilirsiniz.

## Dosyalar
- `index.html`, `style.css`, `app.js`: site
- `config.js`: Supabase adresi ve anahtarı
- `schema.sql`: tablo, güvenlik kuralları, fotoğraf deposu

## Güvenlik notları
- `anon` anahtarı tarayıcıda görünür, bu normal. Koruma `schema.sql` içindeki RLS kurallarıdır: herkes ilanları okur, yalnızca sahibi ekler/siler.
- `service_role` anahtarını asla siteye koymayın.
- Kullanıcı başına en fazla 10 ilan sınırı vardır (veritabanında zorunlu).
- Telefon numarası ilanda herkese açık görünür. Bu sitenin amacı bu, ama ilan verirken kullanıcıya hatırlatılması iyi olur.

## Çok fotoğraf
İlan başına en fazla 6 fotoğraf eklenebilir. Daha önce kurduysanız veritabanına şu satırı bir kez çalıştırın:

```sql
alter table public.tb_listings add column if not exists images text[] not null default '{}';
```

## Harita konumu ve adres
Üretici ilan verirken "Şu an bulunduğum yer" ile konumunu işaretleyebilir ya da Google Haritalar'dan kopyaladığı koordinatı yapıştırabilir. İlan detayında harita ve "Yol tarifi al" düğmesi çıkar. Daha önce kurduysanız veritabanına bir kez şunu çalıştırın:

```sql
alter table public.tb_listings add column if not exists lat double precision check (lat between -90 and 90);
alter table public.tb_listings add column if not exists lng double precision check (lng between -180 and 180);
alter table public.tb_listings add column if not exists address text check (char_length(address) <= 120);
```

## Yayın modeli
E-postasını doğrulayan üye ilanı verince ilan hemen yayına girer. Sorunlu ilanları yönetici kaldırır; alıcılar "Bu ilanı bildir" ile şikâyet eder.

## Yayından önce
- `yasal.html` bir taslaktır: `[...]` yerlerini doldurun ve bir avukata kontrol ettirin.
- Supabase'de SMTP bağlayın (yukarıda 3. adım).

## Sonraki adımlar (isteğe bağlı)
- İlana süre (örn. 60 gün sonra otomatik gizleme)
- Birden fazla fotoğraf
- İlan düzenleme

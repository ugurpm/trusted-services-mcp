# Trusted Services MCP eklentisi: kurulum (Türkçe)

Site tekrar açılınca bu adımları sırayla yap. Ayrı bir sunucuya gerek yok, MCP sitenin içinde çalışıyor.

## 1. Eklentiyi yükle

1. `ts-mcp.zip` dosyasını al (Claude'un gönderdiği dosya, ya da repoda `npm run zip:wp`).
2. WordPress yönetim paneli → Eklentiler → Yeni Ekle → Eklenti Yükle → `ts-mcp.zip` → Şimdi Kur → Etkinleştir.

Başlangıçta başvuru gönderme "dry-run" modunda: başvuruları kontrol eder ama hiçbir şey göndermez. Yani kurmak güvenli.

## 2. Çalıştığını kontrol et

Tarayıcıda şu adresi aç: `https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp`

"Method not allowed" yazan bir JSON görmelisin. Bu normal, adres çalışıyor demek (Claude POST ile bağlanıyor).

Boş sayfa ya da 401/403 görürsen bir güvenlik/önbellek eklentisi REST API'yi engelliyor demektir. O eklentide `/wp-json/ts-mcp/v1/mcp` adresine izin ver.

## 3. Claude'a bağla ve dene

Claude → Ayarlar → Connectors → Add custom connector → adres: `https://trusted-services.co.uk/wp-json/ts-mcp/v1/mcp`

Deneme soruları:
- "Merton'da çatı ustası (roofer) yeri boş mu?"
- "Wallington'da tıkalı gider için usta lazım"
- "Trusted Services üyeliği ne kadar, neler dahil?"

## 4. Gerçek başvuruları aç (deneme bitince)

WordPress paneli → Ayarlar → Trusted Services MCP → "Live" seç → Kaydet. Aynı yerden "Dry run" ya da "Off" ile istediğin an geri alabilirsin.

(İstersen `wp-config.php` dosyasına `define( 'TS_MCP_APPLICATION_MODE', 'live' );` de yazabilirsin; yazarsan ayarlar sayfasındaki seçimi geçersiz kılar.)

Site Cloudflare arkasındaysa şunu da ekle (sınırlar her ziyaretçiye ayrı uygulansın diye):

```php
define( 'TS_MCP_CLIENT_IP_HEADER', 'HTTP_CF_CONNECTING_IP' );
```

Sonra Claude'dan bir deneme başvurusu gönder, normal başvuru e-postasının geldiğini kontrol et.

## Bilmen gerekenler

- Eklenti hiçbir şeyi onaylamaz, yer ayırmaz, ücret almaz. Başvurular /join-us/ formundan gelmiş gibi aynı e-postayla gelir, sen yine elle incelersin.
- Eski `ts-mcp-application-allowlist.php` dosyası ve `TS_MCP_SUBMIT_KEY` artık gerekmiyor (onlar ayrı Node sunucusu içindi). Kurduysan kaldırabilirsin.
- Eklenti, ts eklentisindeki "ikinci meslek boş görünüyor" hatasını da düzeltiyor: Redbridge'de Plumber ve Merton'da Painter & decorator artık join formunda da dolu görünecek. ts eklentisi düzeltilince `define( 'TS_MCP_FIX_SPOT_ENDPOINT', false );` ile kapatılabilir.
- Usta listesi otomatik: eklenti, yayındaki ustaları her istekte ts eklentisinin kayıtlarından ve "Area pages" ayarından okur. Usta eklemek ya da çıkarmak için yeni sürüm gerekmez.
- Sınırlar: bir kullanıcı dakikada 60 istek, saatte 5 başvuru; tüm site günde en fazla 50 başvuru.

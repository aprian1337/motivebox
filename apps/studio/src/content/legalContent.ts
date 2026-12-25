/**
 * The privacy policy and the terms, in both languages. They say what the code does, so whoever
 * changes what is stored or who receives it changes them too, in both languages, with the date.
 * Google and YouTube check the parts about their data.
 *
 * `[words](address)` is a link. The build also writes these texts into the pages for readers
 * without JavaScript, such as search engines and reviewers (`vite.config.ts`), so nothing here may
 * need a browser.
 */
export type LegalPage = "privacy" | "terms";
export type LegalLanguage = "en" | "id";

export interface LegalDocument {
  title: string;
  /** For the browser tab. */
  name: string;
  intro: string;
  updated: string;
  sections: Array<{
    id: string;
    title: string;
    /** A list of texts is shown as a list. */
    body: Array<string | string[]>;
  }>;
}

const CONTACT = "[support@aprian1337.dev](mailto:support@aprian1337.dev)";
const VOICE_LICENCE = "https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE";

export const LEGAL: Record<LegalPage, Record<LegalLanguage, LegalDocument>> = {
  privacy: {
    en: {
      title: "What we know about you, and why",
      name: "Privacy policy",
      intro:
        "This policy is for motivebox.aprian1337.dev and Motivebox Studio at motivebox-studio.aprian1337.dev. Motivebox turns a question into an animated explainer video. It is run by an independent developer.",
      updated: "Last changed on December 26, 2026",
      sections: [
        {
          id: "stored",
          title: "What we store",
          body: [
            "The public site has no accounts, no ads and no trackers. Studio stores what it needs to work:",
            [
              "Your account: name, email address, and a password that is stored only as a hash. If you use Google, there may be no password.",
              "Your work: projects, briefs, scripts, characters, recordings, pictures, videos, and notes left on review links with the name that was typed there.",
              "Your voice: takes you read in the recording booth stay in your browser, for 14 days or until you delete them or sign out. They come to us only when you press \"Use it\". From then on the recording is stored with your work. We do not copy your voice or train AI with it.",
              "Payments: what was bought, when, for how much and by which method. We never see card numbers.",
              "Payouts to affiliates: the bank account you enter. After the transfer only its last four digits stay.",
              "Keys of your own AI accounts, encrypted.",
              "Sign-in attempts with the email and IP address, to stop people from guessing passwords.",
              "Gifts and offers: which ones your workspace got and used. We choose who gets them by the day you were last here, your payments, credits, plan and number of exports, never by what is in your videos. An email about an offer has a link that stops such emails.",
            ],
          ],
        },
        {
          id: "google",
          title: "Data from Google",
          body: [
            "Signing in with Google gives us your Google account ID, email address and name. We use them to open your account and to recognise you next time, and for nothing else.",
            "You can also connect a YouTube channel. Motivebox uses YouTube API Services for this and asks for two permissions:",
            [
              "See your YouTube account (youtube.readonly). We read only the ID, name and picture of your channel, to show which one is connected.",
              "Upload videos (youtube.upload). We send a video, its details and its thumbnail when somebody in your workspace asks for that upload.",
            ],
            "We store the channel's ID, name and picture address, and the permission itself, which is encrypted. We ask YouTube for the name and picture again about once a week. If we get no answer for 29 days, we delete the channel and the permission. For each upload we keep its YouTube ID, title, channel ID, visibility and planned time.",
            "We do not sell data from Google, use it for ads, give it to AI providers or train AI with it. It stays on our server and in its backups. An operator looks at it only to help you when you ask, to keep Motivebox secure, or when the law requires it.",
            "Motivebox's use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. What Google does with your data is in the [Google Privacy Policy](https://policies.google.com/privacy).",
          ],
        },
        {
          id: "disconnect",
          title: "Taking Google's permission back",
          body: [
            "Disconnect the channel under Connections in Studio. That deletes the stored permission and channel details at once and tells Google to end the permission.",
            "You can also remove Motivebox in the [security settings of your Google account](https://security.google.com/settings/security/permissions). The channel details we stored are then deleted within 30 days, or sooner if you write to us.",
            "Videos that are already on YouTube stay there until you delete them on YouTube.",
          ],
        },
        {
          id: "shared",
          title: "Who else receives data",
          body: [
            "We pass on only what a service needs for its part:",
            [
              "OpenRouter and the AI models behind it, and ElevenLabs if you use it: the texts, pictures and recordings that a step works with. With your own keys this runs through your own account there.",
              "Wikimedia Commons, NASA, Pexels and Pixabay: the search words for footage.",
              "Resend: your email address and the messages we send you.",
              "Midtrans, for payments in rupiah: the order and its amount. Dodo Payments, for cards: also your email address. Dodo is the seller and has its own policy.",
              "Cloudflare: carries the traffic to our sites, so it sees your IP address, and stores files and backups.",
              "The company whose server we rent: runs the machine that holds the database.",
            ],
            "Some of them are in other countries. People you invite see the workspace, and whoever has a review link sees that episode. We also hand over data when the law requires it.",
          ],
        },
        {
          id: "browser",
          title: "Cookies and your browser",
          body: [
            "Studio sets one cookie that keeps you signed in for up to 30 days, and one that lasts ten minutes while you sign in with Google. Both are needed for signing in.",
            "Your browser also remembers your theme, language, currency, the name you used on a review link, and for 60 days the code of an affiliate link you followed. None of this follows you to other sites.",
          ],
        },
        {
          id: "how-long",
          title: "How long we keep it",
          body: [
            [
              "Your account and work: until you delete them or ask us to.",
              "A deleted project: its episodes, files and YouTube connection go at once.",
              "Texts that the content check refused: 90 days.",
              "Backups of the database: about a month, so deleted data is gone from them by then.",
              "Records of payments and of what operators did: as long as we need them for bookkeeping and security.",
            ],
            "A workspace on pay per use that has not paid for 90 days and stores more than 2 GB gets an email. At least two weeks later, older exports and unused files are removed.",
          ],
        },
        {
          id: "choices",
          title: "Your choices",
          body: [
            "You can ask what we have about you, get a copy, have it corrected, or have your account deleted. We delete it within 7 days, except for the records and backups named above.",
          ],
        },
        {
          id: "contact",
          title: "Questions and complaints",
          body: [
            `Write to ${CONTACT}. Use the address of your account, so we know that the request is yours.`,
            "When this policy changes, the date at the top changes too. If we want to use data from Google in a new way, we ask you first.",
          ],
        },
      ],
    },
    id: {
      title: "Data apa yang kami simpan, dan untuk apa",
      name: "Kebijakan privasi",
      intro:
        "Kebijakan ini berlaku untuk motivebox.aprian1337.dev dan Motivebox Studio di motivebox-studio.aprian1337.dev. Motivebox mengubah sebuah pertanyaan menjadi video penjelasan beranimasi. Motivebox dikelola oleh seorang developer independen.",
      updated: "Terakhir diubah 26 Desember 2026",
      sections: [
        {
          id: "stored",
          title: "Yang kami simpan",
          body: [
            "Situs publiknya tidak punya akun, iklan, atau pelacak. Studio menyimpan yang dibutuhkan supaya bisa bekerja:",
            [
              "Akunmu: nama, alamat email, dan kata sandi yang hanya disimpan dalam bentuk hash. Kalau kamu memakai Google, bisa jadi tidak ada kata sandi.",
              "Karyamu: proyek, brief, naskah, karakter, rekaman, gambar, video, dan catatan di tautan ulasan beserta nama yang diketik di sana.",
              "Suaramu: rekaman yang kamu baca di ruang rekam tinggal di browsermu, selama 14 hari atau sampai kamu menghapusnya atau keluar dari akun. Rekaman itu baru sampai ke kami saat kamu menekan \"Pakai\". Sejak itu rekamannya disimpan bersama karyamu. Kami tidak meniru suaramu dan tidak melatih AI dengannya.",
              "Pembayaran: apa yang dibeli, kapan, berapa, dan lewat metode apa. Kami tidak pernah melihat nomor kartu.",
              "Pencairan komisi afiliasi: rekening bank yang kamu isi. Setelah ditransfer, hanya empat digit terakhirnya yang tersisa.",
              "Kunci akun AI milikmu sendiri, dalam keadaan terenkripsi.",
              "Percobaan masuk beserta email dan alamat IP, untuk mencegah orang menebak kata sandi.",
              "Hadiah dan penawaran: mana yang diterima dan dipakai ruang kerjamu. Penerimanya kami pilih dari hari terakhir kamu datang, pembayaran, kredit, paket, dan jumlah ekspormu, tidak pernah dari isi videomu. Email penawaran selalu punya tautan untuk menghentikan email seperti itu.",
            ],
          ],
        },
        {
          id: "google",
          title: "Data dari Google",
          body: [
            "Kalau kamu masuk dengan Google, kami menerima ID akun Google, alamat email, dan namamu. Data itu kami pakai untuk membuka akunmu dan mengenalimu lagi nanti, tidak untuk hal lain.",
            "Kamu juga bisa menghubungkan channel YouTube. Untuk ini Motivebox memakai YouTube API Services dan meminta dua izin:",
            [
              "Melihat akun YouTube (youtube.readonly). Kami hanya membaca ID, nama, dan gambar channel, untuk menunjukkan channel mana yang terhubung.",
              "Mengunggah video (youtube.upload). Kami mengirim video, detailnya, dan thumbnail-nya saat seseorang di ruang kerjamu meminta unggahan itu.",
            ],
            "Kami menyimpan ID, nama, dan alamat gambar channel, serta izinnya sendiri dalam keadaan terenkripsi. Nama dan gambarnya kami tanyakan lagi ke YouTube sekitar seminggu sekali. Kalau 29 hari tidak ada jawaban, channel dan izinnya kami hapus. Untuk setiap unggahan kami menyimpan ID YouTube, judul, ID channel, visibilitas, dan jadwalnya.",
            "Kami tidak menjual data dari Google, tidak memakainya untuk iklan, tidak memberikannya ke penyedia AI, dan tidak melatih AI dengannya. Data itu tetap di server kami dan cadangannya. Operator hanya melihatnya untuk membantumu saat kamu minta, untuk menjaga keamanan Motivebox, atau saat hukum mewajibkannya.",
            "Penggunaan dan pengiriman informasi yang diterima Motivebox dari Google API ke aplikasi lain mematuhi [Kebijakan Data Pengguna Layanan API Google](https://developers.google.com/terms/api-services-user-data-policy), termasuk persyaratan Penggunaan Terbatas. Apa yang dilakukan Google dengan datamu ada di [Kebijakan Privasi Google](https://policies.google.com/privacy).",
          ],
        },
        {
          id: "disconnect",
          title: "Mencabut izin Google",
          body: [
            "Putuskan channel di halaman Koneksi di Studio. Izin dan detail channel yang tersimpan langsung terhapus, dan Google diberi tahu untuk mengakhiri izinnya.",
            "Kamu juga bisa menghapus Motivebox di [setelan keamanan akun Google](https://security.google.com/settings/security/permissions). Detail channel yang kami simpan lalu terhapus dalam 30 hari, atau lebih cepat kalau kamu menulis ke kami.",
            "Video yang sudah ada di YouTube tetap di sana sampai kamu menghapusnya di YouTube.",
          ],
        },
        {
          id: "shared",
          title: "Siapa lagi yang menerima data",
          body: [
            "Kami hanya meneruskan yang dibutuhkan setiap layanan untuk tugasnya:",
            [
              "OpenRouter dan model AI di belakangnya, serta ElevenLabs kalau kamu memakainya: teks, gambar, dan rekaman yang dikerjakan di suatu langkah. Dengan kuncimu sendiri, ini berjalan lewat akunmu di sana.",
              "Wikimedia Commons, NASA, Pexels, dan Pixabay: kata pencarian footage.",
              "Resend: alamat emailmu dan pesan yang kami kirim kepadamu.",
              "Midtrans, untuk pembayaran rupiah: pesanan dan jumlahnya. Dodo Payments, untuk kartu: juga alamat emailmu. Dodo adalah penjualnya dan punya kebijakan sendiri.",
              "Cloudflare: meneruskan lalu lintas ke situs kami, jadi melihat alamat IP-mu, dan menyimpan file serta cadangan.",
              "Perusahaan tempat kami menyewa server: menjalankan mesin yang menyimpan basis data.",
            ],
            "Sebagian berada di negara lain. Orang yang kamu undang bisa melihat ruang kerjamu, dan siapa pun yang punya tautan ulasan bisa melihat episode itu. Kami juga menyerahkan data saat hukum mewajibkannya.",
          ],
        },
        {
          id: "browser",
          title: "Cookie dan browsermu",
          body: [
            "Studio memasang satu cookie yang membuatmu tetap masuk sampai 30 hari, dan satu cookie selama sepuluh menit saat kamu masuk dengan Google. Keduanya dibutuhkan untuk masuk.",
            "Browsermu juga mengingat tema, bahasa, mata uang, nama yang kamu pakai di tautan ulasan, dan selama 60 hari kode tautan afiliasi yang kamu buka. Semua ini tidak mengikutimu ke situs lain.",
          ],
        },
        {
          id: "how-long",
          title: "Berapa lama disimpan",
          body: [
            [
              "Akun dan karyamu: sampai kamu menghapusnya atau meminta kami menghapusnya.",
              "Proyek yang dihapus: episode, file, dan koneksi YouTube-nya langsung ikut terhapus.",
              "Teks yang ditolak pemeriksaan konten: 90 hari.",
              "Cadangan basis data: sekitar sebulan, jadi setelah itu data yang dihapus juga hilang dari sana.",
              "Catatan pembayaran dan tindakan operator: selama masih dibutuhkan untuk pembukuan dan keamanan.",
            ],
            "Ruang kerja bayar per pakai yang tidak membayar selama 90 hari dan menyimpan lebih dari 2 GB akan mendapat email. Paling cepat dua minggu kemudian, ekspor lama dan file yang tidak dipakai dihapus.",
          ],
        },
        {
          id: "choices",
          title: "Pilihanmu",
          body: [
            "Kamu bisa menanyakan data apa yang kami punya tentangmu, meminta salinannya, memperbaikinya, atau meminta akunmu dihapus. Kami menghapusnya dalam 7 hari, kecuali catatan dan cadangan yang disebut di atas.",
          ],
        },
        {
          id: "contact",
          title: "Pertanyaan dan keluhan",
          body: [
            `Tulis ke ${CONTACT}. Pakai alamat email akunmu, supaya kami tahu permintaannya memang darimu.`,
            "Kalau kebijakan ini berubah, tanggal di atas ikut berubah. Kalau kami ingin memakai data dari Google dengan cara baru, kami minta izinmu dulu.",
          ],
        },
      ],
    },
  },
  terms: {
    en: {
      title: "The deal between us",
      name: "Terms of service",
      intro:
        "These terms are for motivebox.aprian1337.dev and Motivebox Studio at motivebox-studio.aprian1337.dev. By using them you accept these terms. How we treat your data is in the [privacy policy](/privacy).",
      updated: "Last changed on December 25, 2026",
      sections: [
        {
          id: "account",
          title: "Your account",
          body: [
            "New accounts are by invitation for now. Give a working email address, keep your password and API keys to yourself, and invite only people you trust, because they work in your workspace.",
            "You have to be old enough to accept these terms where you live. If you are not, a parent or guardian has to agree.",
          ],
        },
        {
          id: "yours",
          title: "Your videos",
          body: [
            "The scripts, characters and videos you make are yours. We use them only to run Motivebox for you.",
            "You are responsible for what you upload and publish. Use only material you have the rights to, and keep the credits that a clip's licence asks for.",
            "AI makes mistakes. Check facts, sources and rights before you publish, and say that a voice or scene was generated where a platform or the law asks for it.",
          ],
        },
        {
          id: "not-allowed",
          title: "What is not allowed",
          body: [
            [
              "Breaking the law, or exploiting or harming minors.",
              "Spreading false information or personal data to harm somebody.",
              "Defaming, harassing or discriminating against people.",
              "Pretending to be a real person, or using their voice or face, without their consent.",
              "Breaking into Motivebox, overloading it, or getting around its limits.",
            ],
            "Some texts are checked automatically before an AI provider gets them, and can be refused.",
          ],
        },
        {
          id: "voice",
          title: "The built-in voice",
          body: [
            `The free Motivebox voice is Supertonic 3 by Supertone Inc., under the [OpenRAIL-M licence](${VOICE_LICENCE}). Whoever uses the voice has to follow all use restrictions in Attachment A of that licence. Besides the rules above, you may not use it:`,
            [
              "to publish generated speech without making clear that it is generated,",
              "to give medical advice or interpret medical results,",
              "to make automatic decisions about people's rights, or in law enforcement, immigration or asylum.",
            ],
          ],
        },
        {
          id: "youtube",
          title: "YouTube and other services",
          body: [
            "Motivebox uses YouTube API Services to upload videos. If you connect a channel, you agree to be bound by the [YouTube Terms of Service](https://www.youtube.com/t/terms).",
            "If you connect your own OpenRouter or ElevenLabs account, their terms apply too, and they bill you directly.",
          ],
        },
        {
          id: "money",
          title: "Credits and payments",
          body: [
            "You see the price before a step starts. If a step fails, its credits come back by themselves. Credits last 12 months, and each purchase makes that 12 months again for the whole balance.",
            "Promo credits are a gift. They are used before your other credits, end on the day Studio shows, and cannot be exchanged for money. One offer counts for each purchase. When a purchase is refunded, the promo credits that came with it are taken back.",
            "Money goes back for a payment that was made twice or by mistake and was not used, within 7 working days after you tell us. Your rights under consumer law stay as they are.",
          ],
        },
        {
          id: "service",
          title: "What you can expect",
          body: [
            "Motivebox is in private beta. We work to keep it running, but it can be down, change or lose data, so download the videos that matter to you. As far as the law allows, it comes without a guarantee.",
            "You can stop at any time and ask us to delete your account. We can suspend a workspace that breaks these terms.",
          ],
        },
        {
          id: "contact",
          title: "Changes and questions",
          body: [
            "When these terms change, the date at the top changes too.",
            `Questions go to ${CONTACT}.`,
          ],
        },
      ],
    },
    id: {
      title: "Kesepakatan kita",
      name: "Syarat layanan",
      intro:
        "Syarat ini berlaku untuk motivebox.aprian1337.dev dan Motivebox Studio di motivebox-studio.aprian1337.dev. Dengan memakainya, kamu menerima syarat ini. Cara kami memperlakukan datamu ada di [kebijakan privasi](/privacy).",
      updated: "Terakhir diubah 25 Desember 2026",
      sections: [
        {
          id: "account",
          title: "Akunmu",
          body: [
            "Untuk sekarang, akun baru hanya lewat undangan. Pakai alamat email yang aktif, simpan sendiri kata sandi dan kunci API-mu, dan undang hanya orang yang kamu percaya, karena mereka bekerja di ruang kerjamu.",
            "Kamu harus cukup umur untuk menerima syarat ini di tempat tinggalmu. Kalau belum, orang tua atau walimu harus setuju.",
          ],
        },
        {
          id: "yours",
          title: "Videomu",
          body: [
            "Naskah, karakter, dan video yang kamu buat adalah milikmu. Kami hanya memakainya untuk menjalankan Motivebox buatmu.",
            "Kamu bertanggung jawab atas yang kamu unggah dan terbitkan. Pakai hanya materi yang kamu punya haknya, dan cantumkan kredit yang diminta lisensi sebuah klip.",
            "AI bisa salah. Periksa fakta, sumber, dan hak pakainya sebelum terbit, dan sebutkan bahwa suara atau adegannya buatan AI kalau platform atau hukum memintanya.",
          ],
        },
        {
          id: "not-allowed",
          title: "Yang tidak boleh",
          body: [
            [
              "Melanggar hukum, atau mengeksploitasi atau membahayakan anak.",
              "Menyebarkan informasi palsu atau data pribadi untuk merugikan orang.",
              "Mencemarkan nama baik, melecehkan, atau mendiskriminasi orang.",
              "Berpura-pura menjadi orang sungguhan, atau memakai suara atau wajahnya, tanpa persetujuannya.",
              "Membobol Motivebox, membebaninya berlebihan, atau mengakali batasnya.",
            ],
            "Sebagian teks diperiksa otomatis sebelum dikirim ke penyedia AI, dan bisa ditolak.",
          ],
        },
        {
          id: "voice",
          title: "Suara bawaan",
          body: [
            `Suara Motivebox yang gratis adalah Supertonic 3 dari Supertone Inc., dengan [lisensi OpenRAIL-M](${VOICE_LICENCE}). Siapa pun yang memakai suara ini wajib mengikuti semua batasan penggunaan di Attachment A lisensi itu. Selain aturan di atas, suara ini tidak boleh dipakai:`,
            [
              "untuk menerbitkan suara buatan tanpa menjelaskan bahwa itu buatan AI,",
              "untuk memberi nasihat medis atau menafsirkan hasil medis,",
              "untuk memutuskan hak seseorang secara otomatis, atau dalam penegakan hukum, imigrasi, atau suaka.",
            ],
          ],
        },
        {
          id: "youtube",
          title: "YouTube dan layanan lain",
          body: [
            "Motivebox memakai YouTube API Services untuk mengunggah video. Kalau kamu menghubungkan channel, kamu setuju terikat pada [Persyaratan Layanan YouTube](https://www.youtube.com/t/terms).",
            "Kalau kamu menghubungkan akun OpenRouter atau ElevenLabs milikmu, syarat mereka juga berlaku, dan mereka menagihmu langsung.",
          ],
        },
        {
          id: "money",
          title: "Kredit dan pembayaran",
          body: [
            "Kamu melihat harganya sebelum sebuah langkah dimulai. Kalau langkah itu gagal, kreditnya kembali sendiri. Kredit berlaku 12 bulan, dan setiap pembelian mengulang 12 bulan itu untuk seluruh saldo.",
            "Kredit promo adalah hadiah. Kredit ini dipakai sebelum kredit lainnya, berakhir pada tanggal yang terlihat di Studio, dan tidak bisa ditukar dengan uang. Satu penawaran berlaku untuk setiap pembelian. Kalau sebuah pembelian dikembalikan uangnya, kredit promo yang menyertainya ikut ditarik.",
            "Uang dikembalikan untuk pembayaran ganda atau keliru yang belum dipakai, dalam 7 hari kerja setelah kamu memberi tahu kami. Hakmu menurut hukum perlindungan konsumen tetap berlaku.",
          ],
        },
        {
          id: "service",
          title: "Yang bisa kamu harapkan",
          body: [
            "Motivebox masih beta tertutup. Kami berusaha menjaganya tetap jalan, tapi layanan bisa mati, berubah, atau kehilangan data, jadi unduh video yang penting buatmu. Sejauh diizinkan hukum, layanan ini diberikan tanpa jaminan.",
            "Kamu bisa berhenti kapan saja dan meminta akunmu dihapus. Kami bisa menangguhkan ruang kerja yang melanggar syarat ini.",
          ],
        },
        {
          id: "contact",
          title: "Perubahan dan pertanyaan",
          body: [
            "Kalau syarat ini berubah, tanggal di atas ikut berubah.",
            `Pertanyaan bisa dikirim ke ${CONTACT}.`,
          ],
        },
      ],
    },
  },
};

export interface HeroPresetTopic {
  id: string;
  label: string;
  prompt: string;
}

export interface ShowcaseScene {
  id: string;
  index: string;
  title: string;
  templateLabel: string;
  durationLabel: string;
  seekFrame: number;
}

export interface WorkflowStep {
  number: string;
  title: string;
  description: string;
}

export interface CreditPack {
  id: string;
  name: string;
  priceIdr: string;
  credits: string;
  estimate: string;
}

export interface PassTier {
  id: string;
  name: string;
  priceIdr: string;
  projects: string;
  storage: string;
  renderCap: string;
  byokNote: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const HOME_CONTENT = {
  nav: {
    brand: "Motivebox",
    links: [
      { label: "Studio", href: "#showcase" },
      { label: "Cara kerja", href: "#workflow" },
      { label: "Harga", href: "#pricing" },
      { label: "FAQ", href: "#faq" },
    ],
    cta: "Buka Studio",
  },
  hero: {
    headlineLine1: "Ubah satu ide cerita",
    headlineLine2: "jadi video animasi utuh",
    subheadline:
      "Motivebox Studio menyusun naskah, karakter konsisten, caption karaoke, dan animasi vertikal yang tetap bisa kamu edit adegan demi adegan sebelum ekspor.",
    inputPlaceholder: "Tulis topik videomu, misalnya: Kenapa otot pegal 2 hari setelah latihan",
    primaryCta: "Buka di Studio",
    proofLine:
      "Bisa dijalankan lokal di perangkatmu atau pakai kredit QRIS tanpa langganan bulanan.",
    presets: [
      {
        id: "sains-otot",
        label: "Kenapa otot pegal 2 hari setelah latihan",
        prompt: "Kenapa otot terasa pegal dua hari setelah latihan beban?",
      },
      {
        id: "bunga-majemuk",
        label: "Cara kerja bunga majemuk dalam 60 detik",
        prompt: "Jelaskan efek bunga majemuk untuk tabungan bulanan anak muda.",
      },
      {
        id: "kopi-fokus",
        label: "Kenapa kafein membuat mata tetap terjaga",
        prompt: "Bagaimana kafein memblokir adenosin di otak dalam 45 detik.",
      },
    ] as HeroPresetTopic[],
  },
  showcase: {
    projectLabel: "Sains Tubuh ID",
    scenes: [
      {
        id: "sc_01",
        index: "01",
        title: "Kenapa Otot Pegal 2 Hari Kemudian?",
        templateLabel: "Hook Title",
        durationLabel: "3.5d",
        seekFrame: 24,
      },
      {
        id: "sc_02",
        index: "02",
        title: "Mitos Asam Laktat vs Fakta Mikro",
        templateLabel: "Split Compare",
        durationLabel: "2.5d",
        seekFrame: 125,
      },
      {
        id: "sc_03",
        index: "03",
        title: "Adaptasi Serat Otot Baru",
        templateLabel: "Character Explain",
        durationLabel: "2.5d",
        seekFrame: 205,
      },
      {
        id: "sc_04",
        index: "04",
        title: "Puncak Pemulihan 48 Jam Pertama",
        templateLabel: "Stat Callout",
        durationLabel: "3.3d",
        seekFrame: 295,
      },
      {
        id: "sc_05",
        index: "05",
        title: "Simpan Episode Sains Tubuh",
        templateLabel: "Outro CTA",
        durationLabel: "3.4d",
        seekFrame: 395,
      },
    ] as ShowcaseScene[],
  },
  taglineReveal:
    "Bukan generator video sekali jadi yang mengunci hasilmu. Setiap adegan, teks, warna, dan suara tetap berada di tanganmu.",
  capabilities: {
    identity: {
      title: "Identitas channel tetap konsisten di setiap episode",
      description:
        "Simpan panduan karakter, palet warna, tipografi, dan gaya narasi per proyek. Setiap video baru mengikuti aturan visual yang sama tanpa perlu menata ulang dari nol.",
      bullets: [
        "Profil karakter, warna aksen, dan gaya caption tersimpan per channel.",
        "Perubahan identitas proyek selalu meminta persetujuanmu dan mencatat riwayat versi.",
        "Mendukung gaya gelap maupun terang sesuai karakter kontenmu.",
      ],
    },
    coeditor: {
      title: "Edit dengan tombol cepat atau perintah bahasa natural",
      description:
        "Ubah teks caption, posisi zona aman TikTok, atau gaya visual langsung di inspektor. Atau tekan Cmd+K untuk mengusulkan perubahan terstruktur dan melihat pratinjau langsung sebelum diterapkan.",
      bullets: [
        "Pratinjau perubahan langsung di kanvas sebelum disimpan ke timeline.",
        "Undo dan redo instan untuk setiap perubahan adegan.",
        "Estimasi biaya kredit selalu tampil jelas sebelum proses render berjalan.",
      ],
    },
  },
  workflow: {
    heading: "Dari ide singkat ke video siap unggah dalam tiga langkah",
    subheading:
      "Alur produksi dirancang agar kreator solo dan tim kecil bisa menerbitkan episode rutin tanpa membuka banyak aplikasi terpisah.",
    steps: [
      {
        number: "01",
        title: "Tulis topik atau tempel naskah",
        description:
          "Masukkan ide cerita atau naskah Bahasa Indonesia. Studio membagi narasi menjadi adegan terstruktur lengkap dengan tempo dan sorotan kata kunci.",
      },
      {
        number: "02",
        title: "Sesuaikan visual, caption, dan suara",
        description:
          "Pilih tata letak adegan, atur ukuran serta posisi caption dalam zona aman Reels dan TikTok, lalu dengarkan pratinjau secara langsung di browser.",
      },
      {
        number: "03",
        title: "Ekspor MP4 1080p siap publikasi",
        description:
          "Render deterministik 30 fps dengan normalisasi audio standar siaran 14 LUFS, siap langsung diunggah ke TikTok, Reels, atau YouTube Shorts.",
      },
    ] as WorkflowStep[],
  },
  pricing: {
    heading: "Harga transparan dalam Rupiah",
    subheading:
      "Mulai dengan paket kredit QRIS tanpa komitmen bulanan, atau aktifkan Studio Pass untuk membawa API key sendiri dan menyimpan banyak channel.",
    payg: {
      title: "Kredit QRIS",
      subtitle: "Bayar sesuai pemakaian tanpa langganan bulanan.",
      cta: "Coba estimator di Studio",
      rules: [
        "Termasuk 1 proyek aktif dengan akses penuh editor Studio",
        "Masa berlaku kredit 12 bulan sejak isi ulang terakhir",
        "Penyimpanan aset media selama 90 hari berjalan",
        "Estimasi biaya kredit tampil sebelum setiap proses render",
      ],
      packs: [
        {
          id: "pack-50",
          name: "Starter",
          priceIdr: "Rp50.000",
          credits: "500 kredit",
          estimate: "Cocok untuk mencoba 3 sampai 5 video pendek pertama.",
        },
        {
          id: "pack-99",
          name: "Creator",
          priceIdr: "Rp99.000",
          credits: "1.050 kredit",
          estimate: "Ideal untuk kreator rutin dengan 8 sampai 10 episode vertikal.",
        },
        {
          id: "pack-249",
          name: "Series",
          priceIdr: "Rp249.000",
          credits: "2.800 kredit",
          estimate: "Pas untuk produksi serial harian dan konten edukasi berseri.",
        },
        {
          id: "pack-499",
          name: "Batch",
          priceIdr: "Rp499.000",
          credits: "5.900 kredit",
          estimate: "Tarif per kredit paling hemat untuk tim konten kecil.",
        },
      ] as CreditPack[],
    },
    pass: {
      title: "Studio Pass + BYOK",
      subtitle: "Hubungkan API key OpenRouter, Anthropic, OpenAI, Gemini, atau ElevenLabs milikmu.",
      cta: "Buka Motivebox Studio",
      rules: [
        "Dukungan penuh Bring Your Own Key di semua paket berbayar",
        "Penyimpanan proyek permanen sesuai kuota paket",
        "Termasuk menit render cloud bulanan dan ruang kerja banyak channel",
        "Jika langganan berakhir, proyek tetap bisa dibuka dan diekspor selama 30 hari",
      ],
      tiers: [
        {
          id: "pass-creator",
          name: "Creator",
          priceIdr: "Rp99.000",
          projects: "3 proyek",
          storage: "25 GB permanen",
          renderCap: "45 menit render / bln",
          byokNote: "BYOK penuh",
        },
        {
          id: "pass-pro",
          name: "Creator Pro",
          priceIdr: "Rp199.000",
          projects: "10 proyek",
          storage: "100 GB permanen",
          renderCap: "150 menit render / bln",
          byokNote: "BYOK + antrean prioritas",
        },
        {
          id: "pass-studio",
          name: "Studio",
          priceIdr: "Rp399.000",
          projects: "Proyek tak terbatas",
          storage: "300 GB permanen",
          renderCap: "400 menit render / bln",
          byokNote: "Ruang tim + BYOK",
        },
      ] as PassTier[],
    },
  },
  faq: {
    heading: "Pertanyaan yang sering diajukan",
    items: [
      {
        id: "faq-1",
        question: "Apa bedanya Kredit QRIS dan Studio Pass?",
        answer:
          "Kredit QRIS cocok jika kamu ingin langsung memproduksi video tanpa repot menyiapkan API key dan tanpa tagihan bulanan. Studio Pass ditujukan bagi kreator rutin yang ingin menghubungkan API key sendiri, menyimpan banyak channel secara permanen, dan mendapatkan kuota render bulanan.",
      },
      {
        id: "faq-2",
        question: "Apakah hasil video masih bisa diedit setelah dibuat?",
        answer:
          "Ya. Setiap adegan, teks caption, palet warna, durasi, dan latar musik tetap bisa diubah langsung di Motivebox Studio tanpa harus mengulang generasi dari awal.",
      },
      {
        id: "faq-3",
        question: "Apakah Motivebox bisa dijalankan secara lokal di komputer sendiri?",
        answer:
          "Bisa. Arsitektur Motivebox dirancang agar berjalan penuh secara lokal menggunakan Docker Compose tanpa ketergantungan layanan cloud berbayar.",
      },
      {
        id: "faq-4",
        question: "Provider AI apa saja yang didukung untuk mode BYOK?",
        answer:
          "Mode BYOK mendukung OpenRouter, API resmi Anthropic, OpenAI, Google Gemini, ElevenLabs, serta endpoint lain yang kompatibel dengan standar API OpenAI.",
      },
      {
        id: "faq-5",
        question: "Apa yang terjadi pada proyek jika langganan Studio Pass saya berakhir?",
        answer:
          "Proyek dan asetmu tidak langsung dihapus. Kamu tetap bisa membuka, meninjau, dan mengekspor seluruh proyek selama masa tenggang 30 hari.",
      },
      {
        id: "faq-6",
        question: "Format dan kualitas ekspor apa yang dihasilkan?",
        answer:
          "Ekspor menghasilkan berkas MP4 H.264 1080x1920 atau 1920x1080 pada 30 fps dengan audio AAC yang dinormalisasi ke standar 14 LUFS agar suara jernih di TikTok, Reels, dan YouTube Shorts.",
      },
    ] as FaqItem[],
  },
  finalCta: {
    heading: "Mulai arahkan episode pertamamu hari ini",
    subheading:
      "Buka Motivebox Studio langsung di browser untuk mencoba editor timeline, pratinjau animasi, dan pengatur caption tanpa perlu instalasi.",
    cta: "Buka Motivebox Studio",
  },
  footer: {
    copyright: "Motivebox Studio. Platform produksi cerita animasi untuk kreator.",
    privacyBody:
      "Motivebox menyimpan proyek lokal di perangkatmu saat berjalan pada mode lokal. Pada mode cloud, kredensial BYOK dienkripsi saat disimpan dan hanya digunakan untuk menjalankan tugas yang kamu picu secara eksplisit.",
    termsBody:
      "Seluruh naskah, karakter, dan video yang kamu produksi di Motivebox Studio tetap menjadi milikmu sepenuhnya. Kredit QRIS berlaku selama 12 bulan berjalan sejak pengisian terakhir.",
  },
} as const;

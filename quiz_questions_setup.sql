
CREATE TABLE IF NOT EXISTS quiz_questions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  question VARCHAR(500) NOT NULL,
  option_1 VARCHAR(255) NOT NULL,
  option_2 VARCHAR(255) NOT NULL,
  option_3 VARCHAR(255) NOT NULL,
  option_4 VARCHAR(255) NOT NULL,
  correct TINYINT UNSIGNED NOT NULL,
  explanation VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT IGNORE INTO quiz_questions (id, question, option_1, option_2, option_3, option_4, correct, explanation) VALUES
(11, 'Apa fungsi variabel dalam pemrograman?', 'Menyimpan data yang nilainya dapat diubah', 'Menjalankan perintah tanpa batas', 'Menghapus data secara otomatis', 'Menampilkan gambar ke layar', 0, 'Variabel adalah tempat menyimpan data yang nilainya bisa berubah selama program berjalan.'),
(12, 'Manakah yang termasuk tipe data bilangan bulat?', 'Teks', 'Boolean', 'Integer', 'Float', 2, 'Integer digunakan untuk menyimpan bilangan bulat, misalnya 7 atau -20.'),
(13, 'Berapa hasil dari 7 % 3?', '1', '2', '3', '0', 0, 'Operator % menghasilkan sisa pembagian. 7 dibagi 3 bersisa 1.'),
(14, 'Struktur apa yang digunakan untuk mengambil keputusan berdasarkan kondisi?', 'Perulangan', 'Percabangan (if-else)', 'Variabel', 'Fungsi', 1, 'Percabangan memilih jalur yang dijalankan berdasarkan apakah suatu kondisi benar atau salah.'),
(15, 'Perulangan apa yang paling cocok jika jumlah pengulangan sudah diketahui sejak awal?', 'for', 'while', 'if', 'switch', 0, 'Perulangan for biasanya dipakai saat jumlah putarannya sudah pasti, misalnya 10 kali.'),
(16, 'Apa yang dimaksud dengan algoritma?', 'Bahasa pemrograman tertentu', 'Langkah-langkah logis untuk menyelesaikan masalah', 'Jenis komputer', 'Nama aplikasi', 1, 'Algoritma adalah urutan langkah yang jelas dan terstruktur untuk menyelesaikan suatu masalah.'),
(17, 'Kumpulan data sejenis yang disimpan dalam satu nama dan diakses lewat indeks disebut...', 'Array', 'Fungsi', 'Komentar', 'Operator', 0, 'Array menyimpan banyak nilai dalam satu nama. Setiap nilai diakses dengan nomor indeksnya.'),
(18, 'Apa kegunaan utama sebuah fungsi?', 'Membungkus kode yang bisa dipanggil berulang kali', 'Menyimpan data permanen ke hard disk', 'Mengganti tipe data', 'Memperbaiki error secara otomatis', 0, 'Fungsi memudahkan penggunaan ulang kode. Cukup dipanggil dengan namanya setiap dibutuhkan.'),
(19, 'Apa hasil dari ekspresi perbandingan 5 > 3?', 'False', 'True', '5', '3', 1, '5 memang lebih besar dari 3, jadi hasilnya True (benar).'),
(20, 'Kesalahan pada logika program yang membuat hasilnya tidak sesuai disebut...', 'Bug', 'Input', 'Output', 'Compiler', 0, 'Bug adalah kesalahan dalam program yang membuat perilakunya tidak sesuai harapan.');

ALTER TABLE quiz_questions AUTO_INCREMENT = 21;


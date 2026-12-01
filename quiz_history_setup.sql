-- 1. Buat tabel riwayat (setiap pengerjaan dicatat, tidak ikut terhapus saat reset papan peringkat)
CREATE TABLE IF NOT EXISTS quiz_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  player_name VARCHAR(100) NOT NULL,
  score INT UNSIGNED NOT NULL,
  total INT UNSIGNED NOT NULL,
  duration_seconds INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 2. Salin riwayat yang sudah ada ke tabel baru
INSERT INTO quiz_history (user_id, player_name, score, total, duration_seconds, created_at)
SELECT user_id, player_name, score, total, duration_seconds, created_at FROM quiz_results;

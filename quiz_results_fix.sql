-- 1. Hapus baris ganda, sisakan hasil terbaru per akun
DELETE q1 FROM quiz_results q1
INNER JOIN quiz_results q2 ON q1.user_id = q2.user_id AND q1.id < q2.id;

-- 2. Pastikan satu akun hanya punya satu baris
ALTER TABLE quiz_results ADD UNIQUE KEY uniq_user (user_id);

-- 分房基线快照：归宗时用于字段级三方合并，避免静默覆盖总谱上并行发生的修改。
ALTER TABLE publications ADD COLUMN branch_base_json LONGTEXT NULL;

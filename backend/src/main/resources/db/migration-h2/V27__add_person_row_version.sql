-- 人物行级乐观锁版本号：单人编辑只用本行版本做 CAS 判定，
-- 不再因为同族谱内其他人的编辑推进了 publication.revision 而互相冲突。
ALTER TABLE persons ADD COLUMN row_version BIGINT NOT NULL DEFAULT 0;

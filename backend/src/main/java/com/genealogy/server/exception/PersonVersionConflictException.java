package com.genealogy.server.exception;

import java.util.Map;

/**
 * 人物行级乐观锁冲突。
 *
 * 带上最新的人物快照与版本号，前端据此直接提示「该人物已被他人修改」，不必
 * 像整谱 revision 冲突那样丢弃整个族谱草稿。
 */
public class PersonVersionConflictException extends ConflictException {
    public static final String DEFAULT_MESSAGE = "该人物已被他人修改，请刷新后重试。";

    private final transient Map<String, Object> latestPerson;

    public PersonVersionConflictException(Map<String, Object> latestPerson) {
        super(DEFAULT_MESSAGE);
        this.latestPerson = latestPerson;
    }

    public Map<String, Object> latestPerson() {
        return latestPerson;
    }
}

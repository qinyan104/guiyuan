package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.Map;

/**
 * 保存后的新修订号。
 *
 * {@code personVersion} 只在人物行级保存时返回；{@code personVersions} 只在整份/增量保存时
 * 返回本次被写入人物的最新行级版本（键为 personId）。两者都保持 NON_NULL，才能让其它接口
 * （以及既有的 {@code {"newRevision":4}} 契约）字节级不变。
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RevisionResponse(Long newRevision, Long personVersion, Map<String, Long> personVersions) {
    public RevisionResponse(Long newRevision) {
        this(newRevision, null, null);
    }

    public RevisionResponse(Long newRevision, Long personVersion) {
        this(newRevision, personVersion, null);
    }

    /** 整份/增量保存：除新修订号外带回被写入人物的最新行级版本。 */
    public static RevisionResponse ofSave(Long newRevision, Map<String, Long> personVersions) {
        return new RevisionResponse(newRevision, null,
                personVersions == null || personVersions.isEmpty() ? null : Map.copyOf(personVersions));
    }
}

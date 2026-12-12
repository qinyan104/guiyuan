package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * 保存后的新修订号。
 *
 * {@code personVersion} 只在人物行级保存时返回；保持 NON_NULL 才能让其它接口
 * （以及既有的 {@code {"newRevision":4}} 契约）字节级不变。
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RevisionResponse(Long newRevision, Long personVersion) {
    public RevisionResponse(Long newRevision) {
        this(newRevision, null);
    }
}

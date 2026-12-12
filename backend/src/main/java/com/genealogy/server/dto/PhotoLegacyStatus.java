package com.genealogy.server.dto;

/** 照片外置存储进度：仍留在数据库 BLOB 中的照片数与已外置的照片数。 */
public record PhotoLegacyStatus(long legacyBlobCount, long externalStorageCount) {
}

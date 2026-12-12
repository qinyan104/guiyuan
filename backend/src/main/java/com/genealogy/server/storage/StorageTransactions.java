package com.genealogy.server.storage;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;

/** Coordinates immutable objects with the database transaction that owns their metadata. */
public final class StorageTransactions {
    private static final Logger log = LoggerFactory.getLogger(StorageTransactions.class);

    private StorageTransactions() {}

    public static void put(BinaryStorage storage, String key, byte[] content) throws IOException {
        storage.put(key, content);
        if (hasTransaction()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    if (status == STATUS_ROLLED_BACK) deleteQuietly(storage, key);
                }
            });
        }
    }

    public static void deleteAfterCommit(BinaryStorage storage, String key) {
        if (key == null || key.isBlank()) return;
        if (hasTransaction()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    deleteQuietly(storage, key);
                }
            });
        } else {
            deleteQuietly(storage, key);
        }
    }

    public static boolean hasTransaction() {
        return TransactionSynchronizationManager.isSynchronizationActive()
                && TransactionSynchronizationManager.isActualTransactionActive();
    }

    public static void deleteQuietly(BinaryStorage storage, String key) {
        try {
            storage.delete(key);
        } catch (IOException | RuntimeException e) {
            // The database may already be committed. Preserve the outcome and log the orphan for retry.
            log.warn("清理存储对象失败 (storageKey: {})", key, e);
        }
    }
}

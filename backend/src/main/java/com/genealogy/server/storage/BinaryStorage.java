package com.genealogy.server.storage;

import java.io.IOException;

/** Opaque storage keys are relative to the configured binary storage root. */
public interface BinaryStorage {
    void put(String storageKey, byte[] content) throws IOException;
    byte[] get(String storageKey) throws IOException;
    void delete(String storageKey) throws IOException;
    boolean exists(String storageKey) throws IOException;
}

package com.genealogy.server.storage;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class LocalBinaryStorageTest {
    @TempDir Path directory;

    @Test
    void roundTripNestedObjectsAndIdempotentDelete() throws IOException {
        BinaryStorage storage = new LocalBinaryStorage(directory.toString());
        String key = "photos/ab/cd/photo.bin";
        assertThat(storage.exists(key)).isFalse();
        storage.put(key, new byte[]{1, 2, 3});
        assertThat(storage.exists(key)).isTrue();
        assertThat(storage.get(key)).containsExactly(1, 2, 3);
        storage.delete(key);
        storage.delete(key);
        assertThat(storage.exists(key)).isFalse();
    }

    @Test
    void existingObjectSurvivesRejectedOverwriteWithoutTemporaryFiles() throws IOException {
        BinaryStorage storage = new LocalBinaryStorage(directory.toString());
        storage.put("existing.bin", new byte[]{1, 2});
        assertThatThrownBy(() -> storage.put("existing.bin", new byte[]{3, 4}))
                .isInstanceOf(IOException.class);
        assertThat(storage.get("existing.bin")).containsExactly(1, 2);
        try (var entries = Files.list(directory)) {
            assertThat(entries.map(path -> path.getFileName().toString())).containsExactly("existing.bin");
        }
    }

    @Test
    void failedWriteLeavesNoVisibleObjectOrTemporaryFile() throws IOException {
        BinaryStorage storage = new LocalBinaryStorage(directory.toString());
        assertThatThrownBy(() -> storage.put("photos/failure.bin", null)).isInstanceOf(NullPointerException.class);
        assertThat(storage.exists("photos/failure.bin")).isFalse();
        try (var entries = Files.list(directory.resolve("photos"))) {
            assertThat(entries).isEmpty();
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"../outside", "photos/../../outside", "photos/../inside", "/absolute",
            "C:/outside", "C:\\outside", "..\\outside", "photos\\..\\outside", ".", ""})
    void rejectsTraversalForEveryOperation(String key) throws IOException {
        BinaryStorage storage = new LocalBinaryStorage(directory.toString());
        assertThatThrownBy(() -> storage.put(key, new byte[]{1})).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> storage.get(key)).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> storage.delete(key)).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> storage.exists(key)).isInstanceOf(IOException.class);
    }

    @Test
    void rejectsSymbolicLinksForReadsWritesAndDeletes() throws Exception {
        Path root = Files.createDirectory(directory.resolve("root"));
        Path outside = Files.createDirectory(directory.resolve("outside"));
        Files.write(outside.resolve("secret.bin"), new byte[]{9});
        try {
            Files.createSymbolicLink(root.resolve("escape"), outside);
        } catch (IOException | UnsupportedOperationException | SecurityException e) {
            if (System.getProperty("os.name").startsWith("Windows")) {
                // Directory junctions need no symlink privilege and exercise the same escape on Windows.
                Process junction = new ProcessBuilder("cmd.exe", "/c", "mklink", "/J",
                        root.resolve("escape").toString(), outside.toString()).redirectErrorStream(true).start();
                boolean finished = junction.waitFor(10, java.util.concurrent.TimeUnit.SECONDS);
                if (!finished) junction.destroyForcibly();
                assumeTrue(finished && junction.exitValue() == 0, "Directory links are unavailable");
            } else {
                assumeTrue(false, "Symbolic links are unavailable: " + e.getMessage());
            }
        }
        BinaryStorage storage = new LocalBinaryStorage(root.toString());
        assertThatThrownBy(() -> storage.get("escape/secret.bin")).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> storage.put("escape/new.bin", new byte[]{1})).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> storage.delete("escape/secret.bin")).isInstanceOf(IOException.class);
        assertThatThrownBy(() -> storage.exists("escape/secret.bin")).isInstanceOf(IOException.class);
        assertThat(outside.resolve("secret.bin")).hasBinaryContent(new byte[]{9});
        assertThat(outside.resolve("new.bin")).doesNotExist();
    }
}

package com.genealogy.server.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

@Component
public class LocalBinaryStorage implements BinaryStorage {
    private final Path root;

    public LocalBinaryStorage(@Value("${app.upload.dir:uploads}") String uploadDir) throws IOException {
        Path configuredRoot = Path.of(uploadDir).toAbsolutePath().normalize();
        Files.createDirectories(configuredRoot);
        root = configuredRoot.toRealPath();
    }

    @Override
    public void put(String storageKey, byte[] content) throws IOException {
        Path target = resolve(storageKey);
        Files.createDirectories(target.getParent());
        target = resolve(storageKey);
        if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
            throw new java.nio.file.FileAlreadyExistsException(storageKey);
        }
        Path temporary = Files.createTempFile(target.getParent(), ".upload-", ".tmp");
        try {
            Files.write(temporary, content);
            // Never expose a partially written object; fail if atomic moves are unsupported.
            Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    @Override
    public byte[] get(String storageKey) throws IOException {
        Path path = resolve(storageKey);
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) {
            throw new NoSuchFileException(storageKey);
        }
        try (var input = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
            return input.readAllBytes();
        }
    }

    @Override
    public void delete(String storageKey) throws IOException {
        Path path = resolve(storageKey);
        if (Files.exists(path, LinkOption.NOFOLLOW_LINKS)
                && !Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("存储对象不是普通文件");
        }
        Files.deleteIfExists(path);
    }

    @Override
    public boolean exists(String storageKey) throws IOException {
        return Files.isRegularFile(resolve(storageKey), LinkOption.NOFOLLOW_LINKS);
    }

    private Path resolve(String storageKey) throws IOException {
        if (storageKey == null || storageKey.isBlank() || storageKey.contains("\\")
                || storageKey.contains(":")) {
            throw new IOException("无效的存储键");
        }
        try {
            Path key = Path.of(storageKey);
            Path target = root.resolve(key).normalize();
            if (key.isAbsolute() || target.equals(root) || !target.startsWith(root)) {
                throw new IOException("存储路径超出根目录");
            }
            for (Path segment : key) {
                if (segment.toString().equals("..") || segment.toString().equals(".")) {
                    throw new IOException("存储路径包含相对跳转");
                }
            }
            Path current = root;
            for (Path segment : root.relativize(target)) {
                current = current.resolve(segment);
                if (Files.isSymbolicLink(current)
                        || Files.exists(current, LinkOption.NOFOLLOW_LINKS) && !current.toRealPath().startsWith(root)) {
                    throw new IOException("存储路径不能包含越界链接");
                }
            }
            return target;
        } catch (InvalidPathException e) {
            throw new IOException("无效的存储键", e);
        }
    }
}

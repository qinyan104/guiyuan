package com.genealogy.server.util;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

class UploadContentValidatorTest {
    @Test
    void acceptsMatchingSignatures() {
        assertThat(UploadContentValidator.hasExpectedSignature(
                new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF}, "image/jpeg")).isTrue();
        assertThat(UploadContentValidator.hasExpectedSignature(
                "%PDF-1.7".getBytes(), "application/pdf")).isTrue();
        assertThat(UploadContentValidator.hasExpectedSignature(
                "GIF87a000".getBytes(), "image/gif")).isTrue();
        assertThat(UploadContentValidator.hasExpectedSignature(
                "GIF89a000".getBytes(), "image/gif")).isTrue();
        assertThat(UploadContentValidator.hasExpectedSignature(
                "RIFF1234WEBP".getBytes(), "image/webp")).isTrue();
        assertThat(UploadContentValidator.hasExpectedSignature(
                "RIFF123WEBP".getBytes(), "image/webp")).isFalse();
        assertThat(UploadContentValidator.hasExpectedSignature(null, "image/png")).isFalse();
        assertThat(UploadContentValidator.hasExpectedSignature(new byte[]{1}, null)).isFalse();
        assertThat(UploadContentValidator.hasExpectedSignature(new byte[]{1}, "text/plain")).isFalse();
    }

    @Test
    void acceptsDecodableRasterImage() throws IOException {
        BufferedImage image = new BufferedImage(2, 3, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);

        assertThat(UploadContentValidator.hasValidImageDimensions(output.toByteArray(), "image/png")).isTrue();
        assertThat(UploadContentValidator.hasValidImageDimensions(new byte[]{(byte) 0x89}, "image/png")).isFalse();
        assertThat(UploadContentValidator.hasValidImageDimensions(output.toByteArray(), "image/webp")).isTrue();
        assertThat(UploadContentValidator.hasValidImageDimensions(output.toByteArray(), "application/pdf")).isFalse();
        assertThat(UploadContentValidator.hasValidImageDimensions(null, "image/png")).isTrue();

        // 精确边界：10_000 x 1 合法，10_001 x 1 拒绝
        BufferedImage maxWidth = new BufferedImage(10_000, 1, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream maxWidthOut = new ByteArrayOutputStream();
        ImageIO.write(maxWidth, "png", maxWidthOut);
        assertThat(UploadContentValidator.hasValidImageDimensions(maxWidthOut.toByteArray(), "image/png")).isTrue();

        BufferedImage oversized = new BufferedImage(10_001, 1, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream oversizedOutput = new ByteArrayOutputStream();
        ImageIO.write(oversized, "png", oversizedOutput);
        assertThat(UploadContentValidator.hasValidImageDimensions(oversizedOutput.toByteArray(), "image/png")).isFalse();
    }

    @Test
    void rejectsPixelCountAboveLimitAndZeroDimensionsViaHeader() throws IOException {
        // 8000 x 8000 = 64_000_000 > 50_000_000，单边未超 10_000 但总像素超限
        byte[] overPixels = patchPngHeaderDimensions(8_000, 8_000);
        assertThat(UploadContentValidator.hasValidImageDimensions(overPixels, "image/png")).isFalse();

        // 恰好等于 50_000_000（10_000 x 5_000）应放行
        byte[] exactLimit = patchPngHeaderDimensions(10_000, 5_000);
        assertThat(UploadContentValidator.hasValidImageDimensions(exactLimit, "image/png")).isTrue();

        // 高度超过 10_000 拒绝
        byte[] overHeight = patchPngHeaderDimensions(1, 10_001);
        assertThat(UploadContentValidator.hasValidImageDimensions(overHeight, "image/png")).isFalse();
    }

    private byte[] patchPngHeaderDimensions(int width, int height) throws IOException {
        BufferedImage tiny = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(tiny, "png", output);
        byte[] png = output.toByteArray();
        png[16] = (byte) ((width >> 24) & 0xFF);
        png[17] = (byte) ((width >> 16) & 0xFF);
        png[18] = (byte) ((width >> 8) & 0xFF);
        png[19] = (byte) (width & 0xFF);
        png[20] = (byte) ((height >> 24) & 0xFF);
        png[21] = (byte) ((height >> 16) & 0xFF);
        png[22] = (byte) ((height >> 8) & 0xFF);
        png[23] = (byte) (height & 0xFF);
        java.util.zip.CRC32 crc = new java.util.zip.CRC32();
        crc.update(png, 12, 17);
        long checksum = crc.getValue();
        png[29] = (byte) ((checksum >> 24) & 0xFF);
        png[30] = (byte) ((checksum >> 16) & 0xFF);
        png[31] = (byte) ((checksum >> 8) & 0xFF);
        png[32] = (byte) (checksum & 0xFF);
        return png;
    }

    @Test
    void rejectsDecompressionBombHeaderWithoutDecodingPixels() throws IOException {
        // 构造合法的 2x2 PNG 后改写 IHDR 宽高为 65535x65535 并重算 CRC，模拟解压炸弹
        BufferedImage tiny = new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(tiny, "png", output);
        byte[] png = output.toByteArray();
        // PNG: 8B signature + 4B length + 4B "IHDR" + 4B width + 4B height
        png[16] = 0; png[17] = 0; png[18] = (byte) 0xFF; png[19] = (byte) 0xFF;
        png[20] = 0; png[21] = 0; png[22] = (byte) 0xFF; png[23] = (byte) 0xFF;
        java.util.zip.CRC32 crc = new java.util.zip.CRC32();
        crc.update(png, 12, 17);
        long checksum = crc.getValue();
        png[29] = (byte) ((checksum >> 24) & 0xFF);
        png[30] = (byte) ((checksum >> 16) & 0xFF);
        png[31] = (byte) ((checksum >> 8) & 0xFF);
        png[32] = (byte) (checksum & 0xFF);

        assertThat(UploadContentValidator.hasValidImageDimensions(png, "image/png")).isFalse();
    }

    @Test
    void rejectsMismatchedSignatures() {
        assertThat(UploadContentValidator.hasExpectedSignature(
                "%PDF-1.7".getBytes(), "image/png")).isFalse();
        assertThat(UploadContentValidator.hasExpectedSignature(new byte[0], "image/jpeg")).isFalse();
    }
}

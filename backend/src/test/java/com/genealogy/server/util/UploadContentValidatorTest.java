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
    }

    @Test
    void acceptsDecodableRasterImage() throws IOException {
        BufferedImage image = new BufferedImage(2, 3, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        ImageIO.write(image, "png", output);

        assertThat(UploadContentValidator.hasValidImageDimensions(output.toByteArray(), "image/png")).isTrue();
        assertThat(UploadContentValidator.hasValidImageDimensions(new byte[]{(byte) 0x89}, "image/png")).isFalse();

        BufferedImage oversized = new BufferedImage(10_001, 1, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream oversizedOutput = new ByteArrayOutputStream();
        ImageIO.write(oversized, "png", oversizedOutput);
        assertThat(UploadContentValidator.hasValidImageDimensions(oversizedOutput.toByteArray(), "image/png")).isFalse();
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
